import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import type { TFunction } from 'i18next';

import { Card, createStyles, Icon, PressableScale, SectionHeader, Text } from '@/design';
import { daysBetween } from '@/features/calendar/entries';
import { openExternal } from '@/features/content/links';
import { EmptyHint } from '@/features/home/EmptyHint';

import { upcoming } from './feeds';
import type { EclassEvent } from './feeds';
import { cleanTitle, courseUrl, eclassOrigin, useEclassLink } from './link';
import { useEclassEvents } from './useEclass';

/** How far ahead Home looks for deadlines. */
const horizonDays = 14;

function when(event: EclassEvent, now: Date, t: TFunction, lang: string): string {
  const at = event.at!;
  const days = daysBetween(now, at);
  const time = at.toLocaleTimeString(lang === 'el' ? 'el-GR' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  if (days === 0) return t('eclass.deadlines.today', { time });
  if (days === 1) return t('eclass.deadlines.tomorrow', { time });
  return t('eclass.deadlines.inDays', { count: days });
}

/**
 * The student's next eClass deadlines & course events, from their calendar:
 * what is due, for which course, & when. A tap opens the course on eClass,
 * where the work is handed in.
 */
export function DeadlinesSection({ now = new Date() }: { now?: Date }) {
  const { t, i18n } = useTranslation();
  const styles = useStyles();
  const link = useEclassLink((s) => s.link);
  const { data } = useEclassEvents();
  if (!link) return null;

  const until = now.getTime() + horizonDays * 24 * 60 * 60 * 1000;
  const next = upcoming(data ?? [], now)
    .filter((event) => event.kind !== 'other' && event.at!.getTime() <= until)
    .slice(0, 4);
  // The calendar names a course by its title; the link knows its code.
  const codeOf = (course: string | null) =>
    course
      ? link.courses.find((c) => cleanTitle(c.title) === cleanTitle(course) || c.title === course)
          ?.code
      : undefined;

  return (
    <View>
      <SectionHeader title={t('eclass.deadlines.title')} />
      {data && next.length === 0 ? (
        <EmptyHint icon="eclass" text={t('eclass.deadlines.none')} />
      ) : (
        <Card padded={false} style={styles.card} testID="home-deadlines">
          {next.map((event, index) => {
            const code = codeOf(event.course);
            return (
              <PressableScale
                key={`${event.course}:${event.title}:${event.at!.getTime()}`}
                accessibilityRole="link"
                onPress={() =>
                  openExternal(
                    code ? courseUrl(code) : `${eclassOrigin}/main/personal_calendar/index.php`,
                  )
                }
                accessibilityLabel={`${when(event, now, t, i18n.language)}, ${event.course ?? ''} ${event.title}`}
                style={[styles.row, index > 0 ? styles.rule : null]}
              >
                <View style={styles.when}>
                  <Text variant="label" color={event.kind === 'deadline' ? 'primary' : 'textMuted'}>
                    {when(event, now, t, i18n.language)}
                  </Text>
                </View>
                <View style={styles.what}>
                  <Text variant="callout" numberOfLines={2}>
                    {event.title}
                  </Text>
                  {event.course ? (
                    <Text variant="caption" color="textSubtle" numberOfLines={1}>
                      {cleanTitle(event.course)}
                    </Text>
                  ) : null}
                </View>
                <Icon name="externalLink" size={16} color="textSubtle" />
              </PressableScale>
            );
          })}
        </Card>
      )}
    </View>
  );
}

const useStyles = createStyles((theme) => ({
  card: {
    marginHorizontal: theme.spacing[4],
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
  rule: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  when: {
    width: 96,
  },
  what: {
    flex: 1,
    gap: 2,
  },
}));
