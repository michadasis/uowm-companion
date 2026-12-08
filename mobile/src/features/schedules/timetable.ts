import type { ClassSession } from './schema';

export interface WeekdayClasses {
  /** 1 = Monday … 7 = Sunday. */
  day: number;
  classes: ClassSession[];
}

/**
 * The group the teaching-proficiency programme (ΠΔΕ) gets in the semester
 * picker. Its classes have no semester of their own, so it is offered as a
 * group of its own, after the last semester.
 */
export const PDE_GROUP = 'pde';

/** The picker group a class belongs to: its semester, or the ΠΔΕ group. */
export function groupOf(session: ClassSession): string | undefined {
  return session.track === 'pde' ? PDE_GROUP : session.semester;
}

/**
 * The semesters present in a set of classes, in the order they first appear,
 * with the ΠΔΕ group last when any of its classes are there.
 */
export function semestersOf(classes: ClassSession[]): string[] {
  const seen: string[] = [];
  for (const session of classes) {
    if (session.track === 'pde') continue;
    if (session.semester && !seen.includes(session.semester)) seen.push(session.semester);
  }
  if (classes.some((session) => session.track === 'pde')) seen.push(PDE_GROUP);
  return seen;
}

// A semester's number by its letters: "Α΄" is 1, "ΣΤ΄" 6.
const semesterNumbers: Record<string, number> = {
  Α: 1,
  Β: 2,
  Γ: 3,
  Δ: 4,
  Ε: 5,
  ΣΤ: 6,
  Ϛ: 6,
  Ζ: 7,
  Η: 8,
  Θ: 9,
  Ι: 10,
};

/** A semester's number, from its label ("Γ΄", "Γ'", "ΣΤ΄"), or null. */
export function semesterNumber(label: string): number | null {
  const letters = /[Α-ΩϚ]+/u.exec(label)?.[0];
  return letters ? (semesterNumbers[letters] ?? null) : null;
}

/**
 * The semester to show for the one the student saved, among those a timetable
 * offers. A student's year runs over two semesters, a winter & a spring one, so
 * "Α΄" saved in the winter is "Β΄" in the spring's timetable, & back again. Null
 * when neither is offered.
 */
export function currentSemester(saved: string | null, offered: string[]): string | null {
  if (!saved) return null;
  if (offered.includes(saved)) return saved;
  const number = semesterNumber(saved);
  if (number === null) return null;
  const pair = number % 2 === 1 ? number + 1 : number - 1;
  return offered.find((label) => semesterNumber(label) === pair) ?? null;
}

/** The semesters to show for those saved, each as `currentSemester` finds it, once each. */
export function currentSemesters(saved: readonly string[], offered: string[]): string[] {
  return [
    ...new Set(
      saved.flatMap((one) => {
        const found = currentSemester(one, offered);
        return found ? [found] : [];
      }),
    ),
  ];
}

