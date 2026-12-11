import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  Card,
  Chip,
  createStyles,
  Icon,
  ListRow,
  ListRowSkeleton,
  SectionHeader,
  SkeletonGroup,
  Text,
} from '@/design';
import { formatListDate } from '@/features/announcements/format';
import { useAnnouncements } from '@/features/announcements/useAnnouncements';
import { examPeriodStatus, formatRange } from '@/features/calendar/entries';
import { isoDay, isTeachingDay } from '@/features/calendar/status';
import { useCalendar } from '@/features/calendar/useCalendar';
import { formatDayHeading } from '@/features/schedules/agenda';
import {
  formatClassTime,
  PDE_GROUP,
  semestersOf,
  weekdayLabel,
} from '@/features/schedules/timetable';
import { useSchedule } from '@/features/schedules/useSchedule';
import { daysForDate } from '@/features/menu/cycle';
import { closureMessage, closureOn, isClosed } from '@/features/menu/closure';
import { mealFor } from '@/features/menu/hours';
import { useMenu, todayName } from '@/features/menu/useMenu';
import { useSettings } from '@/features/settings/store';
import type { Language } from '@/features/settings/store';
import { useStudentCourses } from '@/features/universis/useStudentCourses';
import { displayNumeral } from '@/lib/greek';
import { haptics } from '@/lib/haptics';

import { EmptyHint } from './EmptyHint';
import { pickNextUp } from './nextUp';

function Loading() {
  const { t } = useTranslation();
  const styles = useStyles();
  return (
    <SkeletonGroup accessibilityLabel={t('states.loading')} style={styles.card}>
      <Card padded={false}>
        <ListRowSkeleton />
      </Card>
    </SkeletonGroup>
  );
}

function Meta({ icon, text }: { icon: 'location' | 'department'; text: string }) {
  const styles = useStyles();
  return (
    <View style={styles.meta}>
      <Icon name={icon} size={14} color="textSubtle" />
      <Text variant="caption" color="textMuted" numberOfLines={1} style={styles.metaText}>
        {text}
      </Text>
    </View>
  );
}

/**
 * A class or an exam with its time set apart on the left, the way a diary
 * reads: when first, then what & where.
 */
function NextCard({
  time,
  when,
  title,
  room,
  teacher,
  tag,
  onPress,
}: {
  time: string;
  when: string;
  title: string;
  room?: string;
  teacher?: string;
  tag?: string;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Card onPress={onPress} accessibilityLabel={`${when} ${time}, ${title}`} style={styles.card}>
      <View style={styles.next}>
        <View style={styles.when}>
          <Text variant="heading">{time}</Text>
          <Text variant="caption" color="primary" numberOfLines={2}>
            {when}
          </Text>
        </View>
        <View style={styles.rule} />
        <View style={styles.what}>
          {tag ? (
            <Text variant="label" color="primary">
              {tag}
            </Text>
          ) : null}
          <Text variant="subheading" numberOfLines={2}>
            {title}
          </Text>
          {room ? <Meta icon="location" text={room} /> : null}
          {teacher ? <Meta icon="department" text={teacher} /> : null}
        </View>
      </View>
    </Card>
  );
}

/**
 * The student's next class or exam, whichever is sooner. The class comes from
 * the weekly timetable & skips the days the academic calendar has no classes
 * — holidays, the breaks, the exam periods.
 */
