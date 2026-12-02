import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';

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
import { addDays, isoDay, weekDates } from '@/features/calendar/status';
import { useCalendar } from '@/features/calendar/useCalendar';
import type { Language } from '@/features/settings/store';

import { daysForDate } from './cycle';
import { DaySwiper } from './DaySwiper';
import { dayLabel } from './format';
import { closureMessage, closureOn } from './closure';
import { mealFor } from './hours';
import type { Course, MealKind, Meal, MenuDay, MenuItem } from './schema';
import { courses } from './schema';
import { todayName, useMenu } from './useMenu';
import { isNetworkError } from '@/lib/api';

// A day the restaurant serves nothing on.
const noMeal: Meal = { first: [], main: [], extra: [] };

function itemText(item: MenuItem, language: Language): string {
  return language === 'en' ? item.en || item.el : item.el;
}

const mealIcons: Record<MealKind, IconName> = {
  breakfast: 'breakfast',
  lunch: 'lunch',
  dinner: 'dinner',
};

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

interface Section {
  key: string;
  label: string;
  icon: IconName;
  items: string[];
  /** The course a meal is chosen by, set larger. */
  lead?: boolean;
}

/**
 * A meal as a printed menu sets it: one card, a section per course, each with
 * its own small picture & divided from the next by a hairline.
 */
function MenuCard({ sections }: { sections: Section[] }) {
  const styles = useStyles();
  return (
    <Card style={styles.menuCard}>
      {sections.map((section, index) => (
        <View key={section.key} style={[styles.section, index > 0 ? styles.sectionRule : null]}>
          <View style={styles.courseIcon}>
            <Icon name={section.icon} size={20} color="onPrimaryMuted" />
          </View>
          <View style={styles.sectionText}>
            <Text variant="label" color="primary">
              {section.label}
            </Text>
            {section.items.map((item, itemIndex) => (
              <Text key={itemIndex} variant={section.lead ? 'heading' : 'body'}>
                {item}
              </Text>
            ))}
          </View>
        </View>
      ))}
    </Card>
  );
}

function MealCourses({ meal, language }: { meal: Meal; language: Language }) {
  const { t } = useTranslation();
  const styles = useStyles();
  const filled = courses.filter((course) => meal[course].length > 0);

  if (filled.length === 0) {
    return (
      <View style={styles.noMeal}>
        <Icon name="mainDish" size={28} color="textSubtle" />
        <Text variant="callout" color="textMuted" align="center">
          {t('menu.noMeal')}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.courses}>
      <MenuCard
        sections={filled.map((course: Course) => ({
          key: course,
          label: t(`menu.courses.${course}`),
          icon: courseIcons[course],
          items: meal[course].map((item) => itemText(item, language)),
          lead: course === 'main',
        }))}
      />
    </View>
  );
}

