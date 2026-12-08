import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

import '@/i18n';
import * as api from '@/lib/api';
import { useEclassLink } from '@/features/eclass/link';
import { defaultSettings, useSettings } from '@/features/settings/store';

import { syncNotifications } from '../notifications';

jest.mock('@/lib/api', () => ({
  ...jest.requireActual<typeof import('@/lib/api')>('@/lib/api'),
  apiUrl: 'https://backend.test',
  getJson: jest.fn(),
}));

const getJson = api.getJson as jest.MockedFunction<typeof api.getJson>;
const schedule = Notifications.scheduleNotificationAsync as jest.Mock;

let feed = [{ id: 'cs:1', title: 'Παλιά ανακοίνωση' }];
beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  useSettings.setState({ ...defaultSettings, departmentId: 'cs', semesters: ['Α΄'] });
  feed = [{ id: 'cs:1', title: 'Παλιά ανακοίνωση' }];
  getJson.mockImplementation((path: string) => {
    if (path.startsWith('/api/timetable'))
      return Promise.resolve({
        classes: [
          {
            course: 'Φυσική',
            day: 2,
            startTime: '11:00',
            endTime: '13:00',
            semester: 'Α΄',
            room: 'Μ.Αμφ.',
          },
          { course: 'Δίκτυα', day: 2, startTime: '09:00', endTime: '11:00', semester: 'Γ΄' },
        ],
      } as never);
    if (path.startsWith('/api/announcements'))
      return Promise.resolve({ announcements: feed } as never);
    return Promise.reject(new Error('offline'));
  });
});

// Monday 7 December 2026, in the morning.
const monday = new Date(2026, 11, 7, 9);

it('sets reminders for the student’s own classes only, & nothing while both are off', async () => {
  await syncNotifications(monday);
  expect(schedule).not.toHaveBeenCalled();

  useSettings.setState({ notifyClasses: true });
  await syncNotifications(monday);
  const courses = schedule.mock.calls.map(([request]) => request.content.title);
  expect(new Set(courses)).toEqual(new Set(['Φυσική']));
  expect(schedule.mock.calls[0]![0]).toMatchObject({
    identifier: expect.stringMatching(/^class:/),
    content: { body: 'Στις 11:00, Μ.Αμφ.', data: { kind: 'class', course: 'Φυσική' } },
    trigger: { date: new Date(2026, 11, 8, 10, 45), channelId: 'classes' },
  });
});

it('notifies an announcement only once it is new since the last check', async () => {
  useSettings.setState({ notifyAnnouncements: true });
  await syncNotifications(monday);
  expect(schedule).not.toHaveBeenCalled();

  feed = [{ id: 'cs:2', title: 'Πρόγραμμα εξεταστικής' }, ...feed];
  await syncNotifications(monday);
  expect(schedule).toHaveBeenCalledTimes(1);
  expect(schedule.mock.calls[0]![0].content).toMatchObject({
    body: 'Πρόγραμμα εξεταστικής',
    data: { kind: 'announcement', id: 'cs:2' },
  });

  await syncNotifications(monday);
  expect(schedule).toHaveBeenCalledTimes(1);
});

describe('with eClass connected', () => {
  const token = 'b'.repeat(40);
  let rssItems = '';
  beforeEach(() => {
    useEclassLink.setState({
      hydrated: true,
      link: {
        uid: '77',
        calendarToken: token,
        courses: [{ code: 'CS201', title: 'Φυσική', feedToken: token }],
        linkedAt: 1,
      },
    });
    rssItems =
      '<item><title>Παλιά</title><link>https://eclass.uowm.gr/x?an_id=1</link><pubDate>Mon, 30 Nov 2026 10:00:00 +0200</pubDate></item>';
    jest.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      const body = url.includes('icalendar.php')
        ? 'BEGIN:VEVENT\r\nDTSTART:20261210T235900\r\nSUMMARY:[DEADLINE] Φυσική: Εργασία 2\r\nEND:VEVENT'
        : `<rss><channel>${rssItems}</channel></rss>`;
      return Promise.resolve(new Response(body, { status: 200 }));
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    useEclassLink.setState({ link: null, hydrated: false });
  });

  it('reminds of a deadline the day before, & notifies a new course announcement once', async () => {
    useSettings.setState({ notifyDeadlines: true, notifyAnnouncements: true });
    await syncNotifications(monday);
    const deadline = schedule.mock.calls.find(([r]) => r.content.data.kind === 'deadline');
    expect(deadline![0]).toMatchObject({
      content: { title: 'Εργασία 2', body: 'Αύριο στις 23:59 · Φυσική' },
      trigger: { date: new Date(2026, 11, 9, 23, 59), channelId: 'deadlines' },
    });
    expect(schedule.mock.calls.some(([r]) => r.content.data.kind === 'eclass-announcement')).toBe(
      false,
    );

    schedule.mockClear();
    rssItems =
      '<item><title>Αλλαγή αίθουσας</title><link>https://eclass.uowm.gr/x?an_id=2</link></item>' +
      rssItems;
    await syncNotifications(monday);
    const course = schedule.mock.calls.filter(
      ([r]) => r.content.data.kind === 'eclass-announcement',
    );
    expect(course).toHaveLength(1);
    expect(course[0]![0].content).toMatchObject({ title: 'Φυσική', body: 'Αλλαγή αίθουσας' });
  });
});
