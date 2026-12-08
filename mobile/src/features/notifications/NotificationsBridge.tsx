import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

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
  const semester = useSettings((s) => s.semester);
  const coursesUpdatedAt = useSavedCourses((s) => s.updatedAt);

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
    void setBackgroundCheck(notifyClasses || notifyAnnouncements);
    void syncNotifications();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncNotifications();
    });
    return () => subscription.remove();
  }, [notifyClasses, notifyAnnouncements, departmentId, semester, coursesUpdatedAt]);

  useEffect(() => {
    if (!notificationsSupported) return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const data = response?.notification.request.content.data as NotificationData | undefined;
      if (data?.kind === 'announcement') {
        router.push({ pathname: '/announcement/[id]', params: { id: data.id } });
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
