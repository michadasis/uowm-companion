import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Switch } from 'react-native';

import { Card, createStyles, ListRow, SectionHeader, Text, useTheme } from '@/design';
import { useEclassLink } from '@/features/eclass/link';
import { useSettings } from '@/features/settings/store';
import { haptics } from '@/lib/haptics';

import { ensurePermission, notificationsSupported } from './notifications';

/** The two notifications, each a switch; turning one on asks the phone's permission first. */
export function NotificationSettings() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useStyles();
  const notifyClasses = useSettings((s) => s.notifyClasses);
  const notifyAnnouncements = useSettings((s) => s.notifyAnnouncements);
  const setNotifyClasses = useSettings((s) => s.setNotifyClasses);
  const setNotifyAnnouncements = useSettings((s) => s.setNotifyAnnouncements);
  const notifyDeadlines = useSettings((s) => s.notifyDeadlines);
  const setNotifyDeadlines = useSettings((s) => s.setNotifyDeadlines);
  const eclassLinked = useEclassLink((s) => s.link !== null);
  const [denied, setDenied] = useState(false);

  const toggle = async (on: boolean, set: (on: boolean) => void) => {
    haptics.selection();
    if (on && !(await ensurePermission())) {
      setDenied(true);
      return;
    }
    setDenied(false);
    set(on);
  };

  const row = (
    key: 'classes' | 'announcements' | 'deadlines',
    value: boolean,
    set: (on: boolean) => void,
  ) => (
    <ListRow
      icon={key === 'classes' ? 'time' : key === 'deadlines' ? 'eclass' : 'announcements'}
      title={t(`notifications.${key}`)}
      subtitle={t(`notifications.${key}Hint`)}
      accessibilityRole="switch"
      onPress={notificationsSupported ? () => void toggle(!value, set) : undefined}
      trailing={
        <Switch
          value={value}
          disabled={!notificationsSupported}
          onValueChange={(on) => void toggle(on, set)}
          trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
          thumbColor={theme.colors.surface}
          accessibilityLabel={t(`notifications.${key}`)}
          testID={`notify-${key}`}
        />
      }
    />
  );

  return (
    <>
      <SectionHeader title={t('notifications.section')} />
      <Card padded={false} style={styles.card}>
        {row('classes', notifyClasses, setNotifyClasses)}
        {row('announcements', notifyAnnouncements, setNotifyAnnouncements)}
        {eclassLinked ? row('deadlines', notifyDeadlines, setNotifyDeadlines) : null}
      </Card>
      {denied || !notificationsSupported ? (
        <Text variant="caption" color="textSubtle" style={styles.note}>
          {notificationsSupported ? t('notifications.denied') : t('notifications.unsupported')}
        </Text>
      ) : null}
    </>
  );
}

const useStyles = createStyles((theme) => ({
  card: {
    marginHorizontal: theme.spacing[4],
  },
  note: {
    paddingHorizontal: theme.spacing[5],
    paddingTop: theme.spacing[2],
  },
}));
