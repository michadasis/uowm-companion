import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';

import i18n from '@/i18n';

import { defaultSettings, useSettings, useSettingsHydrated } from '../store';

async function saved(): Promise<unknown> {
  const raw = await AsyncStorage.getItem('settings');
  return raw === null ? null : JSON.parse(raw);
}

beforeEach(async () => {
  await AsyncStorage.clear();
  useSettings.setState(defaultSettings);
  await i18n.changeLanguage(defaultSettings.language);
});

describe('settings', () => {
  it('starts in Greek, following the device theme, with no department', () => {
    expect(useSettings.getState()).toMatchObject({
      departmentId: null,
      language: 'el',
      theme: 'system',
    });
  });

  it('saves each choice to the device', async () => {
    useSettings.getState().setDepartment('cs');
    useSettings.getState().setLanguage('en');
    useSettings.getState().setTheme('dark');
    useSettings.getState().setNotifyClasses(true);

    expect(await saved()).toEqual({
      state: {
        departmentId: 'cs',
        semesters: [],
        courseFilter: 'all',
        language: 'en',
        theme: 'dark',
        notifyClasses: true,
        notifyAnnouncements: false,
        notifyDeadlines: false,
        showBreakfast: false,
      },
      version: 2,
    });
  });

  it('remembers the semesters but forgets them when the department changes', () => {
    useSettings.getState().setDepartment('cs');
    useSettings.getState().setSemesters(['Γ΄', 'Α΄']);
    expect(useSettings.getState().semesters).toEqual(['Γ΄', 'Α΄']);

    useSettings.getState().setDepartment('mech');
    expect(useSettings.getState().semesters).toEqual([]);
  });

  it('carries a semester saved by an earlier version over as a list of one', async () => {
    await AsyncStorage.setItem(
      'settings',
      JSON.stringify({ state: { departmentId: 'cs', semester: 'Γ΄' }, version: 1 }),
    );
    await useSettings.persist.rehydrate();
    expect(useSettings.getState().semesters).toEqual(['Γ΄']);
    expect('semester' in useSettings.getState()).toBe(false);
  });

  it('restores saved choices on the next launch', async () => {
    await AsyncStorage.setItem(
      'settings',
      JSON.stringify({
        state: { departmentId: 'mech', language: 'en', theme: 'light' },
        version: 1,
      }),
    );

    await useSettings.persist.rehydrate();

    expect(useSettings.getState()).toMatchObject({
      departmentId: 'mech',
      language: 'en',
      theme: 'light',
    });
  });

  it('switches the translations as soon as the language changes', () => {
    useSettings.getState().setLanguage('en');

    expect(i18n.language).toBe('en');
    expect(i18n.t('tabs.home')).toBe('Home');
  });

  it('starts in the saved language', async () => {
    await AsyncStorage.setItem(
      'settings',
      JSON.stringify({ state: { ...defaultSettings, language: 'en' }, version: 1 }),
    );

    await useSettings.persist.rehydrate();

    expect(i18n.language).toBe('en');
  });

  it('reports when the saved choices have been read', async () => {
    const { result } = await renderHook(() => useSettingsHydrated());

    await act(async () => {
      await useSettings.persist.rehydrate();
    });

    expect(result.current).toBe(true);
  });
});
