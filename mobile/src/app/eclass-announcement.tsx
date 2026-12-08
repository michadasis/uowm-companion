import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { Button, createStyles, NavBar, Screen, StateView, Text } from '@/design';
import { formatListDate } from '@/features/announcements/format';
import { openExternal } from '@/features/content/links';
import { courseUrl } from '@/features/eclass/link';
import { useEclassAnnouncements } from '@/features/eclass/useEclass';

/**
 * A course announcement from eClass, read in the app: its text as paragraphs,
 * with the way to the original & the course, for what it links or attaches.
 */
export default function EclassAnnouncementScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useEclassAnnouncements();
  const item = data?.find((announcement) => announcement.id === id);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/announcements'));

  return (
    <Screen edges={['top', 'bottom']} testID="eclass-announcement">
      <NavBar title="" onBack={goBack} backLabel={t('common.back')} />
      {item ? (
        <ScrollView contentContainerStyle={styles.content}>
          <Text variant="label" color="primary">
            {item.course}
          </Text>
          <Text variant="title" accessibilityRole="header">
            {item.title}
          </Text>
          {item.date ? (
            <Text variant="caption" color="textSubtle">
              {formatListDate(item.date.toISOString(), i18n.language)}
            </Text>
          ) : null}
          <View style={styles.body}>
            {item.paragraphs.map((paragraph, index) => (
              <Text key={index} variant="body" selectable>
                {paragraph}
              </Text>
            ))}
          </View>
          <View style={styles.actions}>
            <Button
              label={t('eclass.announcements.open')}
              icon="externalLink"
              variant="secondary"
              onPress={() => openExternal(item.url)}
            />
            <Button
              label={t('eclass.announcements.course')}
              variant="ghost"
              onPress={() => openExternal(courseUrl(item.courseCode))}
            />
          </View>
        </ScrollView>
      ) : (
        <StateView
          kind="empty"
          icon="announcements"
          title={t('announcements.notFound.title')}
          message={t('announcements.notFound.message')}
        />
      )}
    </Screen>
  );
}

const useStyles = createStyles((theme) => ({
  content: {
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[10],
    gap: theme.spacing[2],
  },
  body: {
    gap: theme.spacing[3],
    paddingTop: theme.spacing[3],
  },
  actions: {
    gap: theme.spacing[2],
    paddingTop: theme.spacing[5],
  },
}));
