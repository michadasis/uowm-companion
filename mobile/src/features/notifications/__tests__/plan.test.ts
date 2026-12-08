import type { Announcement } from '@/features/announcements/schema';
import type { ClassSession } from '@/features/schedules/schema';

import { classReminders, deadlineReminders, newAnnouncements } from '../plan';

const classes: ClassSession[] = [
  { course: 'Φυσική', day: 1, startTime: '11:00', endTime: '13:00', room: 'Μ.Αμφ.' },
  { course: 'Ηλεκτρονική', day: 2, startTime: '09:00', endTime: '11:00' },
  { course: 'Χωρίς ώρα', day: 3 },
];

// Monday 7 December 2026, 10:50: Monday's class is fifteen minutes off & ten minutes away.
const monday = new Date(2026, 11, 7, 10, 50);

describe('classReminders', () => {
  it('sets one fifteen minutes before each class of the next days, none already past', () => {
    const reminders = classReminders(classes, monday, undefined, 8);
    expect(
      reminders.map((r) => [r.course, r.at.getDate(), r.at.getHours(), r.at.getMinutes()]),
    ).toEqual([
      ['Ηλεκτρονική', 8, 8, 45],
      ['Φυσική', 14, 10, 45],
    ]);
    expect(reminders[1]?.room).toBe('Μ.Αμφ.');
  });

  it('skips the days no classes are held', () => {
    const noTuesdays = (date: Date) => date.getDay() !== 2;
    expect(classReminders(classes, monday, noTuesdays, 8).map((r) => r.course)).toEqual(['Φυσική']);
  });

  it('names a class on a day the same way each time, so setting them again replaces them', () => {
    const first = classReminders(classes, monday, undefined, 3).map((r) => r.id);
    const again = classReminders(classes, new Date(2026, 11, 7, 10, 55), undefined, 3).map(
      (r) => r.id,
    );
    expect(again).toEqual(first);
  });
});

describe('newAnnouncements', () => {
  const item = (id: string) => ({ id, title: id }) as Announcement;

  it('gives the ones not seen before', () => {
    expect(newAnnouncements([item('cs:3'), item('cs:2'), item('cs:1')], ['cs:2', 'cs:1'])).toEqual([
      item('cs:3'),
    ]);
  });

  it('gives none the first time, which only notes what is there', () => {
    expect(newAnnouncements([item('cs:1')], null)).toEqual([]);
  });
});

describe('deadlineReminders', () => {
  const event = (title: string, at: Date | null, kind: 'deadline' | 'course' = 'deadline') => ({
    kind,
    course: 'Φυσική',
    title,
    at,
  });
  const now = new Date(2026, 11, 8, 12);

  it('reminds the day before, or two hours before one due within a day', () => {
    const reminders = deadlineReminders(
      [
        event('Εργασία 1', new Date(2026, 11, 10, 23, 59)),
        event('Quiz', new Date(2026, 11, 8, 20)),
        event('Χωρίς προθεσμία', null),
        event('Πρόοδος', new Date(2026, 11, 11, 10), 'course'),
        event('Πέρασε', new Date(2026, 11, 7)),
      ],
      now,
    );
    expect(reminders.map((r) => [r.title, r.at])).toEqual([
      ['Εργασία 1', new Date(2026, 11, 9, 23, 59)],
      ['Quiz', new Date(2026, 11, 8, 18)],
    ]);
  });
});
