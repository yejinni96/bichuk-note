import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import { WebView } from 'react-native-webview';
import type {
  ShouldStartLoadRequest,
  WebViewErrorEvent,
  WebViewHttpErrorEvent,
  WebViewMessageEvent,
  WebViewNavigation,
} from 'react-native-webview/lib/WebViewTypes';

/**
 * 비축노트(BeReady) — WebView 래퍼 앱
 *
 * - 앱 본문은 GitHub Pages에 배포된 최신 웹앱(https://yejinni96.github.io/bichuk-note/)을 그대로 불러옵니다.
 *   웹페이지를 고쳐서 GitHub에 올리면 앱을 다시 빌드하지 않아도 다음 실행부터 바로 반영됩니다.
 * - 쿠팡 파트너스 단축 링크(link.coupang.com 등)는 WebView 안에서 열지 않고
 *   시스템 브라우저(또는 쿠팡 앱)로 넘겨서 제휴 추적 파라미터가 유지되고 앱 뒤로가기가 꼬이지 않게 합니다.
 * - 입력한 데이터는 웹앱의 localStorage(앱 내부 저장소)에만 저장됩니다. 서버 전송은 없습니다.
 */

const APP_URL = 'https://yejinni96.github.io/bichuk-note/';
const APP_HOST = 'yejinni96.github.io';
const APP_PATH_PREFIX = '/bichuk-note';
const LOAD_TIMEOUT_MS = 20000;

// bichuk-note-web/index.html 과 같은 색상 팔레트
const THEME = {
  light: {
    desk: '#E8E3D9',
    paper: '#FCFBF7',
    ink: '#1E242B',
    inkQuiet: '#6A665E',
    accent: '#234E70',
    border: 'rgba(120, 110, 95, 0.18)',
    fill: 'rgba(120, 110, 95, 0.09)',
    onAccent: '#FCFBF7',
  },
  dark: {
    desk: '#11100E',
    paper: '#1C1B18',
    ink: '#EFECE6',
    inkQuiet: '#A59F94',
    accent: '#7AB0DE',
    border: 'rgba(255, 248, 235, 0.12)',
    fill: 'rgba(255, 248, 235, 0.08)',
    onAccent: '#11100E',
  },
} as const;

type LoadStatus = 'loading' | 'ready' | 'error';

/** WebView ref로 호출하는 명령 (react-native-webview useImperativeHandle) */
type WebViewHandle = React.ComponentRef<typeof WebView>;

/** 앱 자체 페이지(비축노트 GitHub Pages)인지 확인 */
function isAppUrl(url: string): boolean {
  const u = url.trim().toLowerCase();
  const base = `https://${APP_HOST}${APP_PATH_PREFIX}`;
  return (
    u === base ||
    u.startsWith(`${base}/`) ||
    u.startsWith(`${base}?`) ||
    u.startsWith(`${base}#`)
  );
}

/** WebView 안에서 계속 불러와도 되는 URL인지 (앱 페이지 + 내부 스킴) */
function isAllowedInWebView(url: string): boolean {
  const u = url.trim().toLowerCase();
  if (u === '' || u === 'about:blank') return true;
  if (u.startsWith('data:') || u.startsWith('blob:') || u.startsWith('javascript:')) return true;
  return isAppUrl(u);
}

/** 시스템 브라우저로 넘길 수 있는 외부 URL/스킴인지 */
function isExternalUrl(url: string): boolean {
  return /^(https?:|mailto:|tel:|sms:|market:|intent:|kakaolink:)/i.test(url.trim());
}

/** 외부 링크를 시스템 브라우저(또는 해당 앱)로 열기 */
async function openExternal(url: string): Promise<void> {
  if (!isExternalUrl(url)) return;
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('링크를 열 수 없어요', `기본 브라우저를 열지 못했어요.\n\n${url}`);
  }
}

/**
 * 페이지 안의 <a target="_blank"> (쿠팡 파트너스 링크) 클릭을 잡아서 네이티브로 알려줍니다.
 * - iOS/Android WebView 모두에서 target="_blank" 링크가 새 창으로 새는 것을 막아 줍니다.
 * - onShouldStartLoadWithRequest 가로채기와 이중 안전장치입니다.
 */
