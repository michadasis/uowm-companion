import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { Card, createStyles, Icon, NavBar, Screen, SectionHeader, Text } from '@/design';
import { formatDayHeading } from '@/features/schedules/agenda';
import { formatClassTime, minutesOf, weekdayLabel } from '@/features/schedules/timetable';
import { useSchedule } from '@/features/schedules/useSchedule';
import { useSettings } from '@/features/settings/store';
import { courseKey, filterByCourses } from '@/features/universis/match';

function Meta({ icon, text }: { icon: 'location' | 'department' | 'time'; text: string }) {
  const styles = useStyles();
  return (
    <View style={styles.meta}>
      <Icon name={icon} size={14} color="textSubtle" />
      <Text variant="caption" color="textMuted" style={styles.metaText}>
        {text}
      </Text>
    </View>
  );
}

/**
 * A course at a glance, opened from a class: every hour of it in the week —
 * the lecture, the lab, the tutorial, however the timetable spells them —
 * who teaches it, & its exam once the schedule is out.
 */
export default function CourseScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const styles = useStyles();
  const { name } = useLocalSearchParams<{ name: string }>();
  const departmentId = useSettings((s) => s.departmentId);
  const timetable = useSchedule(departmentId, 'timetable');
  const exams = useSchedule(departmentId, 'exams');

  const key = courseKey(name ?? '');
  const sessions = useMemo(
    () =>
      (timetable.data?.classes ?? [])
        .filter((session) => courseKey(session.course) === key)
        .sort(
          (a, b) =>
            (a.day ?? 8) - (b.day ?? 8) ||
            (minutesOf(a.startTime) ?? 0) - (minutesOf(b.startTime) ?? 0),
        ),
    [timetable.data, key],
  );
  const courseExams = useMemo(
    () => filterByCourses(exams.data?.exams ?? [], new Set([key])),
    [exams.data, key],
  );
  const teachers = [
    ...new Set(sessions.flatMap((session) => (session.teacher ? [session.teacher] : []))),
  ];

  return (
    <Screen edges={['top', 'bottom']} testID="course-screen">
      <NavBar
        title=""
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/schedule'))}
        backLabel={t('common.back')}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text variant="title" accessibilityRole="header">
          {name}
        </Text>
        {teachers.length > 0 ? <Meta icon="department" text={teachers.join(' · ')} /> : null}

        <SectionHeader title={t('course.week')} style={styles.header} />
        <Card padded={false}>
          {sessions.length > 0 ? (
            sessions.map((session, index) => (
              <View
                key={`${session.day}:${session.startTime}:${index}`}
                style={[styles.row, index > 0 ? styles.rowRule : null]}
              >
                <View style={styles.when}>
                  <Text variant="label">{weekdayLabel(session.day ?? 1, i18n.language)}</Text>
                  <Text variant="caption" color="primary">
                    {formatClassTime(session) ?? '—'}
                  </Text>
                </View>
                <View style={styles.what}>
                  {session.type === 'lab' || session.type === 'tutorial' ? (
                    <Text variant="caption" color="textSubtle">
                      {t(`schedule.timetableView.types.${session.type}`)}
                    </Text>
                  ) : null}
                  {session.course !== name ? (
                    <Text variant="callout" numberOfLines={2}>
                      {session.course}
                    </Text>
                  ) : null}
                  {session.room ? <Meta icon="location" text={session.room} /> : null}
                </View>
              </View>
            ))
          ) : (
            <Text variant="callout" color="textMuted" style={styles.empty}>
              {t('course.noClasses')}
            </Text>
          )}
        </Card>

        <SectionHeader title={t('course.exam')} style={styles.header} />
        <Card padded={false}>
          {courseExams.length > 0 ? (
            courseExams.map((exam, index) => (
              <View
                key={`${exam.date}:${exam.startTime}:${index}`}
                style={[styles.row, index > 0 ? styles.rowRule : null]}
              >
                <View style={styles.what}>
                  <Text variant="label">
                    {exam.date
                      ? (formatDayHeading(exam.date, i18n.language) ?? exam.date)
                      : t('schedule.otherExams')}
                  </Text>
                  {exam.startTime ? <Meta icon="time" text={exam.startTime} /> : null}
                  {exam.room ? <Meta icon="location" text={exam.room} /> : null}
                </View>
              </View>
            ))
          ) : (
            <Text variant="callout" color="textMuted" style={styles.empty}>
              {t('course.noExam')}
            </Text>
          )}
        </Card>
      </ScrollView>
    </Screen>
  );
}

const useStyles = createStyles((theme) => ({
  content: {
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[10],
    gap: theme.spacing[2],
  },
  // The screen already sets the side margins.
  header: {
    paddingHorizontal: 0,
    paddingTop: theme.spacing[4],
  },
  row: {
    flexDirection: 'row',
    gap: theme.spacing[4],
    padding: theme.spacing[4],
  },
  rowRule: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  when: {
    width: 96,
    gap: 2,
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
    flexShrink: 1,
  },
  empty: {
    padding: theme.spacing[4],
  },
}));
