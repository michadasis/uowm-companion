import { Commissioner_400Regular } from '@expo-google-fonts/commissioner/400Regular';
import { Commissioner_500Medium } from '@expo-google-fonts/commissioner/500Medium';
import { Commissioner_600SemiBold } from '@expo-google-fonts/commissioner/600SemiBold';
import { Commissioner_700Bold } from '@expo-google-fonts/commissioner/700Bold';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useFonts } from 'expo-font';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider as NavigationThemeProvider,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ThemeProvider, useTheme } from '@/design';
import { hydrateEclassLink } from '@/features/eclass/link';
import { NotificationsBridge } from '@/features/notifications/NotificationsBridge';
import { useSettings, useSettingsHydrated } from '@/features/settings/store';
import { AnimatedSplash } from '@/features/splash/AnimatedSplash';
import { hydrateUniversisAuth } from '@/features/universis/auth';
import { connectQueryClientToDevice, persistOptions, queryClient } from '@/lib/query';

// A screen that throws while drawing shows its error here instead of closing
// the app.
export { AppErrorBoundary as ErrorBoundary } from '@/features/errors/AppErrorBoundary';

// Held until the fonts and the saved settings are in, so the first frame is
// already in the right typeface, theme and language, on the right screen.
// AnimatedSplash then takes over from it on the same frame & plays the mark.
void SplashScreen.preventAutoHideAsync();

/** Gives the navigator's own surfaces the app's colours. */
function NavigationTheme({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const base = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <NavigationThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          primary: theme.colors.primary,
          background: theme.colors.background,
          card: theme.colors.surface,
          text: theme.colors.text,
          border: theme.colors.border,
        },
      }}
    >
      {children}
    </NavigationThemeProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Commissioner_400Regular,
    Commissioner_500Medium,
    Commissioner_600SemiBold,
    Commissioner_700Bold,
  });
  const hydrated = useSettingsHydrated();
  const themePreference = useSettings((settings) => settings.theme);
  const onboarded = useSettings((settings) => settings.departmentId !== null);

  useEffect(() => connectQueryClientToDevice(), []);
  useEffect(() => void hydrateUniversisAuth(), []);
  useEffect(() => void hydrateEclassLink(), []);
  const [splashShown, setSplashShown] = useState(true);

  // A font that fails to load is not worth a blank screen: the system font
  // takes over.
  const ready = hydrated && (fontsLoaded || fontError !== null);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={styles.root}>
      <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
        <ThemeProvider preference={themePreference}>
          <NavigationTheme>
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Protected guard={!onboarded} redirectTo="/">
                <Stack.Screen name="(onboarding)" />
              </Stack.Protected>
              <Stack.Protected guard={onboarded} redirectTo="/welcome">
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="announcement/[id]" />
                <Stack.Screen name="settings/department" />
                <Stack.Screen name="grades" />
                <Stack.Screen name="calendar" />
                <Stack.Screen name="course" />
                <Stack.Screen name="eclass-login" options={{ presentation: 'modal' }} />
                <Stack.Screen name="eclass-announcement" />
                <Stack.Screen name="design-system" />
              </Stack.Protected>
              {/* Open to both: a first launch signs in to find the department. */}
              <Stack.Screen name="universis-login" options={{ presentation: 'modal' }} />
            </Stack>
            {onboarded ? <NotificationsBridge /> : null}
          </NavigationTheme>
        </ThemeProvider>
      </PersistQueryClientProvider>
      {splashShown && <AnimatedSplash onDone={() => setSplashShown(false)} />}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
