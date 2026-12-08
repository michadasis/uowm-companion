import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  CardSkeleton,
  createStyles,
  Icon,
  OfflineNotice,
  PressableScale,
  SkeletonGroup,
  StateView,
  Text,
  useTheme,
} from '@/design';
import { formatUpdatedAt } from '@/features/announcements/format';
import { examPeriodStatus, formatRange } from '@/features/calendar/entries';
import { dayOffReason } from '@/features/calendar/names';
import { useCalendar } from '@/features/calendar/useCalendar';
import { BlockRenderer } from '@/features/content/BlockRenderer';
import { openExternal } from '@/features/content/links';
import { findDepartment, useDirectory } from '@/features/departments/useDirectory';
import { useSettings } from '@/features/settings/store';
import type { Language } from '@/features/settings/store';
import { CourseChips, CourseFilterBar } from '@/features/universis/CourseFilterBar';
import type { CourseFilterStatus } from '@/features/universis/CourseFilterBar';
import { ExpiredNotice } from '@/features/universis/ExpiredNotice';
import { filterByCourses, selectedCourseKeys } from '@/features/universis/match';
import { useStudentCourses } from '@/features/universis/useStudentCourses';
import { isNetworkError } from '@/lib/api';
import { usePreviewNow } from '@/lib/usePreviewNow';

import { ExamsAgenda } from './ExamsAgenda';
import type { ScheduleKind } from './schema';
import { TimetableView } from './TimetableView';
import { useSchedule } from './useSchedule';

export interface ScheduleViewProps {
  scope: string | null;
  kind: ScheduleKind;
}

/**
 * One schedule: the exam schedule or the timetable. For now it shows the
 * document rendered natively (the Original view) with a link to open the
 * source; the structured agenda goes above this once the parser lands.
 */