/** Minutes since midnight for an "HH:MM" time, or null when it is missing. */
export function minutesOf(time?: string): number | null {
  if (!time) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function startMinutes(session: ClassSession): number {
  return minutesOf(session.startTime) ?? Number.MAX_SAFE_INTEGER;
}

/**
 * Groups classes by weekday, keeping only days that have any & ordering both
 * the days & each day's classes by start time, so the view can show one day at
 * a time in reading order.
 */
export function byWeekday(classes: ClassSession[]): WeekdayClasses[] {
  const byDay = new Map<number, ClassSession[]>();
  for (const session of classes) {
    const day = session.day ?? 0;
    if (day < 1) continue;
    const list = byDay.get(day);
    if (list) list.push(session);
    else byDay.set(day, [session]);
  }

  return [...byDay.entries()]
    .sort(([a], [b]) => a - b)
    .map(([day, list]) => ({
      day,
      classes: [...list].sort((a, b) => startMinutes(a) - startMinutes(b)),
    }));
}

/** Today as 1 = Monday … 7 = Sunday, to match the stored day numbers. */
export function todayWeekday(now: Date = new Date()): number {
  const day = now.getDay();
  return day === 0 ? 7 : day;
}

/** A localised weekday name, e.g. "Δευτέρα" or "Monday", for day 1…7. */
export function weekdayLabel(day: number, language: string): string {
  // 1 January 2024 was a Monday; stepping from it gives each weekday's name.
  const date = new Date(Date.UTC(2024, 0, day));
  return new Intl.DateTimeFormat(language, { weekday: 'long', timeZone: 'UTC' }).format(date);
}

/** A short localised weekday name, e.g. "Δευ" or "Mon", for the day chips. */
export function weekdayShort(day: number, language: string): string {
  const date = new Date(Date.UTC(2024, 0, day));
  return new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' }).format(date);
}

export function formatClassTime(session: ClassSession): string | null {
  if (!session.startTime) return null;
  return session.endTime ? `${session.startTime} - ${session.endTime}` : session.startTime;
}

export interface UpcomingClass {
  session: ClassSession;
  /** Whole days from today to the class: 0 is today, 1 tomorrow. */
  daysAhead: number;
  /** Minutes from now until it starts; zero or less while it is in progress. */
  minutesUntil: number;
  inProgress: boolean;
}

/**
 * The class that is on now or, failing that, the next one to start. The
 * timetable repeats weekly, so the search runs a week ahead: a class already
 * over today comes round again in seven days.
 */
export function nextClass(
  classes: ClassSession[],
  now: Date = new Date(),
  /**
   * Whether classes are held on a day, from the academic calendar. Given, the
   * search skips holidays, breaks & exam periods, as far ahead as it takes.
   */
  isTeachingDay?: (date: Date) => boolean,
): UpcomingClass | undefined {
  const today = todayWeekday(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  if (isTeachingDay) {
    for (let daysAhead = 0; daysAhead <= 200; daysAhead++) {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysAhead, 12);
      if (!isTeachingDay(date)) continue;
      const weekday = todayWeekday(date);
      let best: UpcomingClass | undefined;
      for (const session of classes) {
        const start = minutesOf(session.startTime);
        if (start === null || session.day !== weekday) continue;
        const end = minutesOf(session.endTime) ?? start + 60;
        if (daysAhead === 0 && nowMinutes >= end) continue;
        const minutesUntil = daysAhead * 24 * 60 + start - nowMinutes;
        if (!best || minutesUntil < best.minutesUntil) {
          best = { session, daysAhead, minutesUntil, inProgress: minutesUntil <= 0 };
        }
      }
      if (best) return best;
    }
    return undefined;
  }

  let best: UpcomingClass | undefined;
  for (const session of classes) {
    const start = minutesOf(session.startTime);
    if (start === null || !session.day) continue;
    const end = minutesOf(session.endTime) ?? start + 60;

    let daysAhead = (session.day - today + 7) % 7;
    if (daysAhead === 0 && nowMinutes >= end) daysAhead = 7;
    const minutesUntil = daysAhead * 24 * 60 + start - nowMinutes;

    if (!best || minutesUntil < best.minutesUntil) {
      best = { session, daysAhead, minutesUntil, inProgress: minutesUntil <= 0 };
    }
  }
  return best;
}

/**
 * The class happening now & the one coming next within a single day's sorted
 * classes, by index. "Now" is a class whose span covers the moment; "next" is
 * the first class that starts after it. Either can be -1.
 */
export function nowAndNext(
  classes: ClassSession[],
  nowMinutes: number,
): { nowIndex: number; nextIndex: number } {
  let nowIndex = -1;
  classes.forEach((session, index) => {
    const start = minutesOf(session.startTime);
    const end = minutesOf(session.endTime);
    if (start === null || end === null) return;
    if (nowMinutes >= start && nowMinutes < end) nowIndex = index;
  });

  const nextIndex = classes.findIndex((session) => {
    const start = minutesOf(session.startTime);
    return start !== null && start > nowMinutes;
  });

  return { nowIndex, nextIndex };
}
