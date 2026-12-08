import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import {
  Button,
  Card,
  createStyles,
  ListRow,
  ListRowSkeleton,
  NavBar,
  Screen,
  ScreenTitle,
  SkeletonGroup,
  Text,
} from '@/design';
import { PDE_GROUP, semestersOf } from '@/features/schedules/timetable';
import { useSchedule } from '@/features/schedules/useSchedule';
import { useSettings } from '@/features/settings/store';
import { haptics } from '@/lib/haptics';
import { displayNumeral } from '@/lib/greek';

/**
 * Onboarding's last step: the student's semester, among those the chosen
 * department's timetable offers, so the timetable & Home open on their own
 * classes rather than every year's at once. It can be skipped.
 */
export default function OnboardingSemesterScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const styles = useStyles();
  const { dept } = useLocalSearchParams<{ dept: string }>();
  const setDepartment = useSettings((settings) => settings.setDepartment);
  const setSemesters = useSettings((settings) => settings.setSemesters);
  const timetable = useSchedule(dept ?? null, 'timetable');
  const semesters = semestersOf(timetable.data?.classes ?? []);
  // Several can be picked: a student in Γ΄ may still owe Α΄'s courses.
  const [selected, setSelected] = useState<string[]>([]);

  // Storing the department is what ends onboarding: the root layout swaps to
  // the tabs as soon as one is stored. The semesters go in with it.
  const finish = (semesters: string[]) => {
    if (!dept) return;
    haptics.success();
    setDepartment(dept);
    setSemesters(semesters);
  };

  let body;
  if (timetable.isLoading) {
    body = (
      <SkeletonGroup accessibilityLabel={t('semesterPicker.loading')}>
        <Card padded={false}>
          <ListRowSkeleton />
          <ListRowSkeleton />
          <ListRowSkeleton />
        </Card>
      </SkeletonGroup>
    );
  } else if (semesters.length === 0) {
    body = (
      <Text variant="body" color="textMuted" testID="semester-unavailable">
        {t('semesterPicker.unavailable')}
      </Text>
    );
  } else {
    body = (
      <Card padded={false}>
        {semesters.map((semester) => (
          <ListRow
            key={semester}
            title={
              semester === PDE_GROUP
                ? t('semesterPicker.pde')
                : displayNumeral(t('schedule.semester', { semester }))
            }
            trailing="check"
            selected={selected.includes(semester)}
            accessibilityRole="checkbox"
            onPress={() => {
              haptics.selection();
              setSelected((picked) =>
                picked.includes(semester)
                  ? picked.filter((one) => one !== semester)
                  : [...picked, semester],
              );
            }}
            testID={`semester-option-${semester}`}
          />
        ))}
      </Card>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} testID="onboarding-semester-screen">
      <NavBar title="" onBack={() => router.back()} backLabel={t('common.back')} />
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenTitle title={t('semesterPicker.title')} subtitle={t('semesterPicker.subtitle')} />
        <View style={styles.list}>{body}</View>
      </ScrollView>
      <View style={styles.footer}>
        <Button
          label={t('semesterPicker.continue')}
          disabled={selected.length === 0}
          onPress={() => finish(selected)}
          testID="semester-continue"
        />
        <Button
          label={t('semesterPicker.later')}
          variant="ghost"
          onPress={() => finish([])}
          testID="semester-later"
        />
      </View>
    </Screen>
  );
}

const useStyles = createStyles((theme) => ({
  content: {
    paddingBottom: theme.spacing[6],
  },
  list: {
    paddingHorizontal: theme.spacing[4],
  },
  footer: {
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[3],
    paddingBottom: theme.spacing[4],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.background,
  },
}));