export function ScheduleView({ scope, kind }: ScheduleViewProps) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const theme = useTheme();
  const styles = useStyles();
  const { data, isLoading, isRefetching, refetch, fetchStatus, dataUpdatedAt, error } = useSchedule(
    scope,
    kind,
  );
  // No network at all, or a request that tried & could not get through.
  const offline = fetchStatus === 'paused' || isNetworkError(error);
  const { data: calendar } = useCalendar();
  const now = usePreviewNow();
  const directory = useDirectory();
  const city = findDepartment(directory, scope)?.city ?? null;

  // "Owed" is no longer offered on the schedule; a student who had it picked
  // sees their declared courses.
  const savedFilter = useSettings((s) => s.courseFilter);
  const courseFilter = savedFilter === 'owed' ? 'registered' : savedFilter;
  const setCourseFilter = useSettings((s) => s.setCourseFilter);
  const student = useStudentCourses();
  // Only narrow once there are courses to narrow by. A read still in flight, or
  // one that failed, leaves the whole schedule showing — never an empty one.
  const courseKeys = student.courses ? selectedCourseKeys(student.courses, courseFilter) : null;

  const chipProps = {
    status: (student.courses
      ? 'ready'
      : !student.connected
        ? 'disconnected'
        : student.isError
          ? 'error'
          : 'loading') as CourseFilterStatus,
    filter: courseFilter,
    onFilter: setCourseFilter,
    onConnect: () => router.push('/universis-login' as Href),
    onRetry: student.refetch,
  };
  const courseFilterBar = (
    <CourseFilterBar {...chipProps} expired={student.expired} updatedAt={student.updatedAt} />
  );
  const expiredNotice = student.expired ? (
    <ExpiredNotice updatedAt={student.updatedAt} onReconnect={chipProps.onConnect} />
  ) : null;

  if (isLoading) {
    return (
      <SkeletonGroup accessibilityLabel={t('states.loading')} style={styles.loading}>
        <CardSkeleton />
        <CardSkeleton />
      </SkeletonGroup>
    );
  }

  if (!data) {
    return (
      <StateView
        kind={offline ? 'offline' : 'error'}
        title={offline ? t('states.offline.title') : t('states.error.title')}
        message={offline ? t('states.offline.message') : t('states.error.message')}
        action={{ label: t('states.error.retry'), onPress: () => void refetch() }}
      />
    );
  }

  if (!data.available || !data.document) {
    // A department that publishes this schedule, but whose last one is from a
    // term that is over, hasn't posted the next one yet.
    const state = data.available ? 'notYet' : 'unavailable';
    // Not a dead end: the academic calendar says when the exams are due.
    const period = kind === 'exams' && calendar ? examPeriodStatus(calendar, now, 400) : null;
    const when = period
      ? period.state === 'ongoing'
        ? t('schedule.examPeriod.ongoing', {
            name: period.period.name,
            date: formatRange(period.period.to, period.period.to, i18n.language, 'long'),
          })
        : t('schedule.examPeriod.coming', {
            name: period.period.name,
            date: formatRange(period.period.from, period.period.from, i18n.language, 'long'),
            when: t('academicCalendar.inDays', { count: period.days }),
          })
      : null;
    return (
      <StateView
        kind="empty"
        icon="schedule"
        title={t(`schedule.${state}.${kind}.title`)}
        message={
          when
            ? `${t(`schedule.${state}.${kind}.message`)}\n\n${when}`
            : t(`schedule.${state}.${kind}.message`)
        }
        action={
          period
            ? {
                label: t('academicCalendar.title'),
                onPress: () => router.push('/calendar' as Href),
              }
            : undefined
        }
      />
    );
  }

  const document = data.document;
  const refreshControl = (
    <RefreshControl
      refreshing={isRefetching}
      onRefresh={() => void refetch()}
      tintColor={theme.colors.primary}
      colors={[theme.colors.primary]}
    />
  );
  const offlineNotice = offline ? (
    <OfflineNotice
      title={t('states.offline.notice')}
      detail={t('states.offline.lastUpdated', {
        time: formatUpdatedAt(dataUpdatedAt, i18n.language as Language),
      })}
    />
  ) : null;
  const fileIcon =
    document.format === 'pdf'
      ? 'filePdf'
      : document.format.startsWith('xls')
        ? 'fileXls'
        : 'fileDoc';
  // The source document, one slim line: the student came for the classes.
  // Over its name, what it is, or what a tap does where its name says that.
  const kindLabel = t(`schedule.original.${kind}`);
  const sameName = kindLabel.toLocaleLowerCase() === document.label.trim().toLocaleLowerCase();
  const documentCard = (
    <PressableScale
      accessibilityRole="link"
      accessibilityLabel={`${t('schedule.viewDocument')}: ${document.label}`}
      onPress={() => openExternal(document.url)}
      style={styles.source}
    >
      <Icon name={fileIcon} size={18} color="textSubtle" />
      <View style={styles.sourceText}>
        <Text variant="caption" color="textSubtle" numberOfLines={1}>
          {sameName ? t('schedule.viewDocument') : kindLabel}
        </Text>
        <Text variant="label" numberOfLines={1}>
          {document.label}
        </Text>
      </View>
      <Icon name="externalLink" size={18} color="primary" />
    </PressableScale>
  );

  // When the document parsed into structured items, those are the screen &
  // the source document waits at the end of them. Otherwise the document
  // itself, rendered natively, is the screen.
  const documentFooter = <View style={styles.footer}>{documentCard}</View>;

  if (kind === 'exams' && data.exams.length > 0) {
    return (
      <ExamsAgenda
        exams={filterByCourses(data.exams, courseKeys)}
        refreshControl={refreshControl}
        header={
          <View style={styles.agendaHeader}>
            {offlineNotice}
            {courseFilterBar}
          </View>
        }
        footer={documentFooter}
      />
    );
  }

  if (kind === 'timetable' && data.classes.length > 0) {
    return (
      <TimetableView
        classes={filterByCourses(data.classes, courseKeys)}
        personalised={courseKeys !== null}
        refreshControl={refreshControl}
        header={
          offlineNotice || expiredNotice ? (
            <View style={styles.agendaHeader}>
              {offlineNotice}
              {expiredNotice}
            </View>
          ) : undefined
        }
        filterChips={<CourseChips {...chipProps} />}
        onBrowseAll={() => setCourseFilter('all')}
        footer={documentFooter}
        dayOff={calendar ? (date) => dayOffReason(calendar, date, city, t) : undefined}
        onOpenClass={(session) =>
          router.push({ pathname: '/course', params: { name: session.course } } as unknown as Href)
        }
        now={now}
      />
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={refreshControl}
    >
      {offlineNotice}
      {documentCard}
      {courseFilterBar}
      {data.original.length > 0 ? (
        <View style={styles.original}>
          <BlockRenderer blocks={data.original} onLinkPress={openExternal} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const useStyles = createStyles((theme) => ({
  loading: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[3],
    gap: theme.spacing[3],
  },
  content: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[2],
    paddingBottom: theme.spacing[10],
    gap: theme.spacing[4],
  },
  agendaHeader: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[3],
    gap: theme.spacing[3],
  },
  footer: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[4],
  },
  source: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[3],
    minHeight: theme.size.touchTarget,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  sourceText: {
    flex: 1,
  },
  original: {
    gap: theme.spacing[4],
  },
}));
