import type { EclassEvent } from '@/features/eclass/feeds';
import type { ClassSession } from '@/features/schedules/schema';
import { minutesOf, todayWeekday } from '@/features/schedules/timetable';

/** How long before a class its reminder comes. */
export const reminderLeadMinutes = 15;
/** How far ahead reminders are set; they are set again each time the app or its background check runs. */
export const reminderDays = 14;

export interface ClassReminder {
  /** Stable for the same class on the same day, so setting them again replaces rather than doubles. */
  id: string;
  at: Date;
  course: string;
  startTime: string;
  room?: string;
}

/**
 * A reminder before each of the student's classes over the next `days`, on the
 * days classes are held — holidays, breaks & exam periods skipped, when the
 * academic calendar is known — & none for a class already started.
 */
export function classReminders(
  classes: ClassSession[],
  now: Date,
  isTeachingDay?: (date: Date) => boolean,
  days = reminderDays,
  lead = reminderLeadMinutes,
): ClassReminder[] {
  const reminders: ClassReminder[] = [];
  for (let ahead = 0; ahead < days; ahead++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, 12);
    if (isTeachingDay && !isTeachingDay(date)) continue;
    const weekday = todayWeekday(date);
    for (const session of classes) {
      const start = minutesOf(session.startTime);
      if (session.day !== weekday || start === null || !session.startTime) continue;
      const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, start - lead);
      if (at.getTime() <= now.getTime()) continue;
      const day = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
      reminders.push({
        id: `class:${day}:${session.startTime}:${session.course}`,
        at,
        course: session.course,
        startTime: session.startTime,
        room: session.room ?? undefined,
      });
    }
  }
  return reminders.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/**
 * The announcements that came in since the ones already seen, newest first.
 * The first check only notes what is there: a student turning notifications
 * on shouldn't get the whole feed at once.
 */
export function newAnnouncements<T extends { id: string }>(
  announcements: T[],
  seen: readonly string[] | null,
): T[] {
  if (seen === null) return [];
  const known = new Set(seen);
  return announcements.filter((announcement) => !known.has(announcement.id));
}

export interface DeadlineReminder {
  id: string;
  at: Date;
  course: string | null;
  title: string;
  due: Date;
}

/**
 * A reminder for each eClass deadline of the next `days`: the day before, or two
 * hours before one that is already less than a day away.
 */
export function deadlineReminders(
  events: EclassEvent[],
  now: Date,
  days = reminderDays,
): DeadlineReminder[] {
  const until = now.getTime() + days * 24 * 60 * 60 * 1000;
  return events.flatMap((event): DeadlineReminder[] => {
    if (event.kind !== 'deadline' || !event.at) return [];
    const due = event.at.getTime();
    if (due <= now.getTime() || due > until) return [];
    const dayBefore = due - 24 * 60 * 60 * 1000;
    const shortly = due - 2 * 60 * 60 * 1000;
    const at = dayBefore > now.getTime() ? dayBefore : shortly > now.getTime() ? shortly : null;
    if (at === null) return [];
    return [
      {
        id: `deadline:${due}:${event.course ?? ''}:${event.title}`,
        at: new Date(at),
        course: event.course,
        title: event.title,
        due: event.at,
      },
    ];
  });
}
