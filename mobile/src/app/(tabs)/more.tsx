import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';

import {
  Card,
  createStyles,
  Icon,
  ListRow,
  Screen,
  ScreenTitle,
  SectionHeader,
  SegmentedControl,
  Text,
  useTheme,
} from '@/design';
import { openExternal } from '@/features/content/links';
import { useEclassLink } from '@/features/eclass/link';
import { describeDepartment } from '@/features/departments/describe';
import { findDepartment, useDirectory } from '@/features/departments/useDirectory';
import { services } from '@/features/links/services';
import { NotificationSettings } from '@/features/notifications/NotificationSettings';
import { useSettings } from '@/features/settings/store';
import type { Language } from '@/features/settings/store';
import { useSavedCourses } from '@/features/universis/saved';
import { disconnectUniversis, useStudentCourses } from '@/features/universis/useStudentCourses';
import { showDeveloperTools } from '@/lib/env';

export default function MoreScreen() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const router = useRouter();
  const styles = useStyles();
  const directory = useDirectory();
  const departmentId = useSettings((settings) => settings.departmentId);
  const theme = useSettings((settings) => settings.theme);
  const setTheme = useSettings((settings) => settings.setTheme);
  const setLanguage = useSettings((settings) => settings.setLanguage);
  const showBreakfast = useSettings((settings) => settings.showBreakfast);
  const setShowBreakfast = useSettings((settings) => settings.setShowBreakfast);
  const { colors } = useTheme();
  const department = findDepartment(directory, departmentId);
  const universis = useStudentCourses();
  const eclass = useEclassLink((s) => s.link);
  const queryClient = useQueryClient();
  const disconnectEclass = async () => {
    await useEclassLink.getState().forget();
    queryClient.removeQueries({ queryKey: ['eclass'] });
  };
  // While linked, the department is the one Universis records: not changed by hand.
  const universisDepartment = useSavedCourses((s) => s.departmentId);
  const locked = universis.connected || universis.expired ? universisDepartment !== null : false;

  return (
    <Screen tone="stone" testID="more-screen">
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenTitle title={t('more.title')} tone="stone" icon="more" />

        <SectionHeader title={t('more.department.section')} />
        <Card padded={false} style={styles.card}>
          <ListRow
            icon="department"
            title={department?.shortName[language] ?? t('more.department.change')}
            subtitle={department ? describeDepartment(directory, department, language) : undefined}
            // Set by Universis, the department says so where the arrow would be.
            trailing={
              locked ? (
                <Text variant="caption" color="textSubtle">
                  {t('more.department.fromUniversis')}
                </Text>
              ) : (
                'chevron'
              )
            }
            onPress={locked ? undefined : () => router.push('/settings/department')}
            testID="more-department"
          />
        </Card>

        <SectionHeader title={t('more.studies.section')} />
        <Card padded={false} style={styles.card}>
          <ListRow
            icon="grades"
            title={t('more.studies.grades')}
            subtitle={
              universis.courses !== undefined
                ? t('more.studies.gradesHint')
                : t('more.studies.gradesConnect')
            }
            trailing="chevron"
            onPress={() => router.push('/grades' as Href)}
            testID="more-grades"
          />
          <ListRow
            icon="calendar"
            title={t('more.studies.calendar')}
            subtitle={t('more.studies.calendarHint')}
            trailing="chevron"
            onPress={() => router.push('/calendar' as Href)}
            testID="more-calendar"
          />
          {/* The link lives here, out of the way, rather than on the schedule. */}
          {universis.connected ? (
            <ListRow
              icon="department"
              title={t('more.studies.universisLinked')}
              subtitle={t('more.studies.universisLinkedHint')}
              value={t('universis.signOut')}
              onPress={() => void disconnectUniversis()}
              testID="more-universis-signout"
            />
          ) : (
            <ListRow
              icon="department"
              title={t('universis.link.title')}
              subtitle={t('universis.link.hint')}
              trailing="chevron"
              onPress={() => router.push('/universis-login' as Href)}
              testID="more-universis-connect"
            />
          )}
          {eclass ? (
            <ListRow
              icon="eclass"
              title={t('eclass.link.linked')}
              subtitle={t('eclass.link.linkedHint', { count: eclass.courses.length })}
              value={t('eclass.link.signOut')}
              onPress={() => void disconnectEclass()}
              testID="more-eclass-signout"
            />
          ) : (
            <ListRow
              icon="eclass"
              title={t('eclass.link.title')}
              subtitle={t('eclass.link.hint')}
              trailing="chevron"
              onPress={() => router.push('/eclass-login' as Href)}
              testID="more-eclass-connect"
            />
          )}
        </Card>

        <SectionHeader title={t('more.links.section')} />
        <Card padded={false} style={styles.card}>
          {services.map((service) => (
            <ListRow
              key={service.id}
              icon={service.icon}
              title={t(`services.${service.id}.name`)}
              subtitle={t(`services.${service.id}.hint`)}
              trailing={<Icon name="externalLink" size={18} color="textSubtle" />}
              accessibilityRole="link"
              onPress={() => openExternal(service.url)}
              testID={`more-link-${service.id}`}
            />
          ))}
          {department ? (
            <ListRow
              icon="website"
              title={t('more.links.departmentSite')}
              subtitle={department.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
              trailing={<Icon name="externalLink" size={18} color="textSubtle" />}
              accessibilityRole="link"
              onPress={() => openExternal(department.website)}
              testID="more-link-department"
            />
          ) : null}
        </Card>

        <NotificationSettings />

        <SectionHeader title={t('more.lesxi.section')} />
        <Card padded={false} style={styles.card}>
          <ListRow
            icon="breakfast"
            title={t('more.lesxi.breakfast')}
            subtitle={t('more.lesxi.breakfastHint')}
            accessibilityRole="switch"
            onPress={() => setShowBreakfast(!showBreakfast)}
            trailing={
              <Switch
                value={showBreakfast}
                onValueChange={setShowBreakfast}
                trackColor={{ false: colors.borderStrong, true: colors.primary }}
                thumbColor={colors.surface}
                accessibilityLabel={t('more.lesxi.breakfast')}
                testID="more-show-breakfast"
              />
            }
          />
        </Card>

        <SectionHeader title={t('more.appearance.section')} />
        <Card style={styles.card}>
          <View style={styles.setting}>
            <Text variant="label" color="textMuted">
              {t('more.appearance.theme')}
            </Text>
            <SegmentedControl
              accessibilityLabel={t('more.appearance.theme')}
              options={[
                { value: 'system', label: t('more.appearance.themes.system') },
                { value: 'light', label: t('more.appearance.themes.light') },
                { value: 'dark', label: t('more.appearance.themes.dark') },
              ]}
              value={theme}
              onChange={setTheme}
              testID="more-theme"
            />
          </View>
          <View style={styles.setting}>
            <Text variant="label" color="textMuted">
              {t('more.appearance.language')}
            </Text>
            <SegmentedControl
              accessibilityLabel={t('more.appearance.language')}
              options={[
                { value: 'el', label: 'Ελληνικά' },
                { value: 'en', label: 'English' },
              ]}
              value={language}
              onChange={setLanguage}
              testID="more-language"
            />
          </View>
        </Card>

        {showDeveloperTools ? (
          <>
            <SectionHeader title={t('more.developer.section')} />
            <Card padded={false} style={styles.card}>
              <ListRow
                icon="designSystem"
                title={t('more.developer.designSystem')}
                subtitle={t('more.developer.designSystemHint')}
                trailing="chevron"
                onPress={() => router.push('/design-system')}
                testID="more-design-system"
              />
            </Card>
          </>
        ) : null}

        <SectionHeader title={t('more.about.section')} />
        <Card padded={false} style={styles.card}>
          <ListRow
            icon="about"
            title={t('more.about.version')}
            value={Constants.expoConfig?.version ?? ''}
          />
        </Card>
        <Text variant="caption" color="textSubtle" style={styles.notice}>
          {t('app.unofficial')}
        </Text>
      </ScrollView>
    </Screen>
  );
}

const useStyles = createStyles((theme) => ({
  content: {
    paddingBottom: theme.spacing[8],
  },
  card: {
    marginHorizontal: theme.spacing[4],
    gap: theme.spacing[4],
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: theme.spacing[4],
    backgroundColor: theme.colors.border,
  },
  setting: {
    gap: theme.spacing[2],
  },
  notice: {
    paddingHorizontal: theme.spacing[5],
    paddingTop: theme.spacing[3],
  },
}));
