import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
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
import * as Notifications from 'expo-notifications';
import { WebView } from 'react-native-webview';
import type {
  ShouldStartLoadRequest,
  WebViewErrorEvent,
  WebViewHttpErrorEvent,
  WebViewMessageEvent,
  WebViewNavigation,
} from 'react-native-webview/lib/WebViewTypes';
import {
  buildExpiryReminderPlan,
  formatLocalDateTime,
  NOTIFICATION_ID_PREFIX,
  type ExpiryItem,
} from './expiryNotifications';

/**
 * 비축노트(BeReady) — WebView 래퍼 앱
 *
 * - 앱 본문은 GitHub Pages에 배포된 최신 웹앱(https://yejinni96.github.io/bichuk-note/)을 그대로 불러옵니다.
 *   웹페이지를 고쳐서 GitHub에 올리면 앱을 다시 빌드하지 않아도 다음 실행부터 바로 반영됩니다.
 * - 쿠팡 파트너스 단축 링크(link.coupang.com 등)는 WebView 안에서 열지 않고
 *   시스템 브라우저(또는 쿠팡 앱)로 넘겨서 제휴 추적 파라미터가 유지되고 앱 뒤로가기가 꼬이지 않게 합니다.
 * - 유통기한 로컬 알림(expo-notifications): 웹앱의 localStorage에서 유통기한(exp: YYYY-MM)이 적힌
 *   품목 목록을 postMessage(SYNC_EXPIRATIONS)로 받아, 만료월 1일 오전 9:00 기준 D-30·D-7 오전 9:00에
 *   울리는 기기 로컬 알림을 자동 예약합니다. 서버 푸시·인터넷 연결 없이 기기 안에서만 동작합니다.
 * - 입력한 데이터는 웹앱의 localStorage(앱 내부 저장소)에만 저장됩니다. 서버 전송은 없습니다.
 */

const APP_URL = 'https://yejinni96.github.io/bichuk-note/';
const APP_HOST = 'yejinni96.github.io';
const APP_PATH_PREFIX = '/bichuk-note';
const LOAD_TIMEOUT_MS = 20000;

// 유통기한 알림 설정
const NOTIFICATION_CHANNEL_ID = 'bichuk-expiry';
const TEST_NOTIFICATION_DELAY_SECONDS = 2;
const IOS_PERMISSION_REQUEST = {
  allowAlert: true,
  allowBadge: false,
  allowSound: true,
} as const;

// bichuk-note-web/index.html 과 같은 색상 팔레트 (v6: 매트 블랙 + 웜 브라운/아이보리)
const THEME = {
  light: {
    desk: '#E8E3D9',
    paper: '#FCFBF7',
    ink: '#1C1E22',
    inkQuiet: '#6A665E',
    accent: '#8A6240',
    solid: '#1C1E22',
    onSolid: '#FAF8F4',
    border: 'rgba(120, 110, 95, 0.18)',
    fill: 'rgba(120, 110, 95, 0.09)',
  },
  dark: {
    desk: '#11100E',
    paper: '#1C1B18',
    ink: '#F2EFE9',
    inkQuiet: '#A59F94',
    accent: '#C49A74',
    solid: '#C49A74',
    onSolid: '#1C1E22',
    border: 'rgba(255, 248, 235, 0.12)',
    fill: 'rgba(255, 248, 235, 0.08)',
  },
} as const;

type LoadStatus = 'loading' | 'ready' | 'error';

/** 웹앱에 알려 주는 알림 상태 (설정 시트 · 상태 배너) */
type NotifySyncResult = {
  granted: boolean;
  canAskAgain: boolean;
  /** 현재 예약된 유통기한 알림 개수 */
  scheduled: number;
  /** 가장 가까운 다음 알림 시각 ("YYYY-MM-DD HH:mm", 없으면 null) */
  next: string | null;
};

type WebNotifyStatus = NotifySyncResult & { message: string | null };

type NotifyBannerState = NotifySyncResult & { message: string | null };

const INITIAL_NOTIFY_RESULT: NotifySyncResult = {
  granted: false,
  canAskAgain: true,
  scheduled: 0,
  next: null,
};

/** WebView ref로 호출하는 명령 (react-native-webview useImperativeHandle) */
type WebViewHandle = React.ComponentRef<typeof WebView>;

/**
 * 포그라운드(앱을 보고 있을 때)에도 알림 배너·소리가 보이도록 하는 알림 핸들러.
 * (백그라운드에서는 시스템이 그대로 알림을 표시합니다.)
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Android 8+ 알림 채널을 만듭니다 (Android 13+ 알림 권한 요청 전에도 먼저 필요) */
async function configureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNEL_ID, {
    name: '유통기한 알림',
    description: '유통기한 30일 전과 7일 전 오전 9시에 알려드려요.',
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: '#1C1E22',
    sound: 'default',
    vibrationPattern: [0, 250, 200, 250],
  });
}

