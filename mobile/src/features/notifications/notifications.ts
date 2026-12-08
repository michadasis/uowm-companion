import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { announcementsResponseSchema } from '@/features/announcements/schema';
import { academicCalendarSchema } from '@/features/calendar/schema';
import { isTeachingDay } from '@/features/calendar/status';
import { bundledDirectory, findDepartment } from '@/features/departments/useDirectory';
import { cleanTitle, hydrateEclassLink } from '@/features/eclass/link';
import type { EclassLink } from '@/features/eclass/link';
import { fetchEclassAnnouncements, fetchEclassEvents } from '@/features/eclass/useEclass';
import { mySchedule } from '@/features/home/nextUp';
import { scheduleResponseSchema } from '@/features/schedules/schema';
import { useSettings } from '@/features/settings/store';
import { useSavedCourses } from '@/features/universis/saved';
import i18n from '@/i18n';
import { apiUrl, getJson } from '@/lib/api';

import { classReminders, deadlineReminders, newAnnouncements } from './plan';

/** Notifications are a phone's: the web build has none. */
export const notificationsSupported = Platform.OS !== 'web';

const taskName = 'uowm-companion-check';
const seenKey = 'notifications:seen-announcements';
const classPrefix = 'class:';
const deadlinePrefix = 'deadline:';
const courseSeenKey = 'notifications:seen-eclass';

/** What a notification carries, to open the right screen when tapped. */
export type NotificationData =
  | { kind: 'class'; course: string }
  | { kind: 'announcement'; id: string }
  | { kind: 'eclass-announcement'; id: string }
  | { kind: 'deadline' };

/** Whether the app may notify, asking the student the first time. */
export async function ensurePermission(): Promise<boolean> {
  if (!notificationsSupported) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Android's channels, so a student can silence one kind & keep the other. */
export async function setUpChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('classes', {
    name: i18n.t('notifications.channels.classes'),
    importance: AndroidImportance.HIGH,
  });
  await Notifications.setNotificationChannelAsync('deadlines', {
    name: i18n.t('notifications.channels.deadlines'),
    importance: AndroidImportance.HIGH,
  });
  await Notifications.setNotificationChannelAsync('announcements', {
    name: i18n.t('notifications.channels.announcements'),
    importance: AndroidImportance.DEFAULT,
  });
}

async function hydrated(): Promise<void> {
  if (!useSettings.persist.hasHydrated()) await useSettings.persist.rehydrate();
  if (!useSavedCourses.persist.hasHydrated()) await useSavedCourses.persist.rehydrate();
}

async function setClassReminders(departmentId: string, now: Date): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((request) => request.identifier.startsWith(classPrefix))
      .map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier)),
  );
  const { notifyClasses, semesters } = useSettings.getState();
  if (!notifyClasses) return;

  const dept = encodeURIComponent(departmentId);
  const [timetable, calendar] = await Promise.all([
    getJson(`/api/timetable?dept=${dept}`, scheduleResponseSchema),
    getJson('/api/calendar', academicCalendarSchema).catch(() => null),
  ]);
  const courses = useSavedCourses.getState().courses ?? undefined;
  const mine = mySchedule({ classes: timetable.classes, exams: [], courses, semesters });
  if (!mine) return;
  const city = findDepartment(bundledDirectory, departmentId)?.city ?? null;
  const reminders = classReminders(
    mine.classes,
    now,
    calendar ? (date) => isTeachingDay(calendar, date, city) : undefined,
  );
  for (const reminder of reminders) {
    const data: NotificationData = { kind: 'class', course: reminder.course };
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.id,
      content: {
        title: reminder.course,
        body: reminder.room
          ? i18n.t('notifications.classBodyRoom', { time: reminder.startTime, room: reminder.room })
          : i18n.t('notifications.classBody', { time: reminder.startTime }),
        data,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: reminder.at,
        channelId: 'classes',
      },
    });
  }
}

