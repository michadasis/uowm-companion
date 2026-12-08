import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { ThemePreference } from '@/design';
import type { CourseFilter } from '@/features/universis/types';
import i18n from '@/i18n';

export type Language = 'el' | 'en';

interface Settings {
  /** Null until the student has picked a department, which is onboarding. */
  departmentId: string | null;
  /** The semester the student is in, e.g. "Α΄"; null means show every one. */
  semester: string | null;
  /** Which of the student's Universis courses the schedule narrows to. */
  courseFilter: CourseFilter;
  language: Language;
  theme: ThemePreference;
  /** A reminder before each of the student's classes. */
  notifyClasses: boolean;
  /** A notification for each new announcement of the department. */
  notifyAnnouncements: boolean;
  /** A reminder before each eClass deadline, once eClass is connected. */
  notifyDeadlines: boolean;
}

interface SettingsActions {
  setDepartment: (departmentId: string) => void;
  setSemester: (semester: string | null) => void;
  setCourseFilter: (courseFilter: CourseFilter) => void;
  setLanguage: (language: Language) => void;
  setTheme: (theme: ThemePreference) => void;
  setNotifyClasses: (on: boolean) => void;
  setNotifyAnnouncements: (on: boolean) => void;
  setNotifyDeadlines: (on: boolean) => void;
}

export const defaultSettings: Settings = {
  departmentId: null,
  semester: null,
  courseFilter: 'all',
  language: 'el',
  theme: 'system',
  notifyClasses: false,
  notifyAnnouncements: false,
  notifyDeadlines: false,
};

/**
 * The few choices the app remembers on the device. Everything fetched from
 * the backend lives in the query cache instead; this store only holds what
 * the student decided.
 */
export const useSettings = create<Settings & SettingsActions>()(
  persist(
    (set) => ({
      ...defaultSettings,
      // A new department has its own semesters, so the old pick no longer fits.
      setDepartment: (departmentId) => set({ departmentId, semester: null }),
      setSemester: (semester) => set({ semester }),
      setCourseFilter: (courseFilter) => set({ courseFilter }),
      setLanguage: (language) => {
        // The translations ship with the app, so this takes effect at once
        // and every screen re-renders in the new language.
        void i18n.changeLanguage(language);
        set({ language });
      },
      setTheme: (theme) => set({ theme }),
      setNotifyClasses: (notifyClasses) => set({ notifyClasses }),
      setNotifyAnnouncements: (notifyAnnouncements) => set({ notifyAnnouncements }),
      setNotifyDeadlines: (notifyDeadlines) => set({ notifyDeadlines }),
    }),
    {
      name: 'settings',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({
        departmentId,
        semester,
        courseFilter,
        language,
        theme,
        notifyClasses,
        notifyAnnouncements,
        notifyDeadlines,
      }): Settings => ({
        departmentId,
        semester,
        courseFilter,
        language,
        theme,
        notifyClasses,
        notifyAnnouncements,
        notifyDeadlines,
      }),
      // Applied before hydration is reported as finished, so the first frame
      // is already in the saved language.
      onRehydrateStorage: () => (saved) => {
        if (saved) void i18n.changeLanguage(saved.language);
      },
    },
  ),
);

/**
 * False until the saved settings have been read from storage. Rendering
 * before that would flash onboarding at a student who has already chosen.
 */
export function useSettingsHydrated(): boolean {
  return useSyncExternalStore(
    (onChange) => useSettings.persist.onFinishHydration(onChange),
    () => useSettings.persist.hasHydrated(),
    () => false,
  );
}
