import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView } from 'react-native';

import { Chip, createStyles } from '@/design';
import { openExternal } from '@/features/content/links';
import { services } from '@/features/links/services';

/**
 * The places a student goes from here most days, one tap away: the
 * university's services, then the year's calendar.
 */
export function QuickLinks() {
  const { t } = useTranslation();
  const router = useRouter();
  const styles = useStyles();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      testID="home-quick-links"
    >
      {services
        .filter((service) => service.id !== 'eudoxus')
        .map((service) => (
          <Chip
            key={service.id}
            icon={service.icon}
            label={t(`services.${service.id}.name`)}
            onPress={() => openExternal(service.url)}
            testID={`home-link-${service.id}`}
          />
        ))}
      <Chip
        icon="calendar"
        label={t('more.studies.calendar')}
        onPress={() => router.push('/calendar' as Href)}
        testID="home-link-calendar"
      />
    </ScrollView>
  );
}

const useStyles = createStyles((theme) => ({
  row: {
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[4],
  },
}));