const INJECTED_JS = `
(function () {
  if (window.__bichukBridgeReady) return;
  window.__bichukBridgeReady = true;

  function send(url) {
    try {
      if (window.ReactNativeWebView && url) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'openExternal', url: String(url) }));
      }
    } catch (e) {}
  }

  function isInternal(href) {
    try {
      var u = new URL(href, window.location.href);
      return u.hostname === '${APP_HOST}' && u.pathname.indexOf('${APP_PATH_PREFIX}') === 0;
    } catch (e) {
      return false;
    }
  }

  document.addEventListener('click', function (e) {
    var el = e.target;
    while (el && el.nodeName !== 'A') el = el.parentNode;
    if (!el || !el.getAttribute) return;
    var href = el.getAttribute('href') || '';
    if (!href) return;
    if (href.charAt(0) === '#' || href.indexOf('javascript:') === 0) return;
    if (!/^https?:\\/\\//i.test(href)) return;
    if (isInternal(href)) return;
    e.preventDefault();
    e.stopPropagation();
    send(href);
  }, true);

  var originalOpen = window.open;
  window.open = function (url) {
    if (url) send(url);
    return null;
  };
})();
true;
`;

export default function App() {
  const isDark = useColorScheme() === 'dark';
  const theme = isDark ? THEME.dark : THEME.light;

  const webViewRef = useRef<WebViewHandle | null>(null);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [canGoBack, setCanGoBack] = useState(false);
  const statusRef = useRef<LoadStatus>('loading');
  statusRef.current = status;

  // 첫 로딩이 너무 오래 걸리면(네트워크가 멈춘 경우 등) 재시도 안내를 띄웁니다.
  useEffect(() => {
    if (status !== 'loading') return;
    const timer = setTimeout(() => {
      if (statusRef.current === 'loading') setStatus('error');
    }, LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [status]);

  // Android 하드웨어 뒤로가기: WebView 히스토리가 있으면 뒤로, 없으면 기본 동작(앱 종료)
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack && webViewRef.current) {
        webViewRef.current.goBack();
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [canGoBack]);

  const handleMessage = useCallback((event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data && data.type === 'openExternal' && typeof data.url === 'string') {
        void openExternal(data.url);
      }
    } catch {
      // 웹페이지의 다른 postMessage는 무시
    }
  }, []);

  const handleShouldStartLoadWithRequest = useCallback((request: ShouldStartLoadRequest) => {
    const url = request.url;
    if (isAllowedInWebView(url)) return true;

    // 쿠팡 파트너스 링크 등 외부 도메인은 시스템 브라우저/쿠팡 앱에서 열기
    if (isExternalUrl(url)) {
      void openExternal(url);
    }
    return false;
  }, []);

  const handleLoadStart = useCallback(() => {
    // 첫 로딩 또는 '다시 시도' 후에만 로딩 표시 (이미 뜬 페이지 내 이동에서는 깜빡이지 않게)
    if (statusRef.current !== 'ready') setStatus('loading');
  }, []);

  const handleLoad = useCallback(() => {
    setStatus('ready');
  }, []);

  const handleError = useCallback((event: WebViewErrorEvent) => {
    // 기본 'Error loading page' 화면 대신 우리가 만든 재시도 화면을 보여주기 위해 기본 동작 중단
    event.preventDefault();
    const { code, description, url } = event.nativeEvent;
    // 외부 링크를 시스템 브라우저로 넘기며 취소된 요청 등은 오류로 보지 않음
    if (code === -999) return;
    if (url && !isAllowedInWebView(url)) return;
    if (description && /cancell?ed/i.test(description)) return;
    setStatus('error');
  }, []);

  const handleHttpError = useCallback((event: WebViewHttpErrorEvent) => {
    // 첫 로딩에서 본문 자체가 4xx/5xx 일 때만 오류 화면 (이미 뜬 뒤의 하위 리소스 오류는 무시)
    if (statusRef.current === 'ready') return;
    if (event.nativeEvent.statusCode >= 400) setStatus('error');
  }, []);

  const handleNavigationStateChange = useCallback((navState: WebViewNavigation) => {
    setCanGoBack(navState.canGoBack);
  }, []);

  const handleRetry = useCallback(() => {
    setStatus('loading');
    webViewRef.current?.reload();
  }, []);

  const webViewStyle = useMemo(
    () => [styles.webView, { backgroundColor: theme.desk }],
    [theme.desk],
  );

  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={[styles.root, { backgroundColor: theme.desk }]}
        edges={['top', 'bottom', 'left', 'right']}
      >
        {/* 상단 상태바 영역은 SafeAreaView 배경(#E8E3D9 / 다크 #11100E)이 채우고, 아이콘 밝기만 모드에 맞춥니다 */}
        <StatusBar style={isDark ? 'light' : 'dark'} />

        <View style={[styles.container, { backgroundColor: theme.desk }]}>
          <WebView
            ref={webViewRef}
            source={{ uri: APP_URL }}
            style={webViewStyle}
            containerStyle={styles.webViewContainer}
            originWhitelist={['https://*', 'http://*']}
            javaScriptEnabled
            domStorageEnabled
            allowsLinkPreview={false}
            allowsBackForwardNavigationGestures
            setSupportMultipleWindows={false}
            pullToRefreshEnabled
            contentInsetAdjustmentBehavior="never"
            automaticallyAdjustContentInsets={false}
            injectedJavaScript={INJECTED_JS}
            onMessage={handleMessage}
            onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
            onLoadStart={handleLoadStart}
            onLoad={handleLoad}
            onError={handleError}
            onHttpError={handleHttpError}
            onNavigationStateChange={handleNavigationStateChange}
            onContentProcessDidTerminate={() => webViewRef.current?.reload()}
          />

          {status === 'loading' && (
            <View style={[styles.overlay, { backgroundColor: theme.desk }]} pointerEvents="auto">
              <ActivityIndicator size="large" color={theme.accent} />
              <Text style={[styles.loadingText, { color: theme.inkQuiet }]}>
                비축노트 불러오는 중…
              </Text>
            </View>
          )}

          {status === 'error' && (
            <View style={[styles.overlay, { backgroundColor: theme.desk }]} pointerEvents="auto">
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.paper, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.cardKicker, { color: theme.accent }]}>BeReady · 비축노트</Text>
                <Text style={[styles.cardTitle, { color: theme.ink }]}>
                  비축노트를 불러오지 못했어요
                </Text>
                <Text style={[styles.cardBody, { color: theme.inkQuiet }]}>
                  인터넷 연결을 확인한 뒤 다시 시도해 주세요.{'\n'}
                  기기에 적어 둔 비상식량 기록은 그대로 남아 있어요.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="다시 시도"
                  onPress={handleRetry}
                  style={({ pressed }) => [
                    styles.retryButton,
                    { backgroundColor: theme.accent, opacity: pressed ? 0.8 : 1 },
                  ]}
                >
                  <Text style={[styles.retryLabel, { color: theme.onAccent }]}>다시 시도</Text>
                </Pressable>
                <Text style={[styles.cardHint, { color: theme.inkQuiet }]}>
                  Wi-Fi 또는 모바일 데이터가 켜져 있는지 확인해 주세요.
                </Text>
              </View>
            </View>
          )}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  webViewContainer: {
    flex: 1,
    overflow: 'hidden',
  },
  webView: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 14,
    fontSize: 15,
    fontWeight: '600',
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 22,
    paddingVertical: 24,
    alignItems: 'center',
  },
  cardKicker: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 10,
  },
  cardBody: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 20,
  },
  retryButton: {
    minWidth: 160,
    paddingVertical: 13,
    paddingHorizontal: 26,
    borderRadius: 14,
    alignItems: 'center',
  },
  retryLabel: {
    fontSize: 16,
    fontWeight: '800',
  },
  cardHint: {
    marginTop: 14,
    fontSize: 13,
    textAlign: 'center',
  },
});
