import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

import {
  Card,
  CardSkeleton,
  createStyles,
  DayStripButton,
  Icon,
  PressableScale,
  ScreenTitle,
  SkeletonGroup,
  StateView,
  Text,
  useTheme,
} from '@/design';
import type { IconName } from '@/design';
import { daysBetween } from '@/features/calendar/entries';
import { addDays, isoDay, weekDates } from '@/features/calendar/status';
import { useCalendar } from '@/features/calendar/useCalendar';
import type { Language } from '@/features/settings/store';
import { isNetworkError } from '@/lib/api';

import { closureMessage, closureOn } from './closure';
import { daysForDate } from './cycle';
import { dayLabel } from './format';
import { mealFor } from './hours';
import type { BreakfastGroup, Course, Meal, MenuItem, MenuResponse } from './schema';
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

function itemText(item: MenuItem, language: Language): string {
  return language === 'en' ? item.en || item.el : item.el;
}

const courseIcons: Record<Course, IconName> = {
  first: 'soup',
  main: 'mainDish',
  extra: 'dessert',
};

const breakfastIcons: Record<string, IconName> = {
  drinks: 'breakfast',
  spreads: 'spread',
  breads: 'bread',
  staples: 'egg',
};

/** A meal's courses, a line per course with its small picture. */
function MealBlock({
  kind,
  meal,
  now,
  language,
}: {
  kind: 'lunch' | 'dinner';
  meal: Meal;
  /** Set on today's card while this is the meal being served, or the next. */
  now: boolean;
  language: Language;
}) {
  const { t } = useTranslation();
  const styles = useStyles();
  const filled = courses.filter((course) => meal[course].length > 0);
  return (
    <View style={styles.meal} testID={`menu-meal-${kind}`}>
      <View style={styles.mealTitle}>
        <Icon name={kind} size={18} color="primary" />
        <Text variant="subheading" style={styles.grow}>
          {t(`menu.meals.${kind}`)}
        </Text>
        {now ? (
          <View style={styles.nowPill}>
            <Text variant="overline" color="onPrimary">
              {t('menu.now')}
            </Text>
          </View>
        ) : null}
      </View>
      {filled.length === 0 ? (
        <Text variant="callout" color="textMuted">
          {t('menu.noMeal')}
        </Text>
      ) : (
        filled.map((course) => (
          <View key={course} style={styles.course}>
            <View style={styles.courseIcon}>
              <Icon name={courseIcons[course]} size={16} color="onPrimaryMuted" />
            </View>
            <View style={styles.grow}>
              <Text variant="caption" color="primary">
                {t(`menu.courses.${course}`)}
              </Text>
              {meal[course].map((item, index) => (
                <Text key={index} variant={course === 'main' ? 'heading' : 'body'}>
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

/** Breakfast, the same every day: folded under the day's meals until asked for. */
function BreakfastBlock({
  groups,
  open,
  onToggle,
  language,
}: {
  groups: BreakfastGroup[];
  open: boolean;
  onToggle: () => void;
  language: Language;
}) {
  const { t } = useTranslation();
  const styles = useStyles();
  if (groups.length === 0) return null;
  return (
    <View style={[styles.meal, styles.rule]}>
      <PressableScale
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={t('menu.meals.breakfast')}
        onPress={onToggle}
        style={styles.mealTitle}
        testID="menu-breakfast-toggle"
      >
        <Icon name="breakfast" size={18} color="primary" />
        <Text variant="subheading" style={styles.grow}>
          {t('menu.meals.breakfast')}
        </Text>
        <Text variant="caption" color="textSubtle">
          {t('menu.breakfastEveryDay')}
        </Text>
        <Icon name={open ? 'close' : 'forward'} size={16} color="textSubtle" />
      </PressableScale>
      {open
        ? groups.map((group) => (
            <View key={group.category} style={styles.course}>
              <View style={styles.courseIcon}>
                <Icon
                  name={breakfastIcons[group.category] ?? 'breakfast'}
                  size={16}
                  color="onPrimaryMuted"
                />
              </View>
              <View style={styles.grow}>
                <Text variant="caption" color="primary">
                  {t(`menu.breakfastCategories.${group.category}`, {
                    defaultValue: group.category,
                  })}
                </Text>
                <Text variant="body">
                  {group.items.map((item) => itemText(item, language)).join(', ')}
                </Text>
              </View>
            </View>
          ))
        : null}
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
  const [breakfastOpen, setBreakfastOpen] = useState(false);
  const [area, setArea] = useState({ width: window.width, height: window.height * 0.6 });
  const list = useRef<FlatList<Date>>(null);
  // A list can report being at its very start while it opens on today; until
  // the cards are touched, that is no swipe back to the first day.
  const touched = useRef(false);

  const cardWidth = Math.max(area.width - peek * 2, 200);
  const step = cardWidth + gap;
  const shown = dates[index] ?? now;
  const currentMeal = mealFor(now);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width !== area.width || height !== area.height) setArea({ width, height });
  };
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = event.nativeEvent.contentOffset.x;
    if (!touched.current && x < step / 2) return;
    const next = Math.round(x / step);
    if (next !== index && next >= 0 && next < dates.length) setOffset(next - todayIndex);
  };
  const jumpTo = useCallback(
    (date: Date) => {
      const target = dates.findIndex((d) => isoDay(d) === isoDay(date));
      if (target < 0) return;
      touched.current = true;
      setOffset(target - todayIndex);
      list.current?.scrollToIndex({ index: target, animated: true });
    },
    [dates, todayIndex],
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

  const renderDay = ({ item: date }: { item: Date }) => (
    <DayCard
      date={date}
      menu={data}
      width={cardWidth}
      height={area.height}
      relative={relative(date)}
      isToday={isoDay(date) === todayIso}
      currentMeal={currentMeal}
      notice={(() => {
        const closure = calendar ? closureOn(calendar, date, city) : null;
        return closure ? closureMessage(closure, t) : null;
      })()}
      breakfastOpen={breakfastOpen}
      onToggleBreakfast={() => setBreakfastOpen((open) => !open)}
      language={language}
    />
  );

  return (
    <View style={styles.screen}>
      {header}
      <View style={styles.days}>
        {week.map((date) => {
          const name = todayName(date);
          return (
            <DayStripButton
              key={name}
              label={dayLabel(name, language, 'short')}
              date={date}
              selected={isoDay(date) === isoDay(shown)}
              today={isoDay(date) === todayIso}
              off={!daysForDate(data, date).some((d) => d.day === name)}
              fill
              onPress={() => jumpTo(date)}
              testID={`menu-day-${name}`}
            />
          );
        })}
      </View>
      <View style={styles.pager} onLayout={onLayout}>
        <FlatList
          ref={list}
          testID="menu-days"
          data={dates}
          horizontal
          keyExtractor={(date) => isoDay(date)}
          renderItem={renderDay}
          extraData={[breakfastOpen, language, calendar, cardWidth, area.height]}
          showsHorizontalScrollIndicator={false}
          snapToInterval={step}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum
          contentContainerStyle={{ paddingHorizontal: peek - gap / 2 }}
          getItemLayout={(_, i) => ({ length: step, offset: step * i, index: i })}
          initialScrollIndex={todayIndex}
          initialNumToRender={3}
          windowSize={5}
          onScroll={onScroll}
          onScrollBeginDrag={() => {
            touched.current = true;
          }}
          scrollEventThrottle={16}
        />
      </View>
    </View>
  );
}

function DayCard({
  date,
  menu,
  width,
  height,
  relative,
  isToday,
  currentMeal,
  notice,
  breakfastOpen,
  onToggleBreakfast,
  language,
}: {
  date: Date;
  menu: MenuResponse;
  width: number;
  height: number;
  relative: string | null;
  isToday: boolean;
  currentMeal: ReturnType<typeof mealFor>;
  notice: string | null;
  breakfastOpen: boolean;
  onToggleBreakfast: () => void;
  language: Language;
}) {
  const styles = useStyles();
  const name = todayName(date);
  const day = daysForDate(menu, date).find((d) => d.day === name);
  const heading = new Intl.DateTimeFormat(language === 'el' ? 'el-GR' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
  return (
    <View style={[styles.slot, { width: width + gap, height }]}>
      <Card padded={false} style={[styles.card, { width }]} testID={`menu-card-${isoDay(date)}`}>
        <ScrollView
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.cardContent}
        >
          <View style={styles.cardHeader}>
            <Text variant="heading" style={styles.grow} accessibilityRole="header">
              {heading.charAt(0).toLocaleUpperCase() + heading.slice(1)}
            </Text>
            {relative ? (
              <View style={[styles.dayPill, isToday ? styles.dayPillToday : null]}>
                <Text variant="overline" color={isToday ? 'onPrimary' : 'onPrimaryMuted'}>
                  {relative}
                </Text>
              </View>
            ) : null}
          </View>
          {notice ? <ClosureBanner message={notice} /> : null}
          <MealBlock
            kind="lunch"
            meal={day?.lunch ?? noMeal}
            now={isToday && currentMeal !== 'dinner'}
            language={language}
          />
          <View style={styles.rule} />
          <MealBlock
            kind="dinner"
            meal={day?.dinner ?? noMeal}
            now={isToday && currentMeal === 'dinner'}
            language={language}
          />
          <BreakfastBlock
            groups={menu.breakfast}
            open={breakfastOpen}
            onToggle={onToggleBreakfast}
            language={language}
          />
        </ScrollView>
      </Card>
    </View>
  );
}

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
    paddingTop: theme.spacing[4],
    paddingBottom: theme.spacing[3],
    gap: theme.spacing[1],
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
  },
  nowPill: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: 2,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.primary,
  },
  course: {
    flexDirection: 'row',
    gap: theme.spacing[3],
  },
  courseIcon: {
    width: 30,
    height: 30,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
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
