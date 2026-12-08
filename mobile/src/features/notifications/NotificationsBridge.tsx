import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useEclassLink } from '@/features/eclass/link';
import { useSettings } from '@/features/settings/store';
import { useSavedCourses } from '@/features/universis/saved';

import {
  notificationsSupported,
  setBackgroundCheck,
  setUpChannels,
  syncNotifications,
} from './notifications';
import type { NotificationData } from './notifications';

/**
 * Keeps the phone's notifications in step with the app, & opens the screen a
 * tapped notification is about: the announcement, or the class's course. It
 * renders nothing; the root layout mounts it once the student is set up.
 */
export function NotificationsBridge() {
  const router = useRouter();
  const notifyClasses = useSettings((s) => s.notifyClasses);
  const notifyAnnouncements = useSettings((s) => s.notifyAnnouncements);
  const departmentId = useSettings((s) => s.departmentId);
  const semesters = useSettings((s) => s.semesters);
  const coursesUpdatedAt = useSavedCourses((s) => s.updatedAt);
  const notifyDeadlines = useSettings((s) => s.notifyDeadlines);
  const eclassLinkedAt = useEclassLink((s) => s.link?.linkedAt ?? null);

  useEffect(() => {
    if (!notificationsSupported) return;
    // Shown while the app is open, too: a reminder is no less due.
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    void setUpChannels();
  }, []);

  // Set again whenever what they depend on changes, & each time the app opens.
  useEffect(() => {
    if (!notificationsSupported) return;
    void setBackgroundCheck(notifyClasses || notifyAnnouncements || notifyDeadlines);
    void syncNotifications();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncNotifications();
    });
    return () => subscription.remove();
  }, [
    notifyClasses,
    notifyAnnouncements,
    notifyDeadlines,
    departmentId,
    semesters,
    coursesUpdatedAt,
    eclassLinkedAt,
  ]);

  useEffect(() => {
    if (!notificationsSupported) return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const data = response?.notification.request.content.data as NotificationData | undefined;
      if (data?.kind === 'announcement') {
        router.push({ pathname: '/announcement/[id]', params: { id: data.id } });
      } else if (data?.kind === 'eclass-announcement') {
        router.push({
          pathname: '/eclass-announcement',
          params: { id: data.id },
        } as unknown as Href);
      } else if (data?.kind === 'deadline') {
        router.push('/');
      } else if (data?.kind === 'class') {
        router.push({ pathname: '/course', params: { name: data.course } } as unknown as Href);
      }
    };
    // A tap that launched the app, then any while it runs.
    void Notifications.getLastNotificationResponseAsync().then(open);
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, [router]);

  return null;
}
