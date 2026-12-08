import { useQuery } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';

import { parseAnnouncements, parseCalendar } from './feeds';
import type { EclassAnnouncement, EclassEvent } from './feeds';
import { calendarUrl, feedUrl, useEclassLink } from './link';
import type { EclassLink } from './link';

async function text(url: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch(url, { signal, credentials: 'omit' });
  if (!response.ok) throw new Error(`eClass answered ${response.status}`);
  return response.text();
}

/** The student's calendar: deadlines, course events, their own entries. */
export async function fetchEclassEvents(
  link: EclassLink,
  signal?: AbortSignal,
): Promise<EclassEvent[]> {
  const url = calendarUrl(link);
  if (!url) return [];
  const fetchedAt = new Date();
  return parseCalendar(await text(url, signal), fetchedAt);
}

/**
 * Every course's announcements, newest first. A course whose feed fails is
 * left out rather than failing the rest.
 */
export async function fetchEclassAnnouncements(
  link: EclassLink,
  signal?: AbortSignal,
): Promise<EclassAnnouncement[]> {
  const feeds = await Promise.allSettled(
    link.courses.map(async (course) => {
      const url = feedUrl(link, course);
      return url ? parseAnnouncements(await text(url, signal), course) : [];
    }),
  );
  return feeds
    .flatMap((feed) => (feed.status === 'fulfilled' ? feed.value : []))
    .sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));
}

// The query cache keeps dates as strings once saved to the device; these
// bring them back to dates.
const revive = <T extends { date?: Date | null; at?: Date | null }>(item: T): T => ({
  ...item,
  ...('date' in item && item.date ? { date: new Date(item.date) } : {}),
  ...('at' in item && item.at ? { at: new Date(item.at) } : {}),
});

const minute = 60 * 1000;

export function useEclassEvents(): UseQueryResult<EclassEvent[]> {
  const link = useEclassLink((s) => s.link);
  return useQuery({
    queryKey: ['eclass', 'events', link?.uid ?? null],
    queryFn: ({ signal }) => fetchEclassEvents(link!, signal),
    select: (events) => events.map(revive),
    enabled: link !== null,
    staleTime: 15 * minute,
  });
}

export function useEclassAnnouncements(): UseQueryResult<EclassAnnouncement[]> {
  const link = useEclassLink((s) => s.link);
  return useQuery({
    queryKey: ['eclass', 'announcements', link?.uid ?? null, link?.courses.length ?? 0],
    queryFn: ({ signal }) => fetchEclassAnnouncements(link!, signal),
    select: (items) => items.map(revive),
    enabled: link !== null,
    staleTime: 15 * minute,
  });
}
