import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Animated,
  FlatList,
  PixelRatio,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

import {
  Card,
  CardSkeleton,
  createStyles,
  Icon,
  ScreenTitle,
  SkeletonGroup,
  StateView,
  Text,
  useTheme,
} from '@/design';
import { daysBetween } from '@/features/calendar/entries';
import { addDays, isoDay, weekDates } from '@/features/calendar/status';
import { useCalendar } from '@/features/calendar/useCalendar';
import { useSettings } from '@/features/settings/store';
import type { Language } from '@/features/settings/store';
import { isNetworkError } from '@/lib/api';

import { closureMessage, closureOn, isClosed } from './closure';
import { daysForDate } from './cycle';
import { DayDot } from './DayDot';
import { WeekStrip } from './WeekStrip';
import { dayLabel } from './format';
import type { BreakfastGroup, Meal, MenuItem, MenuResponse } from './schema';
import { courses } from './schema';
import { todayName, useMenu } from './useMenu';

// A day the restaurant serves nothing on.
const noMeal: Meal = { first: [], main: [], extra: [] };

// How far either way the cards run: a term & a half, which is as far as
// anyone looks.
const reachDays = 120;
// How much of the cards either side shows, & the gap between cards.
const peek = 16;
const gap = 8;

/**
 * How far one card is from the next, for a list this wide: a whole number of
 * the screen's pixels, so every card lands on a pixel & none drifts.
 */
function stepFor(width: number): number {
  const ratio = PixelRatio.get();
  return Math.round((Math.max(width - peek * 2, 200) + gap) * ratio) / ratio;
}

function itemText(item: MenuItem, language: Language): string {
  return language === 'en' ? item.en || item.el : item.el;
}

/**
 * How tightly a card sets its day, for the day to fit the screen without
 * breakfast: 0 as roomy as the rest of the app, each step after it a little
 * smaller or closer, & the last with each course's name beside its dishes.
 * A card stops at the roomiest that fits.
 */
type Density = 0 | 1 | 2 | 3;
const tightest: Density = 3;
const dishType = {
  main: ['heading', 'subheading', 'subheading', 'label'],
  other: ['body', 'callout', 'callout', 'caption'],
} as const;

/** A meal's courses, each its name over its dishes, under the meal's title. */
function MealBlock({
  kind,
  meal,
  density,
  language,
}: {
  kind: 'lunch' | 'dinner';
  meal: Meal;
  density: Density;
  language: Language;
}) {
  const { t } = useTranslation();
  const styles = useStyles();
  const filled = courses.filter((course) => meal[course].length > 0);
  return (
    <View style={[styles.meal, densityGap[density]]} testID={`menu-meal-${kind}`}>
      <View style={styles.mealTitle}>
        <Icon name={kind} size={18} color="primary" />
        <Text variant="subheading" style={styles.grow}>
          {t(`menu.meals.${kind}`)}
        </Text>
      </View>
      {filled.length === 0 ? (
        <Text variant="callout" color="textMuted">
          {t('menu.noMeal')}
        </Text>
      ) : (
        filled.map((course) => (
          // At the tightest, the course's name sits beside its dishes, not over them.
          <View
            key={course}
            style={[styles.course, density === tightest ? styles.courseRow : null]}
          >
            <Text
              variant="caption"
              color="primary"
              style={density === tightest ? styles.courseName : null}
            >
              {t(`menu.courses.${course}`)}
            </Text>
            <View style={styles.dishes}>
              {meal[course].map((item, index) => (
                <Text key={index} variant={dishType[course === 'main' ? 'main' : 'other'][density]}>
                  {itemText(item, language)}
                </Text>
              ))}
            </View>
          </View>
        ))
      )}
    </View>
  );
}