/** The three meals as a row of buttons, each with its picture. */
function MealPicker({ value, onChange }: { value: MealKind; onChange: (meal: MealKind) => void }) {
  const { t } = useTranslation();
  const styles = useStyles();
  const meals: MealKind[] = ['breakfast', 'lunch', 'dinner'];
  return (
    <View accessibilityRole="radiogroup" style={styles.meals} testID="menu-meal-toggle">
      {meals.map((meal) => {
        const selected = meal === value;
        return (
          <PressableScale
            key={meal}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={t(`menu.meals.${meal}`)}
            onPress={() => onChange(meal)}
            style={[styles.meal, selected ? styles.mealSelected : null]}
          >
            <Icon
              name={mealIcons[meal]}
              size={20}
              color={selected ? 'background' : 'onPrimaryMuted'}
            />
            <Text variant="label" color={selected ? 'background' : 'text'}>
              {t(`menu.meals.${meal}`)}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

/**
 * Says the restaurant may be closed for the summer, or not open yet, in the
 * look of the app's other notices.
 */
function ClosureBanner({ message }: { message: string }) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <View accessible accessibilityRole="alert" style={styles.closure} testID="menu-closure">
      <Icon name="date" size={theme.size.icon.sm} color="onPrimaryMuted" />
      <Text variant="label" color="onPrimaryMuted" style={styles.closureText}>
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

export function MenuView({ now = new Date(), city = null }: MenuViewProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const styles = useStyles();
  const { data, isLoading, isError, fetchStatus, refetch, error } = useMenu();
  const { data: calendar } = useCalendar();
  // No network at all, or a request that tried & could not get through.
  const offline = fetchStatus === 'paused' || isNetworkError(error);

  // The day being looked at; it opens on today.
  const [shown, setShown] = useState(() => addDays(now, 0));
  // Opens on the meal being served, or the next one.
  const [meal, setMeal] = useState<MealKind>(() => mealFor(now));
  const days = data ? daysForDate(data, shown) : [];
  const activeDay: MenuDay | undefined = days.find((d) => d.day === todayName(shown));
  const dates = weekDates(shown, false);
  // Back as far as this week's Monday; on into the weeks after it when the
  // menu has them all, else to this week's Sunday.
  const firstDay = isoDay(weekDates(now, false).get(1)!);
  const canPrevious = isoDay(shown) > firstDay;
  const canNext =
    (data?.weeks !== undefined && data.cycleAnchor !== undefined) || shown.getDay() !== 0;
  const step = useCallback((by: 1 | -1) => setShown((day) => addDays(day, by)), []);
  // Whether the restaurant may be closed on the day being looked at.
  const closure = calendar ? closureOn(calendar, shown, city) : null;
  const notice = closure ? closureMessage(closure, t) : null;

  const header = (
    <ScreenTitle title={t('menu.title')} tone="amber" icon="mainDish">
      <MealPicker value={meal} onChange={setMeal} />
    </ScreenTitle>
  );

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

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {header}
      {notice ? (
        <View style={styles.closureSlot}>
          <ClosureBanner message={notice} />
        </View>
      ) : null}

      {meal === 'breakfast' ? (
        <View style={[styles.courses, styles.afterHeader]}>
          <MenuCard
            sections={data.breakfast.map((group) => ({
              key: group.category,
              label: t(`menu.breakfastCategories.${group.category}`, {
                defaultValue: group.category,
              }),
              icon: breakfastIcons[group.category] ?? 'breakfast',
              items: group.items.map((item) => itemText(item, language)),
            }))}
          />
        </View>
      ) : (
        <>
          <View style={styles.days}>
            {[...dates.values()].map((date) => {
              const name = todayName(date);
              return (
                <DayStripButton
                  key={name}
                  label={dayLabel(name, language, 'short')}
                  date={date}
                  selected={isoDay(date) === isoDay(shown)}
                  today={isoDay(date) === isoDay(now)}
                  off={!days.some((d) => d.day === name)}
                  fill
                  onPress={() => setShown(date)}
                  testID={`menu-day-${name}`}
                />
              );
            })}
          </View>
          <DaySwiper onStep={step} canNext={canNext} canPrevious={canPrevious}>
            <MealCourses meal={activeDay?.[meal] ?? noMeal} language={language} />
          </DaySwiper>
        </>
      )}
    </ScrollView>
  );
}

const useStyles = createStyles((theme) => ({
  loading: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[4],
    gap: theme.spacing[3],
  },
  content: {
    paddingBottom: theme.spacing[10],
  },
  meals: {
    flexDirection: 'row',
    gap: theme.spacing[2],
  },
  meal: {
    flex: 1,
    alignItems: 'center',
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[3],
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
  },
  mealSelected: {
    backgroundColor: theme.colors.text,
  },
  days: {
    flexDirection: 'row',
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[4],
    paddingBottom: theme.spacing[2],
    gap: theme.spacing[1],
  },
  closureSlot: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[4],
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
  closureText: {
    flex: 1,
  },
  afterHeader: {
    paddingTop: theme.spacing[4],
  },
  courses: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[2],
  },
  menuCard: {
    paddingVertical: theme.spacing[1],
  },
  section: {
    flexDirection: 'row',
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
  },
  sectionRule: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border,
  },
  courseIcon: {
    width: 36,
    height: 36,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionText: {
    flex: 1,
    gap: theme.spacing[1],
  },
  noMeal: {
    alignItems: 'center',
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[6],
    paddingTop: theme.spacing[8],
  },
}));
