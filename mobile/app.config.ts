import type { ExpoConfig } from 'expo/config';

type Variant = 'development' | 'preview' | 'production';

// Each variant gets its own application id, so a development build, a
// preview build and the released app can sit side by side on one phone.
const variant = (process.env.APP_VARIANT ?? 'production') as Variant;

const names: Record<Variant, string> = {
  development: 'UoWM (dev)',
  preview: 'UoWM (preview)',
  production: 'UoWM Companion',
};

const idSuffix: Record<Variant, string> = {
  development: '.dev',
  preview: '.preview',
  production: '',
};

const applicationId = `io.github.michadasis.uowmcompanion${idSuffix[variant]}`;

const config: ExpoConfig = {
  name: names[variant],
  slug: 'uowm-companion',
  version: '1.6.5',
  scheme: 'uowmcompanion',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  icon: './assets/icon.png',
  android: {
    package: applicationId,
    // Raised with every release, so a phone takes the new APK as an update.
    versionCode: 14,
    adaptiveIcon: {
      backgroundColor: '#1F1B16',
      foregroundImage: './assets/adaptive-icon-foreground.png',
      monochromeImage: './assets/adaptive-icon-monochrome.png',
    },
  },
  ios: {
    bundleIdentifier: applicationId,
    supportsTablet: false,
  },
  web: {
    bundler: 'metro',
    output: 'single',
    favicon: './assets/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-font',
    'expo-secure-store',
    // Class reminders & new announcements, both set on the phone.
    ['expo-notifications', { icon: './assets/adaptive-icon-monochrome.png', color: '#B45309' }],
    'expo-background-task',
    [
      'expo-build-properties',
      {
        android: {
          // WorkManager, behind the background check, keeps its jobs in a Room
          // database it opens by reflection; R8 would strip the constructor
          // that finds it, & the release build would crash on launch.
          extraProguardRules: [
            '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
            '-keep class androidx.work.impl.WorkDatabase_Impl { *; }',
          ].join('\n'),
        },
      },
    ],
    [
      'expo-splash-screen',
      {
        backgroundColor: '#FAF7F2',
        image: './assets/splash-icon.png',
        imageWidth: 120,
        dark: {
          backgroundColor: '#13110E',
          image: './assets/splash-icon.png',
        },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;
