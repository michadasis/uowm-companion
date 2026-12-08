import { calendarEntries, daysBetween, examPeriodStatus, formatRange } from '../entries';
import type { AcademicCalendar } from '../schema';

const calendar: AcademicCalendar = {
  academicYear: '2026-2027',
  periods: [
    {
      kind: 'teaching',
      term: 'winter',
      from: '2026-09-28',
      to: '2026-12-23',
      name: 'Χειμερινό εξάμηνο',
    },
    {
      kind: 'exams',
      term: 'winter',
      from: '2027-01-18',
      to: '2027-02-05',
      name: 'Εξεταστική χειμερινού',
    },
    { kind: 'resits', term: null, from: '2027-08-30', to: '2027-09-24', name: 'Επαναληπτική' },
  ],
  holidays: [
    { from: '2026-11-17', to: '2026-11-17', name: 'Πολυτεχνείο', key: 'polytechnic' },
    {
      from: '2026-11-11',
      to: '2026-11-11',
      name: 'Αργία Καστοριάς',
      key: 'local',
      cities: ['kastoria'],
    },
    {
      from: '2026-10-26',
      to: '2026-10-26',
      name: 'Αργία Θεσσαλονίκης',
      key: 'local',
      cities: ['kozani'],
    },
  ],
  source: { url: 'https://www.uowm.gr/', label: 'Ακαδημαϊκό ημερολόγιο' },
};

describe('calendarEntries', () => {
  it('puts the periods & the city’s holidays in date order, & leaves other cities’ out', () => {
    expect(calendarEntries(calendar, 'kastoria').map((entry) => entry.from)).toEqual([
      '2026-09-28',
      '2026-11-11',
      '2026-11-17',
      '2027-01-18',
      '2027-08-30',
    ]);
    expect(calendarEntries(calendar, null).some((entry) => entry.holiday?.cities)).toBe(false);
  });
});

describe('examPeriodStatus', () => {
  it('counts down to the next exam period once it is near', () => {
    expect(examPeriodStatus(calendar, new Date(2026, 11, 8, 18))).toMatchObject({
      state: 'coming',
      days: 41,
      period: { kind: 'exams' },
    });
  });

  it('says the exam period is under way during it', () => {
    expect(examPeriodStatus(calendar, new Date(2027, 0, 20, 9))).toMatchObject({
      state: 'ongoing',
    });
  });

  it('says nothing while the next one is far off', () => {
    expect(examPeriodStatus(calendar, new Date(2026, 9, 1, 9))).toBeNull();
  });
});

describe('dates', () => {
  it('counts whole days, whatever the time', () => {
    expect(daysBetween(new Date(2026, 11, 8, 23, 59), new Date(2026, 11, 9, 0, 1))).toBe(1);
  });

  it('writes a range short, one day as itself', () => {
    expect(formatRange('2027-01-18', '2027-02-05', 'el')).toMatch(/^18 Ιαν.* – 5 Φεβ/);
    expect(formatRange('2026-11-17', '2026-11-17', 'en')).toBe('17 Nov');
  });
});
