import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, View } from 'react-native';

import {
  Button,
  Card,
  CardSkeleton,
  createStyles,
  NavBar,
  PressableScale,
  Screen,
  SectionHeader,
  SkeletonGroup,
  StateView,
  Text,
  useTheme,
} from '@/design';
import type { ColorTokens } from '@/design/tokens/colors';
import { calendarEntries, formatRange } from '@/features/calendar/entries';
import type { CalendarEntry, EntryKind } from '@/features/calendar/entries';
import { holidayName } from '@/features/calendar/names';
import { dateOf, isoDay } from '@/features/calendar/status';
import { useCalendar } from '@/features/calendar/useCalendar';
import { openExternal } from '@/features/content/links';
import { findDepartment, useDirectory } from '@/features/departments/useDirectory';
import { useSettings } from '@/features/settings/store';
import { usePreviewNow } from '@/lib/usePreviewNow';

// Each kind's mark: classes plain, exams in the brand's colour, the days off green.
const marks: Record<EntryKind, keyof ColorTokens> = {
  teaching: 'textSubtle',
  exams: 'primary',
  resits: 'primary',
  break: 'success',
  holiday: 'success',
};

function EntryRow({ entry, past }: { entry: CalendarEntry; past: boolean }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const styles = useStyles();
  const name = entry.holiday ? holidayName(entry.holiday, t) : entry.name;
  return (
    <View
      style={[styles.row, past ? styles.past : null]}
      accessible
      accessibilityLabel={`${formatRange(entry.from, entry.to, i18n.language)}, ${name}`}
    >
      <View style={[styles.mark, { backgroundColor: theme.colors[marks[entry.kind]] }]} />
      <View style={styles.rowText}>
        <Text variant="label" color="textMuted">
          {formatRange(entry.from, entry.to, i18n.language)}
        </Text>
        <Text variant="body">{name}</Text>
      </View>
      <Text variant="caption" color="textSubtle">
        {t(`academicCalendar.kinds.${entry.kind}`)}
      </Text>
    </View>
  );
}

/**
 * The academic year at a glance: its terms, exam periods, breaks & the
 * holidays kept in the student's city, by month. What has passed folds away.
 */
export default function AcademicCalendarScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const theme = useTheme();
  const styles = useStyles();
  const now = usePreviewNow();
  const directory = useDirectory();
  const departmentId = useSettings((s) => s.departmentId);
  const city = findDepartment(directory, departmentId)?.city ?? null;
  const { data, isLoading, isError, refetch, isRefetching } = useCalendar();
  const [showPast, setShowPast] = useState(false);

  const today = isoDay(now);
  const months = useMemo(() => {
    const entries = data ? calendarEntries(data, city) : [];
    const shown = showPast ? entries : entries.filter((entry) => entry.to >= today);
    const byMonth = new Map<string, CalendarEntry[]>();
    for (const entry of shown) {
      const month = entry.from.slice(0, 7);
      byMonth.set(month, [...(byMonth.get(month) ?? []), entry]);
    }
    return [...byMonth];
  }, [data, city, showPast, today]);
  const hasPast = data ? calendarEntries(data, city).some((entry) => entry.to < today) : false;

  const monthName = (month: string) =>
    new Intl.DateTimeFormat(i18n.language === 'el' ? 'el-GR' : 'en-GB', {
      month: 'long',
      year: 'numeric',
    }).format(dateOf(`${month}-01`));

  let body;
  if (isLoading) {
    body = (
      <SkeletonGroup accessibilityLabel={t('states.loading')} style={styles.content}>
        <CardSkeleton />
        <CardSkeleton />
      </SkeletonGroup>
    );
  } else if (!data) {
    body = (
      <StateView
        kind={isError ? 'error' : 'empty'}
        icon="calendar"
        title={isError ? t('states.error.title') : t('academicCalendar.title')}
        message={isError ? t('states.error.message') : undefined}
        action={
          isError ? { label: t('states.error.retry'), onPress: () => void refetch() } : undefined
        }
      />
    );
  } else {
    body = (
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
      >
        {hasPast ? (
          <Button
            label={t('academicCalendar.showPast')}
            variant="ghost"
            onPress={() => setShowPast((shown) => !shown)}
            testID="calendar-show-past"
          />
        ) : null}
        {months.map(([month, entries]) => (
          <View key={month} style={styles.month}>
            <SectionHeader title={monthName(month)} style={styles.monthHeader} />
            <Card padded={false}>
              {entries.map((entry) => (
                <EntryRow
                  key={`${entry.kind}:${entry.from}:${entry.name}`}
                  entry={entry}
                  past={entry.to < today}
                />
              ))}
            </Card>
          </View>
        ))}
        <PressableScale
          accessibilityRole="link"
          onPress={() => openExternal(data.source.url)}
          style={styles.source}
        >
          <Text variant="caption" color="primary">
            {t('academicCalendar.source')} {data.academicYear}
          </Text>
        </PressableScale>
      </ScrollView>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} testID="calendar-screen">
      <NavBar
        title={t('academicCalendar.title')}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/more'))}
        backLabel={t('common.back')}
      />
      {body}
    </Screen>
  );
}

const useStyles = createStyles((theme) => ({
  content: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[2],
    paddingBottom: theme.spacing[10],
    gap: theme.spacing[3],
  },
  month: {
    gap: theme.spacing[1],
  },
  // The screen already sets the side margins.
  monthHeader: {
    paddingHorizontal: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  past: {
    opacity: 0.5,
  },
  mark: {
    width: 4,
    alignSelf: 'stretch',
    borderRadius: 2,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  source: {
    alignSelf: 'center',
    paddingVertical: theme.spacing[2],
  },
}));