/** Breakfast, the same every day, over the day's meals for a student who has it shown. */
function BreakfastBlock({ groups, language }: { groups: BreakfastGroup[]; language: Language }) {
  const { t } = useTranslation();
  const styles = useStyles();
  if (groups.length === 0) return null;
  return (
    <View style={styles.meal} testID="menu-meal-breakfast">
      <View style={styles.mealTitle}>
        <Icon name="breakfast" size={18} color="primary" />
        <Text variant="subheading" style={styles.grow}>
          {t('menu.meals.breakfast')}
        </Text>
        <Text variant="caption" color="textSubtle">
          {t('menu.breakfastEveryDay')}
        </Text>
      </View>
      {groups.map((group) => (
        <View key={group.category} style={styles.course}>
          <Text variant="caption" color="primary">
            {t(`menu.breakfastCategories.${group.category}`, {
              defaultValue: group.category,
            })}
          </Text>
          <Text variant="body">
            {group.items.map((item) => itemText(item, language)).join(', ')}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Says the restaurant may be closed that day, in the look of the app's other notices. */
function ClosureBanner({ message }: { message: string }) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <View accessible accessibilityRole="alert" style={styles.closure} testID="menu-closure">
      <Icon name="date" size={theme.size.icon.sm} color="onPrimaryMuted" />
      <Text variant="label" color="onPrimaryMuted" style={styles.grow}>
        {message}
      </Text>
    </View>
  );
}

export interface MenuViewProps {
  now?: Date;
  /** The student's city, for its own holidays. */
  city?: string | null;
}

/**
 * The restaurant a day at a time: one card per day, the day's lunch & then its
 * dinner, breakfast folded beneath. Swiped left & right through the days,
 * yesterday's & the days ahead, as far as anyone wants; the strip of the
 * week above follows, & a tap on it jumps to that day.
 */
export function MenuView({ now = new Date(), city = null }: MenuViewProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const styles = useStyles();
  const window = useWindowDimensions();
  const { data, isLoading, isError, fetchStatus, refetch, error } = useMenu();
  const { data: calendar } = useCalendar();
  // No network at all, or a request that tried & could not get through.
  const offline = fetchStatus === 'paused' || isNetworkError(error);

  const todayIso = isoDay(now);
  // Every week of the cycle known: any day can be shown. Only this week's,
  // from a backend that sends just the one: this week's days alone.
  const allWeeks = data?.weeks !== undefined && data.cycleAnchor !== undefined;
  const dates = useMemo(() => {
    const today = addDays(now, 0);
    if (allWeeks) {
      return Array.from({ length: reachDays * 2 + 1 }, (_, i) => addDays(today, i - reachDays));
    }
    return [...weekDates(today, false).values()];
    // Keyed by the day, not the moment, so a clock ticking on doesn't rebuild them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayIso, allWeeks]);
  const todayIndex = Math.max(
    0,
    dates.findIndex((date) => isoDay(date) === todayIso),
  );
  // Days away from today, not a place in the list: the list grows from one
  // week to many once the whole menu is in, & today moves within it.
  const [offset, setOffset] = useState(0);
  const index = Math.min(Math.max(todayIndex + offset, 0), dates.length - 1);
  // Breakfast is the same every day, so it shows only for a student who asks
  // for it, in Περισσότερα; without it, a day fits its card without scrolling.
  const showBreakfast = useSettings((s) => s.showBreakfast);
  // The room the cards have, measured: no card is laid out before it is known,
  // so each fits itself to its real size once.
  const [area, setArea] = useState<{ width: number; height: number } | null>(null);
  const list = useRef<FlatList<Date>>(null);
  // A list can report being at its very start while it opens on today; until
  // the cards are touched, that is no swipe back to the first day.
  const touched = useRef(false);
  // Where the cards are scrolled to, live: the week strip above moves with it.
  const [scrollX] = useState(() => new Animated.Value(0));

  const step = stepFor(area?.width ?? window.width);
  const cardWidth = step - gap;
  const shown = dates[index] ?? now;
  // Where each card stops, set out one by one: Android cuts a snapping
  // "every so far" down to whole pixels, & the shortfall piles up over the
  // months of cards before today. Each stop is a quarter of a pixel past its
  // card, so that cutting lands it on the card's own pixel.
  const snapOffsets = useMemo(() => {
    const ratio = PixelRatio.get();
    const pixels = Math.round(step * ratio);
    return dates.map((_, i) => (i * pixels + 0.25) / ratio);
  }, [dates, step]);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width !== area?.width || height !== area?.height) {
      setArea({ width, height });
      // The strip starts where the cards do, on the day shown.
      scrollX.setValue(index * stepFor(width));
    }
  };
  // The day shown follows the cards.
  const follow = useCallback(
    (x: number) => {
      const next = Math.round(x / step);
      if (next >= 0 && next < dates.length) setOffset(next - todayIndex);
    },
    [step, dates.length, todayIndex],
  );
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = event.nativeEvent.contentOffset.x;
    if (!touched.current && x < step / 2) return;
    scrollX.setValue(x);
    follow(x);
  };
  // Once the cards are touched, the phone moves the week strip with them
  // itself, frame by frame, rather than wait on the app's JavaScript, busy
  // with the cards coming in just as a new week slides over. Before that, a
  // list can report being at its start while it opens on today, which only
  // the JavaScript above can tell apart.
  const [live, setLive] = useState(false);
  const goLive = useCallback(() => {
    touched.current = true;
    setLive(true);
  }, []);
  const onScrollNative = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
        useNativeDriver: true,
        listener: (event: NativeSyntheticEvent<NativeScrollEvent>) =>
          follow(event.nativeEvent.contentOffset.x),
      }),
    [scrollX, follow],
  );
  const jumpTo = useCallback(
    (date: Date) => {
      const target = dates.findIndex((d) => isoDay(d) === isoDay(date));
      if (target < 0) return;
      goLive();
      setOffset(target - todayIndex);
      list.current?.scrollToIndex({ index: target, animated: true });
    },
    [dates, todayIndex, goLive],
  );

  const header = <ScreenTitle title={t('menu.title')} tone="amber" icon="mainDish" />;

  if (isLoading) {
    return (
      <View>
        {header}
        <SkeletonGroup accessibilityLabel={t('states.loading')} style={styles.loading}>
          <CardSkeleton />
          <CardSkeleton />
        </SkeletonGroup>
      </View>
    );
  }

  if (!data || isError) {
    return (
      <StateView
        kind={offline ? 'offline' : 'error'}
        title={offline ? t('states.offline.title') : t('states.error.title')}
        message={offline ? t('states.offline.message') : t('states.error.message')}
        action={{ label: t('states.error.retry'), onPress: () => void refetch() }}
      />
    );
  }

  if (data.days.length === 0 && !data.weeks?.some((week) => week.days.length > 0)) {
    return (
      <StateView
        kind="empty"
        icon="menu"
        title={t('menu.empty.title')}
        message={t('menu.empty.message')}
      />
    );
  }

  const week = [...weekDates(shown, false).values()];
  const relative = (date: Date): string | null => {
    const days = daysBetween(now, date);
    return days === 0
      ? t('menu.today')
      : days === 1
        ? t('menu.tomorrow')
        : days === -1
          ? t('menu.yesterday')
          : null;
  };

  // Whether the restaurant is shut that day, & why; or a notice over its menu.
  const closureFor = (date: Date): DayClosure | null => {
    const closure = calendar ? closureOn(calendar, date, city) : null;
    return closure ? { closed: isClosed(closure), text: closureMessage(closure, t) } : null;
  };

  const renderDay = ({ item: date }: { item: Date }) => (
    <DayCard
      date={date}
      menu={data}
      width={cardWidth}
      height={area?.height ?? 0}
      relative={relative(date)}
      isToday={isoDay(date) === todayIso}
      closure={closureFor(date)}
      showBreakfast={showBreakfast}
      language={language}
    />
  );

  return (
    <View style={styles.screen}>
      {header}
      <WeekStrip
        dates={dates}
        scrollX={scrollX}
        step={step}
        width={area?.width ?? window.width}
        shownWeek={isoDay(week[0]!)}
        rowStyle={styles.days}
        renderDay={(date) => {
          const name = todayName(date);
          return (
            <DayDot
              key={isoDay(date)}
              label={dayLabel(name, language, 'short')}
              date={date}
              selected={isoDay(date) === isoDay(shown)}
              today={isoDay(date) === todayIso}
              off={
                closureFor(date)?.closed === true ||
                !daysForDate(data, date).some((d) => d.day === name)
              }
              onPress={() => jumpTo(date)}
              testID={`menu-day-${isoDay(date)}`}
            />
          );
        }}
      />
      <View style={styles.pager} onLayout={onLayout} testID="menu-pager">
        {area ? (
          <Animated.FlatList
            ref={list}
            testID="menu-days"
            data={dates}
            horizontal
            // A new height lays every card out afresh, to fit it.
            keyExtractor={(date) => `${isoDay(date)}:${Math.round(area.height)}`}
            renderItem={renderDay}
            extraData={[showBreakfast, language, calendar, cardWidth]}
            showsHorizontalScrollIndicator={false}
            snapToOffsets={snapOffsets}
            decelerationRate="fast"
            disableIntervalMomentum
            contentContainerStyle={{ paddingHorizontal: peek - gap / 2 }}
            getItemLayout={(_, i) => ({ length: step, offset: step * i, index: i })}
            initialScrollIndex={todayIndex}
            initialNumToRender={3}
            windowSize={5}
            onScroll={live && Platform.OS !== 'web' ? onScrollNative : onScroll}
            onScrollBeginDrag={goLive}
            scrollEventThrottle={16}
          />
        ) : null}
      </View>
    </View>
  );
}