/** 알림 권한 확인 → 아직 물어볼 수 있으면 권한 요청 */
async function requestNotificationPermissionAsync(): Promise<{
  granted: boolean;
  canAskAgain: boolean;
}> {
  await configureAndroidChannel();
  let permissions = await Notifications.getPermissionsAsync();
  if (!permissions.granted && permissions.canAskAgain) {
    permissions = await Notifications.requestPermissionsAsync({
      ios: { ...IOS_PERMISSION_REQUEST },
    });
  }
  return { granted: !!permissions.granted, canAskAgain: !!permissions.canAskAgain };
}

/** 이전에 앱이 예약한 유통기한 알림(bichuk-exp-*)만 모두 취소 */
async function clearExpiryNotificationsAsync(): Promise<void> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  const expiryNotifications = all.filter((request) =>
    request.identifier.startsWith(NOTIFICATION_ID_PREFIX),
  );
  await Promise.all(
    expiryNotifications.map((request) =>
      Notifications.cancelScheduledNotificationAsync(request.identifier).catch(() => undefined),
    ),
  );
}

/**
 * 웹앱에서 받은 유통기한 목록으로 로컬 알림을 다시 예약합니다.
 * - 각 품목의 만료월 1일 오전 9:00 기준 D-30 · D-7 오전 9:00
 * - 이미 지난 날짜는 건너뛰고, 유통기한 없는 품목은 예약하지 않음
 * - 알림 권한이 없으면 예약하지 않고 상태만 돌려줌
 */
async function syncExpiryRemindersAsync(items: ExpiryItem[]): Promise<NotifySyncResult> {
  await configureAndroidChannel();
  const permissions = await Notifications.getPermissionsAsync();
  const granted = !!permissions.granted;
  const canAskAgain = !!permissions.canAskAgain;

  // 기존 예약을 정리한 뒤 최신 유통기한 목록으로 다시 예약 (중복·지운 품목 방지)
  await clearExpiryNotificationsAsync();
  if (!granted) {
    return { granted, canAskAgain, scheduled: 0, next: null };
  }

  const plans = buildExpiryReminderPlan(items, new Date());
  let scheduled = 0;
  let next: string | null = null;

  for (const plan of plans) {
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: plan.identifier,
        content: {
          title: plan.title,
          body: plan.body,
          sound: 'default',
          data: {
            kind: 'expiry-reminder',
            itemId: plan.item.id,
            exp: plan.item.exp,
            daysBefore: plan.daysBefore,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: plan.date,
          channelId: NOTIFICATION_CHANNEL_ID,
        },
      });
      scheduled += 1;
      if (!next) next = formatLocalDateTime(plan.date);
    } catch (error) {
      console.warn('[notifications] 유통기한 알림 예약 실패', plan.identifier, error);
    }
  }

  return { granted, canAskAgain, scheduled, next };
}

/** 2초 뒤 도착하는 테스트 로컬 알림 (심사자·사용자가 앱 전용 기능을 바로 확인) */
async function sendTestNotificationAsync(): Promise<boolean> {
  const permission = await requestNotificationPermissionAsync();
  if (!permission.granted) return false;
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: '비축노트 유통기한 알림',
        body: '테스트 알림이에요. 유통기한 30일 전과 7일 전 오전 9시에 이렇게 알려드려요.',
        sound: 'default',
        data: { kind: 'test' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: TEST_NOTIFICATION_DELAY_SECONDS,
        channelId: NOTIFICATION_CHANNEL_ID,
      },
    });
    return true;
  } catch (error) {
    console.warn('[notifications] 테스트 알림 전송 실패', error);
    return false;
  }
}

