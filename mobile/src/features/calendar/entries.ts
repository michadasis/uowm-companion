import type { AcademicCalendar, CalendarHoliday, CalendarPeriod } from './schema';
import { dateOf, isoDay } from './status';

export type EntryKind = CalendarPeriod['kind'] | 'holiday';

/** A dated line of the academic calendar: a period, or a holiday. */
export interface CalendarEntry {
  kind: EntryKind;
  from: string;
  to: string;
  /** The period's name; a holiday's is given by `holiday`. */
  name: string;
  holiday?: CalendarHoliday;
}

/**
 * The year's periods & the holidays that apply in a city — the nationwide ones
 * & that city's own — in date order, a period before a holiday that starts the
 * same day.
 */
export function calendarEntries(calendar: AcademicCalendar, city: string | null): CalendarEntry[] {
  const periods: CalendarEntry[] = calendar.periods.map((period) => ({
    kind: period.kind,
    from: period.from,
    to: period.to,
    name: period.name,
  }));
  const holidays: CalendarEntry[] = calendar.holidays
    .filter((holiday) => !holiday.cities || (city !== null && holiday.cities.includes(city)))
    .map((holiday) => ({
      kind: 'holiday',
      from: holiday.from,
      to: holiday.to,
      name: holiday.name,
      holiday,
    }));
  return [...periods, ...holidays].sort(
    (a, b) =>
      a.from.localeCompare(b.from) || Number(a.kind === 'holiday') - Number(b.kind === 'holiday'),
  );
}

/** Whole days from one day to another, by the calendar, not by the clock. */
export function daysBetween(from: Date, to: Date): number {
  return Math.round((dateOf(isoDay(to)).getTime() - dateOf(isoDay(from)).getTime()) / 86_400_000);
}

export type ExamPeriodStatus =
  | { state: 'ongoing'; period: CalendarPeriod }
  | { state: 'coming'; period: CalendarPeriod; days: number };

/**
 * An exam period under way, or the next one when it starts within `withinDays`
 * — the stretch in which a student starts counting the days.
 */
export function examPeriodStatus(
  calendar: AcademicCalendar,
  now: Date,
  withinDays = 60,
): ExamPeriodStatus | null {
  const today = isoDay(now);
  const exams = calendar.periods
    .filter((period) => period.kind === 'exams' || period.kind === 'resits')
    .sort((a, b) => a.from.localeCompare(b.from));
  const ongoing = exams.find((period) => period.from <= today && today <= period.to);
  if (ongoing) return { state: 'ongoing', period: ongoing };
  const next = exams.find((period) => period.from > today);
  if (!next) return null;
  const days = daysBetween(now, dateOf(next.from));
  return days <= withinDays ? { state: 'coming', period: next, days } : null;
}

/**
 * "18 Ιαν." or "18 Ιαν. – 5 Φεβ.", the year left out; `long` writes the month
 * out, "18 Ιανουαρίου", for a date inside a sentence.
 */
export function formatRange(
  from: string,
  to: string,
  language: string,
  month: 'short' | 'long' = 'short',
): string {
  const format = new Intl.DateTimeFormat(language === 'el' ? 'el-GR' : 'en-GB', {
    day: 'numeric',
    month,
  });
  const start = format.format(dateOf(from));
  return from === to ? start : `${start} – ${format.format(dateOf(to))}`;
}