async function notifyNewAnnouncements(departmentId: string): Promise<void> {
  if (!useSettings.getState().notifyAnnouncements) {
    // Turned on again later, the check starts afresh from what is there then.
    await AsyncStorage.removeItem(seenKey);
    return;
  }
  const { announcements } = await getJson(
    `/api/announcements?dept=${encodeURIComponent(departmentId)}`,
    announcementsResponseSchema,
  );
  const saved = await AsyncStorage.getItem(seenKey);
  const seen = saved ? (JSON.parse(saved) as string[]) : null;
  // A few at most: more than that is a feed to open, not a row of alerts.
  for (const announcement of newAnnouncements(announcements, seen).slice(0, 3)) {
    const data: NotificationData = { kind: 'announcement', id: announcement.id };
    await Notifications.scheduleNotificationAsync({
      content: {
        title: i18n.t('notifications.announcementTitle'),
        body: announcement.title,
        data,
      },
      trigger: { channelId: 'announcements' },
    });
  }
  const ids = [...new Set([...announcements.map((a) => a.id), ...(seen ?? [])])].slice(0, 200);
  await AsyncStorage.setItem(seenKey, JSON.stringify(ids));
}

/** A reminder before each eClass deadline, set again like the class reminders. */
async function setDeadlineReminders(link: EclassLink | null, now: Date): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((request) => request.identifier.startsWith(deadlinePrefix))
      .map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier)),
  );
  if (!link || !useSettings.getState().notifyDeadlines) return;
  const events = await fetchEclassEvents(link);
  for (const reminder of deadlineReminders(events, now)) {
    const data: NotificationData = { kind: 'deadline' };
    const time = reminder.due.toLocaleTimeString(i18n.language === 'el' ? 'el-GR' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.id,
      content: {
        title: reminder.title,
        body: i18n.t(
          reminder.due.getTime() - reminder.at.getTime() > 3 * 60 * 60 * 1000
            ? 'notifications.deadlineTomorrow'
            : 'notifications.deadlineSoon',
          { time, course: reminder.course ? cleanTitle(reminder.course) : '' },
        ),
        data,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: reminder.at,
        channelId: 'deadlines',
      },
    });
  }
}

/** Each new announcement of the student's eClass courses, like the department's. */
async function notifyNewCourseAnnouncements(link: EclassLink | null): Promise<void> {
  if (!link || !useSettings.getState().notifyAnnouncements) {
    await AsyncStorage.removeItem(courseSeenKey);
    return;
  }
  const announcements = await fetchEclassAnnouncements(link);
  const saved = await AsyncStorage.getItem(courseSeenKey);
  const seen = saved ? (JSON.parse(saved) as string[]) : null;
  for (const announcement of newAnnouncements(announcements, seen).slice(0, 3)) {
    const data: NotificationData = { kind: 'eclass-announcement', id: announcement.id };
    await Notifications.scheduleNotificationAsync({
      content: { title: announcement.course, body: announcement.title, data },
      trigger: { channelId: 'announcements' },
    });
  }
  const ids = [...new Set([...announcements.map((a) => a.id), ...(seen ?? [])])].slice(0, 400);
  await AsyncStorage.setItem(courseSeenKey, JSON.stringify(ids));
}

/**
 * Brings the phone's notifications in line with the settings & the latest
 * schedule: the class & deadline reminders of the next two weeks set again,
 * & any new announcement, the department's or a course's, notified. Runs when
 * the app opens or a setting changes, & in the background now & then.
 */
export async function syncNotifications(now = new Date()): Promise<void> {
  if (!notificationsSupported) return;
  await hydrated();
  const link = await hydrateEclassLink();
  const { departmentId } = useSettings.getState();
  await Promise.allSettled([
    apiUrl !== null && departmentId ? setClassReminders(departmentId, now) : null,
    apiUrl !== null && departmentId ? notifyNewAnnouncements(departmentId) : null,
    setDeadlineReminders(link, now),
    notifyNewCourseAnnouncements(link),
  ]);
}

// The background check: Android runs it every hour or so while the phone
// allows, even with the app closed. It must be defined when the bundle loads.
if (notificationsSupported) {
  TaskManager.defineTask(taskName, async () => {
    try {
      await syncNotifications();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

/** Keeps the background check registered while any notification is on. */
export async function setBackgroundCheck(on: boolean): Promise<void> {
  if (!notificationsSupported) return;
  const registered = await TaskManager.isTaskRegisteredAsync(taskName);
  if (on && !registered) await BackgroundTask.registerTaskAsync(taskName, { minimumInterval: 60 });
  if (!on && registered) await BackgroundTask.unregisterTaskAsync(taskName);
}
