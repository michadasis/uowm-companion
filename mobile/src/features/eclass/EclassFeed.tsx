import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, View } from 'react-native';

import {
  Card,
  CardSkeleton,
  createStyles,
  SearchField,
  SkeletonGroup,
  StateView,
  Text,
  useTheme,
} from '@/design';
import { formatListDate } from '@/features/announcements/format';
import { fold } from '@/lib/greek';

import type { EclassAnnouncement } from './feeds';
import { useEclassLink } from './link';
import { useEclassAnnouncements } from './useEclass';

function EclassCard({ item, onPress }: { item: EclassAnnouncement; onPress: () => void }) {
  const { i18n } = useTranslation();
  const styles = useStyles();
  const date = item.date ? formatListDate(item.date.toISOString(), i18n.language) : null;
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`${item.course}: ${item.title}`}
      style={styles.card}
    >
      <View style={styles.meta}>
        <Text variant="caption" color="primary" numberOfLines={1} style={styles.course}>
          {item.course}
        </Text>
        {date ? (
          <Text variant="caption" color="textSubtle">
            {date}
          </Text>
        ) : null}
      </View>
      <Text variant="subheading" numberOfLines={3}>
        {item.title}
      </Text>
      {item.paragraphs[0] ? (
        <Text variant="callout" color="textMuted" numberOfLines={2}>
          {item.paragraphs[0]}
        </Text>
      ) : null}
    </Card>
  );
}

/** Every course's announcements from eClass, newest first, or the way to connect it. */
export function EclassFeed() {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useStyles();
  const router = useRouter();
  const linked = useEclassLink((s) => s.link !== null);
  const { data, isLoading, isRefetching, refetch } = useEclassAnnouncements();
  const [query, setQuery] = useState('');

  if (!linked) {
    return (
      <StateView
        kind="empty"
        icon="eclass"
        title={t('eclass.link.title')}
        message={t('eclass.announcements.connect')}
        action={{
          label: t('eclass.link.title'),
          onPress: () => router.push('/eclass-login' as Href),
        }}
        testID="eclass-feed-connect"
      />
    );
  }
  if (isLoading) {
    return (
      <SkeletonGroup accessibilityLabel={t('states.loading')} style={styles.loading}>
        {[0, 1, 2].map((i) => (
          <CardSkeleton key={i} />
        ))}
      </SkeletonGroup>
    );
  }
  if (!data) {
    return (
      <StateView
        kind="error"
        title={t('states.error.title')}
        message={t('states.error.message')}
        action={{ label: t('states.error.retry'), onPress: () => void refetch() }}
      />
    );
  }

  const words = fold(query).split(' ').filter(Boolean);
  const results = data.filter((item) => {
    const text = fold(`${item.course} ${item.title} ${item.paragraphs.join(' ')}`);
    return words.every((word) => text.includes(word));
  });

  return (
    <FlashList
      data={results}
      keyExtractor={(item) => item.id}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => void refetch()}
          tintColor={theme.colors.primary}
          colors={[theme.colors.primary]}
        />
      }
      ListHeaderComponent={
        <View style={styles.header}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder={t('announcements.search')}
            clearLabel={t('departmentPicker.clearSearch')}
            testID="eclass-search"
          />
        </View>
      }
      ListEmptyComponent={
        <View style={styles.empty}>
          <StateView
            kind="empty"
            icon={query ? 'search' : 'announcements'}
            title={query ? t('announcements.noResults.title') : t('eclass.announcements.empty')}
            message={query ? t('announcements.noResults.message') : undefined}
          />
        </View>
      }
      renderItem={({ item }) => (
        <EclassCard
          item={item}
          onPress={() =>
            router.push({
              pathname: '/eclass-announcement',
              params: { id: item.id },
            } as unknown as Href)
          }
        />
      )}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
    />
  );
}

const useStyles = createStyles((theme) => ({
  content: {
    paddingBottom: theme.spacing[8],
  },
  loading: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[3],
    gap: theme.spacing[3],
  },
  header: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[3],
    paddingBottom: theme.spacing[3],
  },
  empty: {
    paddingTop: theme.spacing[8],
  },
  separator: {
    height: theme.spacing[3],
  },
  card: {
    marginHorizontal: theme.spacing[4],
    gap: theme.spacing[2],
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[3],
  },
  course: {
    flexShrink: 1,
  },
}));
