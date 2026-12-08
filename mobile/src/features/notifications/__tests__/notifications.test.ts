import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

import '@/i18n';
import * as api from '@/lib/api';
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
  useSettings.setState({ ...defaultSettings, departmentId: 'cs', semester: 'Α΄' });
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
