import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';

import { createStyles, NavBar, Screen, Text, useTheme } from '@/design';
import { INJECTED_HARVEST, parseHarvestMessage } from '@/features/eclass/harvest';
import { eclassOrigin, parseLink, useEclassLink } from '@/features/eclass/link';
import { haptics } from '@/lib/haptics';

/**
 * The eClass sign-in: eClass itself in a WebView, through the University's
 * SSO, so the app never sees the password. Once signed in, the page gathers
 * the student's courses & feed links, & the app keeps only those.
 */
export default function EclassLoginScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useTheme();
  const styles = useStyles();
  const queryClient = useQueryClient();
  const save = useEclassLink((s) => s.save);
  const [loading, setLoading] = useState(true);
  const [reading, setReading] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const settled = useRef(false);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/more'));

  const onMessage = (event: WebViewMessageEvent) => {
    const message = parseHarvestMessage(event.nativeEvent.data);
    if (!message || settled.current) return;
    if (message.type === 'eclass-progress') {
      setReading(
        message.step === 'courses'
          ? t('eclass.login.readingCourses')
          : t('eclass.login.readingFeeds', { count: message.total ?? 0 }),
      );
      return;
    }
    const link = parseLink({ ...(message.link as object), linkedAt: Date.now() });
    if (!link || link.courses.length === 0) {
      setReading(null);
      setFailed(true);
      return;
    }
    settled.current = true;
    void (async () => {
      await save(link);
      await queryClient.invalidateQueries({ queryKey: ['eclass'] });
      haptics.success();
      goBack();
    })();
  };

  return (
    <Screen edges={['top', 'bottom']} testID="eclass-login">
      <NavBar title={t('eclass.login.title')} onBack={goBack} backLabel={t('common.back')} />
      {failed ? (
        <Text
          variant="callout"
          color="textMuted"
          style={styles.failed}
          testID="eclass-login-failed"
        >
          {t('eclass.login.failed')}
        </Text>
      ) : null}
      <View style={styles.webWrap}>
        <WebView
          source={{ uri: `${eclassOrigin}/modules/auth/cas.php?next=%2Fmain%2Fportfolio.php` }}
          injectedJavaScript={INJECTED_HARVEST}
          onMessage={onMessage}
          onLoadEnd={() => setLoading(false)}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          // The student signs in on the University's own pages; we never see it.
          incognito={false}
        />
        {loading || reading ? (
          <View style={[styles.overlay, { backgroundColor: theme.colors.background }]}>
            <ActivityIndicator color={theme.colors.primary} />
            <Text variant="caption" color="textMuted">
              {reading ?? t('eclass.login.loading')}
            </Text>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const useStyles = createStyles((theme) => ({
  webWrap: {
    flex: 1,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing[3],
  },
  failed: {
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[3],
  },
}));