/** 웹앱이 보낸 items 배열을 안전하게 ExpiryItem[]로 변환 */
function parseExpiryItems(value: unknown): ExpiryItem[] {
  if (!Array.isArray(value)) return [];
  const items: ExpiryItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const record = raw as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id : '';
    const name = typeof record.name === 'string' ? record.name : '';
    const exp = typeof record.exp === 'string' ? record.exp : '';
    if (!id || !exp) continue;
    items.push({ id, name, exp });
  }
  return items;
}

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
  const [notifyBanner, setNotifyBanner] = useState<NotifyBannerState | null>(null);
  const statusRef = useRef<LoadStatus>('loading');
  statusRef.current = status;

  // 유통기한 알림 상태 (WebView에서 받은 품목 목록·마지막 동기화 결과)
  const expiryItemsRef = useRef<ExpiryItem[]>([]);
  const lastNotifyResultRef = useRef<NotifySyncResult>(INITIAL_NOTIFY_RESULT);
  const notifyQueueRef = useRef<Promise<void>>(Promise.resolve());
  const didInitialNotifySetupRef = useRef(false);

  /** 설정 시트(웹앱)로 현재 알림 상태를 돌려줍니다. */
  const pushNotifyStatus = useCallback((message: string | null) => {
    const payload: WebNotifyStatus = { ...lastNotifyResultRef.current, message };
    const js = `(function(){try{if(window.__bichukNotifyStatus){window.__bichukNotifyStatus(${JSON.stringify(
      payload,
    )});}}catch(e){}})();true;`;
    webViewRef.current?.injectJavaScript(js);
  }, []);

  /**
   * 알림 작업을 한 줄로 직렬화합니다.
   * (권한 요청·동기화·테스트 알림이 겹쳐서 예약이 꼬이지 않도록)
   */
  const enqueueNotifyTask = useCallback(
    (task: () => Promise<string | null | void>, options?: { showBanner?: boolean }) => {
      notifyQueueRef.current = notifyQueueRef.current
        .then(async () => {
          const message = await task();
          const text = typeof message === 'string' ? message : null;
          const latest = lastNotifyResultRef.current;
          setNotifyBanner((prev) => {
            if (prev) return { ...latest, message: text };
            return options?.showBanner ? { ...latest, message: text } : prev;
          });
          pushNotifyStatus(text);
        })
        .catch((error) => {
          console.warn('[notifications] 알림 작업 실패', error);
          const text = '알림 설정 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.';
          setNotifyBanner((prev) => (prev ? { ...prev, message: text } : prev));
          pushNotifyStatus(text);
        });
    },
    [pushNotifyStatus],
  );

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

  // 기기 설정에서 알림 권한을 바꾸고 돌아온 경우 → 다시 확인해 예약을 맞춥니다.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active' || !didInitialNotifySetupRef.current) return;
      enqueueNotifyTask(async () => {
        lastNotifyResultRef.current = await syncExpiryRemindersAsync(expiryItemsRef.current);
        return null;
      });
    });
    return () => subscription.remove();
  }, [enqueueNotifyTask]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const data = JSON.parse(event.nativeEvent.data);
        if (!data || typeof data !== 'object') return;

        if (data.type === 'openExternal' && typeof data.url === 'string') {
          void openExternal(data.url);
          return;
        }

        // 웹앱의 유통기한 목록(localStorage)이 바뀔 때마다 알림을 다시 예약
        if (data.type === 'SYNC_EXPIRATIONS') {
          expiryItemsRef.current = parseExpiryItems(data.items);
          enqueueNotifyTask(async () => {
            lastNotifyResultRef.current = await syncExpiryRemindersAsync(expiryItemsRef.current);
            return null;
          });
          return;
        }

        // 설정 시트 "알림 권한 요청" 버튼
        if (data.type === 'REQUEST_NOTIFICATION_PERMISSION') {
          enqueueNotifyTask(async () => {
            const permission = await requestNotificationPermissionAsync();
            lastNotifyResultRef.current = await syncExpiryRemindersAsync(expiryItemsRef.current);
            if (!permission.granted) {
              return permission.canAskAgain
                ? '알림 권한이 꺼져 있어요. [알림 권한 요청]을 다시 눌러 허용해 주세요.'
                : '알림 권한이 꺼져 있어요. 기기 설정에서 비축노트 알림을 허용해 주세요.';
            }
            return lastNotifyResultRef.current.scheduled > 0
              ? `알림이 켜졌어요. ${lastNotifyResultRef.current.scheduled}개 알림을 예약했어요.`
              : '알림이 켜졌어요. 유통기한을 적은 품목이 생기면 자동으로 예약돼요.';
          });
          return;
        }

        // 설정 시트 "테스트 알림 보내기" 버튼
        if (data.type === 'SEND_TEST_NOTIFICATION') {
          enqueueNotifyTask(async () => {
            const sent = await sendTestNotificationAsync();
            if (!sent) {
              return '알림 권한을 허용해야 테스트 알림을 보낼 수 있어요.';
            }
            return '테스트 알림을 보냈어요. 잠시 뒤 알림이 도착해요.';
          });
          return;
        }

        // 설정 시트를 열 때 현재 상태 새로고침
        if (data.type === 'GET_NOTIFICATION_STATUS') {
          enqueueNotifyTask(async () => {
            lastNotifyResultRef.current = await syncExpiryRemindersAsync(expiryItemsRef.current);
            return null;
          });
          return;
        }
      } catch {
        // 웹페이지의 다른 postMessage는 무시
      }
    },
    [enqueueNotifyTask],
  );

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

    // 앱 최초 실행 시 알림 권한 요청 + 첫 동기화
    if (didInitialNotifySetupRef.current) return;
    didInitialNotifySetupRef.current = true;
    enqueueNotifyTask(async () => {
      const permission = await requestNotificationPermissionAsync();
      lastNotifyResultRef.current = await syncExpiryRemindersAsync(expiryItemsRef.current);
      if (!permission.granted) {
        return permission.canAskAgain
          ? '알림을 허용하면 유통기한 30일 전과 7일 전에 알려드려요.'
          : '기기 설정에서 비축노트 알림을 허용해 주세요.';
      }
      return null;
    }, { showBanner: true });
  }, [enqueueNotifyTask]);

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

  // 상태 배너 동작: 꺼져 있으면 권한 요청, 켜져 있으면 테스트 알림 전송
  const handleBannerAction = useCallback(() => {
    const granted = lastNotifyResultRef.current.granted;
    if (!granted) {
      enqueueNotifyTask(async () => {
        const permission = await requestNotificationPermissionAsync();
        if (!permission.granted && !permission.canAskAgain) {
          try {
            await Linking.openSettings();
          } catch {
            // 설정 화면을 열지 못해도 배너 안내는 유지
          }
        }
        lastNotifyResultRef.current = await syncExpiryRemindersAsync(expiryItemsRef.current);
        if (!permission.granted) {
          return permission.canAskAgain
            ? '알림을 허용하면 유통기한 30일 전과 7일 전에 알려드려요.'
            : '기기 설정에서 비축노트 알림을 허용해 주세요.';
        }
        return lastNotifyResultRef.current.scheduled > 0
          ? `알림이 켜졌어요. ${lastNotifyResultRef.current.scheduled}개 알림을 예약했어요.`
          : '알림이 켜졌어요. 유통기한을 적은 품목이 생기면 자동으로 예약돼요.';
      });
      return;
    }
    enqueueNotifyTask(async () => {
      const sent = await sendTestNotificationAsync();
      return sent
        ? '테스트 알림을 보냈어요. 잠시 뒤 알림이 도착해요.'
        : '알림 권한을 허용해야 테스트 알림을 보낼 수 있어요.';
    });
  }, [enqueueNotifyTask]);

  const dismissNotifyBanner = useCallback(() => {
    setNotifyBanner(null);
  }, []);

  const notifyBannerSubtitle = useMemo(() => {
    if (!notifyBanner) return '';
    if (notifyBanner.message) return notifyBanner.message;
    if (!notifyBanner.granted) return '알림을 허용하면 유통기한 30일 전과 7일 전에 알려드려요.';
    if (notifyBanner.scheduled > 0) {
      return `예약 ${notifyBanner.scheduled}개 · 다음 ${notifyBanner.next ?? ''}`;
    }
    return '유통기한을 적은 품목이 생기면 D-30·D-7 오전 9시에 알려드려요.';
  }, [notifyBanner]);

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
          {notifyBanner && (
            <View
              style={[
                styles.notifyBanner,
                { backgroundColor: theme.paper, borderBottomColor: theme.border },
              ]}
            >
              <View style={styles.notifyBannerBody}>
                <Text style={[styles.notifyBannerTitle, { color: theme.ink }]} numberOfLines={1}>
                  {notifyBanner.granted ? '🔔 유통기한 알림 켜짐' : '🔔 유통기한 알림이 꺼져 있어요'}
                </Text>
                <Text
                  style={[styles.notifyBannerSub, { color: theme.inkQuiet }]}
                  numberOfLines={2}
                >
                  {notifyBannerSubtitle}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={notifyBanner.granted ? '테스트 알림 보내기' : '알림 켜기'}
                onPress={handleBannerAction}
                style={({ pressed }) => [
                  styles.notifyBannerAction,
                  { backgroundColor: theme.solid, opacity: pressed ? 0.8 : 1 },
                ]}
              >
                <Text style={[styles.notifyBannerActionText, { color: theme.onSolid }]}>
                  {notifyBanner.granted ? '테스트 알림' : '알림 켜기'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="알림 안내 닫기"
                onPress={dismissNotifyBanner}
                hitSlop={8}
                style={styles.notifyBannerCloseButton}
              >
                <Text style={[styles.notifyBannerClose, { color: theme.inkQuiet }]}>✕</Text>
              </Pressable>
            </View>
          )}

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
                    { backgroundColor: theme.solid, opacity: pressed ? 0.8 : 1 },
                  ]}
                >
                  <Text style={[styles.retryLabel, { color: theme.onSolid }]}>다시 시도</Text>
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
  notifyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  notifyBannerBody: {
    flex: 1,
    marginRight: 10,
  },
  notifyBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  notifyBannerSub: {
    marginTop: 2,
    fontSize: 11.5,
    lineHeight: 15,
  },
  notifyBannerAction: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifyBannerActionText: {
    fontSize: 12,
    fontWeight: '800',
  },
  notifyBannerCloseButton: {
    marginLeft: 6,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  notifyBannerClose: {
    fontSize: 15,
    fontWeight: '700',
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