/** A day the restaurant is shut, & why; or one it may be shut, a notice over its menu. */
interface DayClosure {
  closed: boolean;
  text: string;
}

function DayCard({
  date,
  menu,
  width,
  height,
  relative,
  isToday,
  closure,
  showBreakfast,
  language,
}: {
  date: Date;
  menu: MenuResponse;
  width: number;
  height: number;
  relative: string | null;
  isToday: boolean;
  closure: DayClosure | null;
  showBreakfast: boolean;
  language: Language;
}) {
  const { t } = useTranslation();
  const styles = useStyles();
  const name = todayName(date);
  const day = daysForDate(menu, date).find((d) => d.day === name);
  // With breakfast folded the day fits the card without scrolling: measured,
  // it is set tighter a step at a time until it does. Only a day too long for
  // even the tightest, on a small screen, still scrolls rather than be cut.
  const [density, setDensity] = useState<Density>(0);
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState(0);
  // The latest of each measure, as the two arrive in either order.
  const measured = useRef({ viewport: 0, content: 0 });
  const overflows = viewport > 0 && content > viewport + 1;
  // Each measure that finds the day too long for the card sets it a step
  // tighter; the next measure says whether that was enough. Room to spare
  // stays at the bottom, the courses kept close together.
  const fit = () => {
    const { viewport: v, content: c } = measured.current;
    if (!showBreakfast && v > 0 && c > v + 1) {
      setDensity((d) => (d < tightest ? ((d + 1) as Density) : d));
    }
  };
  const formatted = new Intl.DateTimeFormat(language === 'el' ? 'el-GR' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
  const heading = (
    <View style={styles.cardHeader}>
      <Text variant="heading" style={styles.grow} accessibilityRole="header">
        {formatted.charAt(0).toLocaleUpperCase() + formatted.slice(1)}
      </Text>
      {relative ? (
        <View style={[styles.dayPill, isToday ? styles.dayPillToday : null]}>
          <Text variant="overline" color={isToday ? 'onPrimary' : 'onPrimaryMuted'}>
            {relative}
          </Text>
        </View>
      ) : null}
    </View>
  );

  // Shut: the day says so, & why, in place of its meals.
  if (closure?.closed) {
    return (
      <View style={[styles.slot, { width: width + gap, height }]}>
        <Card padded={false} style={[styles.card, { width }]} testID={`menu-card-${isoDay(date)}`}>
          <View style={[styles.cardContent, styles.grow]}>
            {heading}
            <StateView
              kind="empty"
              icon="menu"
              title={t('menu.closed')}
              message={closure.text}
              testID={`menu-closed-${isoDay(date)}`}
            />
          </View>
        </Card>
      </View>
    );
  }

  return (
    <View style={[styles.slot, { width: width + gap, height }]}>
      <Card padded={false} style={[styles.card, { width }]} testID={`menu-card-${isoDay(date)}`}>
        <ScrollView
          nestedScrollEnabled
          scrollEnabled={showBreakfast || (overflows && density === tightest)}
          showsVerticalScrollIndicator={false}
          onLayout={(event) => {
            const next = event.nativeEvent.layout.height;
            if (next === measured.current.viewport) return;
            measured.current.viewport = next;
            setViewport(next);
            fit();
          }}
          onContentSizeChange={(_, h) => {
            measured.current.content = h;
            setContent(h);
            fit();
          }}
          contentContainerStyle={[
            styles.cardContent,
            densityGap[density],
            density >= 2 ? styles.cardContentTight : null,
          ]}
          testID={`menu-card-scroll-${isoDay(date)}`}
        >
          {/* The date sits the same small step above the first meal on every
              screen, whatever the card's density. */}
          <View style={styles.dateGroup}>
            {heading}
            {closure ? <ClosureBanner message={closure.text} /> : null}
            {showBreakfast && menu.breakfast.length > 0 ? (
              <>
                <BreakfastBlock groups={menu.breakfast} language={language} />
                <View style={styles.rule} />
              </>
            ) : null}
            <MealBlock
              kind="lunch"
              meal={day?.lunch ?? noMeal}
              density={density}
              language={language}
            />
          </View>
          <View style={styles.rule} />
          <MealBlock
            kind="dinner"
            meal={day?.dinner ?? noMeal}
            density={density}
            language={language}
          />
        </ScrollView>
      </Card>
    </View>
  );
}

// The space between a card's parts, & between a meal's courses, at each density.
const densityGap = [{ gap: 12 }, { gap: 8 }, { gap: 6 }, { gap: 4 }] as const;

const useStyles = createStyles((theme) => ({
  screen: {
    flex: 1,
  },
  loading: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[4],
    gap: theme.spacing[3],
  },
  days: {
    flexDirection: 'row',
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[3],
    paddingBottom: theme.spacing[2],
  },
  pager: {
    flex: 1,
  },
  slot: {
    paddingHorizontal: gap / 2,
    paddingBottom: theme.spacing[4],
  },
  card: {
    flex: 1,
    overflow: 'hidden',
  },
  cardContent: {
    padding: theme.spacing[4],
    gap: theme.spacing[3],
  },
  cardContentTight: {
    paddingVertical: theme.spacing[3],
  },
  dateGroup: {
    gap: theme.spacing[2],
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[2],
  },
  dayPill: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: 2,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.primaryMuted,
  },
  dayPillToday: {
    backgroundColor: theme.colors.primary,
  },
  meal: {
    gap: theme.spacing[3],
  },
  mealTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[2],
    // A breath between a meal's name & its first course.
    marginBottom: theme.spacing[1],
  },
  // In line with the meal's name, past its small picture.
  course: {
    gap: 2,
    paddingLeft: 18 + theme.spacing[2],
  },
  courseRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: theme.spacing[2],
  },
  courseName: {
    width: 92,
  },
  dishes: {
    flex: 1,
    gap: 2,
  },
  grow: {
    flex: 1,
  },
  rule: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[3],
  },
  closure: {
    minHeight: 40,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.primaryMuted,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[2],
  },
}));