export function NextUpSection({
  scope,
  city,
  now = new Date(),
}: {
  scope: string;
  city: string | null;
  now?: Date;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const router = useRouter();
  const exams = useSchedule(scope, 'exams');
  const timetable = useSchedule(scope, 'timetable');
  const { data: calendar } = useCalendar();
  const semesters = useSettings((s) => s.semesters);
  const setSemesters = useSettings((s) => s.setSemesters);
  const { courses } = useStudentCourses();
  const styles = useStyles();

  const next = pickNextUp({
    classes: timetable.data?.classes ?? [],
    exams: exams.data?.exams ?? [],
    courses,
    semesters,
    isTeachingDay: calendar ? (date) => isTeachingDay(calendar, date, city) : undefined,
    now,
  });

  let body;
  if (exams.isLoading || timetable.isLoading) {
    body = <Loading />;
  } else if (next.kind === 'class') {
    const { session, daysAhead, inProgress } = next.upcoming;
    const date = new Date(now);
    date.setDate(date.getDate() + daysAhead);
    const when = inProgress
      ? t('home.nextUp.now')
      : daysAhead === 0
        ? t('home.nextUp.today')
        : daysAhead === 1
          ? t('home.nextUp.tomorrow')
          : daysAhead < 7
            ? weekdayLabel(session.day ?? 1, language)
            : (formatDayHeading(isoDay(date), language) ?? '');
    const openTimetable = () =>
      router.push({ pathname: '/schedule', params: { kind: 'timetable' } });
    body = (
      <View style={styles.stack}>
        <NextCard
          time={session.startTime ?? formatClassTime(session) ?? '—'}
          when={when}
          title={session.course}
          room={session.room ?? undefined}
          teacher={session.teacher ?? undefined}
          onPress={openTimetable}
        />
        {/* The rest of that day, a line each: the day at a glance. */}
        {next.later.length > 0 ? (
          <Card
            padded={false}
            onPress={openTimetable}
            accessibilityLabel={t('home.nextUp.later')}
            style={styles.card}
            testID="home-later"
          >
            <Text variant="caption" color="textSubtle" style={styles.laterTitle}>
              {t('home.nextUp.later')}
            </Text>
            {next.later.map((later) => (
              <View key={`${later.course}:${later.startTime}`} style={styles.laterRow}>
                <Text variant="label" color="primary" style={styles.laterTime}>
                  {later.startTime}
                </Text>
                <View style={styles.laterCourse}>
                  <Text variant="callout" numberOfLines={2}>
                    {later.course}
                  </Text>
                  {later.room ? (
                    <Text variant="caption" color="textSubtle" numberOfLines={1}>
                      {later.room}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))}
          </Card>
        ) : null}
      </View>
    );
  } else if (next.kind === 'exam') {
    const { exam } = next;
    body = (
      <NextCard
        time={exam.startTime ?? '—'}
        when={exam.date ? (formatDayHeading(exam.date, language) ?? '') : ''}
        title={exam.course}
        room={exam.room ?? undefined}
        tag={t('home.nextUp.exam')}
        onPress={() => router.push({ pathname: '/schedule', params: { kind: 'exams' } })}
      />
    );
  } else if (next.personalised) {
    body = <EmptyHint icon="schedule" text={t('home.nextUp.empty')} />;
  } else {
    // The semester is picked right here, from those the timetable offers.
    const offered = semestersOf(timetable.data?.classes ?? []);
    body = (
      <EmptyHint icon="schedule" text={t('home.nextUp.personalise')}>
        {offered.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            {offered.map((option) => (
              <Chip
                key={option}
                label={
                  option === PDE_GROUP
                    ? t('schedule.timetableView.pde')
                    : displayNumeral(t('schedule.semester', { semester: option }))
                }
                selected={false}
                onPress={() => {
                  haptics.selection();
                  setSemesters([option]);
                }}
                testID={`home-semester-${option}`}
              />
            ))}
          </ScrollView>
        ) : null}
      </EmptyHint>
    );
  }

  // The exam period under way, or counted down to once it is near.
  const examPeriod = calendar ? examPeriodStatus(calendar, now) : null;
  const examLine = examPeriod
    ? examPeriod.state === 'ongoing'
      ? t('academicCalendar.examsOngoing', {
          name: examPeriod.period.name,
          until: t('academicCalendar.until', {
            date: formatRange(examPeriod.period.to, examPeriod.period.to, language, 'long'),
          }),
        })
      : t('academicCalendar.examsComing', {
          name: examPeriod.period.name,
          when: t('academicCalendar.inDays', { count: examPeriod.days }),
        })
    : null;

  return (
    <View>
      <SectionHeader title={t('home.nextUp.title')} />
      <View style={styles.stack}>
        {body}
        {examLine ? (
          <Card
            onPress={() => router.push('/calendar' as Href)}
            accessibilityLabel={examLine}
            style={styles.card}
            testID="home-exam-period"
          >
            <View style={styles.examLine}>
              <Icon name="calendar" size={18} color="primary" />
              <Text variant="callout" style={styles.metaText}>
                {examLine}
              </Text>
              <Icon name="forward" size={16} color="textSubtle" />
            </View>
          </Card>
        ) : null}
      </View>
    </View>
  );
}

export function TodayMenuSection({ city }: { city: string | null }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const router = useRouter();
  const styles = useStyles();
  const { data, isLoading } = useMenu();

  const now = new Date();
  const today = data ? daysForDate(data, now).find((day) => day.day === todayName(now)) : undefined;
  // The meal being served, or the next one; with breakfast turned off, the
  // morning shows the day's lunch. Breakfast is the same every day, so it is
  // shown a line per group rather than dish by dish.
  const showBreakfast = useSettings((s) => s.showBreakfast);
  const served = mealFor(now);
  const meal = served === 'breakfast' && !showBreakfast ? 'lunch' : served;
  const text = (item: { el: string; en: string }) =>
    language === 'en' ? item.en || item.el : item.el;
  const lines =
    meal === 'breakfast'
      ? (data?.breakfast ?? []).map((group) => group.items.map(text).join(', '))
      : (today?.[meal].main ?? []).map(text);
  // Over a break the food may be on the menu with no one serving it: the
  // restaurant is shown shut, & why; over the first days of the resits, that
  // it may not have reopened yet.
  const { data: calendar } = useCalendar();
  const closure = calendar ? closureOn(calendar, now, city) : null;

  return (
    <View>
      <SectionHeader
        title={t('home.menuToday.title')}
        action={{ label: t('home.menuToday.all'), onPress: () => router.push('/menu') }}
      />
      {isLoading ? (
        <Loading />
      ) : closure ? (
        <EmptyHint
          icon="date"
          text={
            isClosed(closure)
              ? `${t('menu.closed')} · ${closureMessage(closure, t)}`
              : closureMessage(closure, t)
          }
        />
      ) : lines.length > 0 ? (
        <Card
          onPress={() => router.push('/menu')}
          accessibilityLabel={t('home.menuToday.title')}
          style={styles.card}
        >
          <Text variant="label" color="primary">
            {t(`menu.meals.${meal}`)}
          </Text>
          <View style={styles.items}>
            {lines.map((line, index) => (
              <Text key={index} variant="body" numberOfLines={1}>
                {line}
              </Text>
            ))}
          </View>
        </Card>
      ) : (
        <EmptyHint icon="menu" text={t('home.menuToday.empty')} />
      )}
    </View>
  );
}

export function LatestAnnouncementsSection({ scope }: { scope: string }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const styles = useStyles();
  const { data, isLoading } = useAnnouncements(scope);
  // Two, as lines: Home points to the news, the News tab is where it is read.
  const latest = data?.announcements.slice(0, 2) ?? [];

  return (
    <View>
      <SectionHeader
        title={t('home.latest.title')}
        action={{ label: t('home.latest.all'), onPress: () => router.push('/announcements') }}
      />
      {isLoading ? (
        <Loading />
      ) : latest.length > 0 ? (
        <Card padded={false} style={styles.card}>
          {latest.map((announcement, index) => (
            <View key={announcement.id}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <ListRow
                title={announcement.title}
                subtitle={formatListDate(announcement.date, i18n.language) ?? undefined}
                trailing="chevron"
                onPress={() =>
                  router.push({ pathname: '/announcement/[id]', params: { id: announcement.id } })
                }
              />
            </View>
          ))}
        </Card>
      ) : (
        <EmptyHint icon="announcements" text={t('home.latest.empty')} />
      )}
    </View>
  );
}

const useStyles = createStyles((theme) => ({
  stack: {
    gap: theme.spacing[2],
  },
  laterTitle: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[3],
  },
  laterRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[2],
  },
  laterTime: {
    width: 44,
  },
  laterCourse: {
    flex: 1,
    gap: 2,
  },
  examLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[3],
  },
  chips: {
    gap: theme.spacing[2],
  },
  card: {
    marginHorizontal: theme.spacing[4],
    gap: theme.spacing[2],
  },
  next: {
    flexDirection: 'row',
    gap: theme.spacing[4],
  },
  when: {
    width: 72,
    gap: theme.spacing[0.5],
  },
  rule: {
    width: 3,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.brand,
  },
  what: {
    flex: 1,
    gap: theme.spacing[1],
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[1],
  },
  metaText: {
    flex: 1,
  },
  items: {
    gap: theme.spacing[1],
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: theme.spacing[4],
    backgroundColor: theme.colors.border,
  },
}));
