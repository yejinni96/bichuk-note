# 비축노트(BeReady) — Expo 앱 프로젝트

가족 비상식량·생존용품 관리 앱 **비축노트**의 네이티브(Expo) 프로젝트입니다.
GitHub Pages에 배포된 최신 웹앱(`https://yejinni96.github.io/bichuk-note/`)을 WebView로 감싸고,
쿠팡 파트너스 제휴 링크는 시스템 브라우저(또는 쿠팡 앱)로 넘겨서 엽니다.

- **Expo SDK 58** (Expo Go·EAS 클라우드 빌드 호환 / React Native 0.88.2 / React 19.3.0)
- Android 패키지명 · iOS 번들 ID: `com.beready.bichuknote`
- 앱 이름: `비축노트` / URL 스킴: `bichuknote`

---

## 1. 폴더 구성

```
bichuk-note-expo/
├── App.tsx            # 앱 본체 (WebView + 로딩/오류 재시도 화면 + 외부 링크 처리 + Android 뒤로가기 + 유통기한 로컬 알림)
├── expiryNotifications.ts # 유통기한 D-30·D-7 로컬 알림 예약 규칙 (순수 함수)
├── index.ts           # Expo 앱 진입점 (registerRootComponent)
├── app.json           # 앱 이름·아이콘·스플래시·패키지명·알림 플러그인 등 Expo 설정
├── eas.json           # EAS 빌드 프로필 (preview = 테스트용 APK / production = 스토어용 AAB)
├── package.json       # 의존성·스크립트 (Expo SDK 58 공식 호환 버전으로 고정)
├── package-lock.json  # 설치 버전 고정용 잠금 파일 (삭제하지 마세요)
├── tsconfig.json      # TypeScript 설정
├── privacy.html       # 개인정보처리방침 초안 (아직 GitHub Pages에 올리지 않은 로컬 파일)
├── .gitignore
└── assets/
    ├── icon.png          # 1024×1024 매트 블랙 앱 아이콘 (iOS·공통)
    ├── adaptive-icon.png # 1024×1024 Android 어댑티브 아이콘 앞면(로고) 레이어 — 안전 영역 약 64%
    ├── splash-icon.png   # 1024×1024 스플래시 로고 (expo-splash-screen 플러그인이 사용)
    ├── splash.png        # 1284×2778 전체 화면 스플래시 원본 (딥 차콜 #1C1E22 배경)
    └── notification-icon.png # 96×96 Android 알림 트레이 아이콘 (흰색 종 모양 실루엣, 투명 배경)
```

---

## 2. 윈도우 PC에서 바로 빌드하기 (PowerShell · 복붙 4단계)

**준비물**

1. **Node.js LTS** 설치 → <https://nodejs.org> 에서 LTS 버튼을 눌러 내려받고, 설치 창은 기본값 그대로 "Next"만 누르면 됩니다. (설치 후 PowerShell 창을 새로 열어야 `npm` 명령이 인식됩니다.)
2. 방금 만든 **Expo 무료 계정**
3. 테스트로 설치할 **안드로이드 폰** (아이폰은 아래 "iOS는 언제 되나요?" 참고)

PowerShell을 열고 아래 4줄을 순서대로 복사·붙여넣기 하세요.

```powershell
# 1) 압축을 푼 폴더로 이동 (package.json 이 보이는 폴더여야 합니다)
cd "$HOME\Downloads\bichuk-note-expo"

# 2) 패키지 설치 (처음 한 번만, 1~2분)
npm install

# 3) Expo 계정 로그인 (브라우저가 열리면 로그인 후 승인)
npx eas-cli login

# 4) 안드로이드 테스트용 APK 빌드 (Expo 클라우드에서 빌드, 약 10~15분)
npx eas-cli build --platform android --profile preview
```

압축을 풀었는데 안에 폴더가 한 겹 더 있다면(`...\bichuk-note-expo\bichuk-note-expo`) 그 안으로 들어가서 진행하면 됩니다. `dir package.json` 해서 파일이 보이면 맞는 위치입니다.

### 처음 빌드할 때 나오는 질문 3개 — 전부 **Enter(Yes)** 하면 됩니다

| 질문(영문) | 뜻 | 답 |
|---|---|---|
| `Would you like to automatically create an EAS project ...?` | EAS 클라우드에 이 앱 프로젝트를 자동 등록할까요? | **Enter (Yes)** |
| `Generate a new Android Keystore?` | 앱 서명 키를 새로 만들어 Expo가 보관할까요? | **Enter (Yes)** |
| `Do you want to run this build now?` (비슷한 질문이 나오면) | 지금 바로 빌드할까요? | **Enter (Yes)** |

> 빌드는 내 PC가 아니라 **Expo 클라우드 서버**에서 진행됩니다. PC 재부팅이나 인터넷이 잠깐 끊겨도 빌드는 계속되고, 터미널에는 빌드 진행 상황 페이지 주소가 나옵니다.

### 빌드가 끝나면 — 폰에 설치

1. 터미널(또는 빌드 페이지)에 나오는 **QR 코드 / 링크**를 안드로이드 폰에서 엽니다. (`eas build` 결과 화면의 "Install" 링크)
2. APK 파일이 내려받아지면 눌러서 설치합니다.
3. "출처를 알 수 없는 앱" 경고가 나오면 **설정 → 이 출처 허용**을 켜고 다시 설치하면 됩니다.
4. 홈 화면에 생긴 **비축노트**(네이비 양장 노트 아이콘)를 열면 웹앱이 그대로 뜹니다.

### PowerShell에서 오류가 날 때

- **`npx.ps1 cannot be loaded because running scripts is disabled...`**
  PowerShell 실행 정책 때문입니다. 아래를 한 번 실행한 뒤 다시 시도하세요.
  ```powershell
  Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
  ```
  (또는 `cmd` 창을 열어 같은 4줄을 실행해도 됩니다.)
- **`'npm'은(는) 인식할 수 없는 이름입니다`** → Node.js 설치 후 PowerShell 창을 완전히 닫고 새로 여세요.
- **`npm install` 중 네트워크 오류** → 회사·학교 네트워크라면 휴대폰 핫스팟으로 잠시 바꿔 보세요.

---

## 3. 빌드 프로필 설명 (`eas.json`)

| 프로필 | 용도 | 결과물 | 명령 |
|---|---|---|---|
| `preview` | 내 폰에 바로 설치해서 테스트 | Android: **APK** (`buildType: apk`), iOS: 시뮬레이터 아님(실기기) | `npx eas-cli build --platform android --profile preview` |
| `production` | 스토어 제출용 | Android: **AAB**(`app-bundle`), iOS: 실기기 배포용 | `npx eas-cli build --platform android --profile production` |

- `production`은 `autoIncrement: true` 라서 빌드할 때마다 버전 코드(Android `versionCode`, iOS `buildNumber`)가 자동으로 올라갑니다. (원격 버전 관리 방식이라 `app.json`의 숫자를 직접 고칠 필요가 없습니다.)
- 스토어 업로드 명령:
  ```powershell
  npx eas-cli submit --platform android --profile production
  npx eas-cli submit --platform ios --profile production
  ```

### iOS는 언제 되나요?

지금 `ios.bundleIdentifier`·아이콘·스플래시·`eas.json`의 iOS 프로필까지 모두 준비되어 있습니다.
다만 **아이폰에 설치/앱스토어 제출은 Apple Developer Program 가입(연 $99)이 필요**합니다.

- 가입 후: 아이폰을 연결해 기기 등록(UDID)을 마치고
  ```powershell
  npx eas-cli build --platform ios --profile preview
  ```
  → 등록된 아이폰에 설치할 수 있는 빌드가 만들어집니다.
- 앱스토어 제출: `npx eas-cli build --platform ios --profile production` → `npx eas-cli submit --platform ios --profile production`
- 무료 Expo 계정만으로는 **Android APK 빌드는 바로 가능**, iOS는 Apple Developer Program 가입 후 가능하다고 보면 됩니다.

---

## 4. 앱 동작 메모 (왜 이렇게 만들었나)

- **웹앱을 그대로 불러옵니다.** 앱은 시작할 때 `https://yejinni96.github.io/bichuk-note/` 를 엽니다.
  → 웹앱(깃허브)만 고쳐서 올리면 **앱을 다시 빌드하지 않아도** 다음에 앱을 열 때 새 화면이 반영됩니다.
  (네이티브 설정·아이콘·스플래시·라이브러리를 바꿀 때만 다시 빌드하면 됩니다.)
- **쿠팡 링크는 WebView 밖에서 열립니다.** `link.coupang.com` 등 외부 도메인 링크는 가로채서 `Linking.openURL`로 기본 브라우저/쿠팡 앱에 넘깁니다.
  → 쿠팡 파트너스 추적 파라미터가 그대로 유지되고, 쿠팡 페이지에서 앱 뒤로가기가 꼬이지 않습니다. (이중 안전장치로 페이지 안 `target="_blank"` 클릭도 JS로 잡습니다.)
- **데이터는 기기 안에만 저장됩니다.** 입력한 비상식량 기록은 웹앱의 `localStorage`(앱 내부 저장소)에만 들어갑니다. 서버·회원가입 없음.
  - **앱을 삭제하면 기록도 함께 지워집니다.**
  - 홈 화면에 설치해 두었던 **웹앱(PWA)에 적은 기록은 이 앱으로 자동 이전되지 않습니다** (브라우저와 앱의 저장소가 서로 분리). 필요하면 웹앱에 있는 기록을 보고 앱에 다시 입력해 주세요.
- **다크 모드 자동 지원.** 시스템이 다크 모드면 상태바 영역 `#11100E`(라이트 `#E8E3D9`)로 바뀌고, 웹앱도 `prefers-color-scheme`으로 다크 테마가 됩니다.
- **Android 하드웨어 뒤로가기.** WebView 안에 돌아갈 페이지가 있으면 뒤로 이동, 없으면 앱을 종료합니다.
- **오프라인/로딩 실패 시** "비축노트를 불러오지 못했어요" 재시도 화면이 뜹니다. (기기에 저장된 기록은 그대로 남아 있습니다.) 20초 안에 로딩이 끝나지 않아도 같은 화면이 뜹니다.
- **스플래시 설정:** Expo SDK 58에서는 `app.json` 루트의 예전 `splash` 항목이 스키마에서 제거되었습니다. 그래서 같은 값(이미지·`contain`·라이트 배경 `#1C1E22`, 다크 `#11100E`)을 공식 **`expo-splash-screen` 플러그인**으로 설정했습니다. `assets/splash.png`(1284×2778)는 전체 화면형 원본으로, 스토어 등록 이미지·홍보 자료에 쓸 수 있게 함께 넣어 두었습니다.

### 유통기한 로컬 알림 (`expo-notifications` · 서버 비용 0원)

- **동작 방식:** 앱을 처음 실행할 때 알림 권한을 묻고, 웹앱(`localStorage`)에 적어 둔 **모든 품목의 유통기한(`exp: YYYY-MM`)**을 `postMessage({ type: "SYNC_EXPIRATIONS", items: [{ id, name, exp }] })`로 받아 기기 안에서 로컬 알림을 자동 예약합니다. 품목을 저장·삭제하거나 가족 설정을 적용할 때마다 기존 `bichuk-exp-*` 예약만 지우고 최신 목록으로 다시 예약합니다. (규칙 코드: `expiryNotifications.ts`)
- **예약 규칙:** 각 품목의 **만료월 1일 오전 9:00**을 기준으로 **D-30(30일 전 오전 9:00)**과 **D-7(7일 전 오전 9:00)** 두 개를 기기 로컬 시간으로 예약합니다.
  - 예: 유통기한 `2027-03` → D-30 `2027-01-30 09:00`, D-7 `2027-02-22 09:00`
  - 이미 지난 날짜는 건너뛰고, 유통기한이 없는 품목은 예약하지 않습니다. 형식이 잘못된 값(`2027-13` 등)도 무시합니다.
  - iOS는 앱당 예약 가능한 로컬 알림이 64개로 제한되어 **날짜가 가까운 순 최대 64개**만 예약합니다.
- **알림 내용:** 제목 `유통기한 D-30 · {품목명}` / `유통기한 D-7 · {품목명}`, 본문에 `{연}년 {월}월 만료 예정` 안내. 앱을 보고 있을 때(포그라운드)에도 배너·소리로 표시되도록 `setNotificationHandler`를 설정했습니다.
- **Android 설정:** 알림 채널 `bichuk-expiry`("유통기한 알림", 중요도 HIGH), 알림 아이콘 `assets/notification-icon.png`(흰색 종 실루엣), 색상 `#1C1E22`, Android 13+ `POST_NOTIFICATIONS` 권한. `app.json`의 `expo-notifications` 플러그인과 `android.permissions`에 반영되어 있습니다.
- **iOS 설정:** 원격 푸시를 쓰지 않으므로 플러그인에 `enableRemoteNotifications: false`를 두었습니다. APNs 자격 증명·푸시 서버·인터넷 연결 없이 로컬 알림만 동작합니다.
- **앱에서 바로 확인하는 방법 (Apple 심사 4.2 Minimum Functionality 대응):**
  1. 앱 첫 실행에서 알림 권한을 **허용**하면 화면 맨 위에 **상태 배너**(`🔔 유통기한 알림 켜짐` + `테스트 알림` 버튼)가 나타납니다. `테스트 알림`을 누르면 **2초 뒤** "비축노트 유통기한 알림" 테스트 로컬 알림이 도착합니다.
  2. 배너를 닫았더라도 `설정` 시트 맨 아래 **유통기한 알림** 카드에서 현재 상태(`알림 켜짐 · 예약 N개 · 다음 YYYY-MM-DD HH:mm`)를 보고 **알림 권한 요청**(다시 확인) · **테스트 알림 보내기**를 누를 수 있습니다. 이 카드와 상태 배너는 **네이티브 앱 안에서만** 보이고, 일반 브라우저(Safari/Chrome) 웹앱에서는 숨겨져 기존과 똑같이 동작합니다.
  3. 예약 동작을 직접 보려면 아무 품목이나 열어 유통기한을 **다음 달**로 저장하세요. 다음 달 1일이면 D-30은 이미 지나 이번 달 말 D-7만 예약되고, **다음다음 달**로 저장하면 D-30·D-7 두 개가 예약됩니다.
- **주의 — 다시 빌드 필요:** `expo-notifications`는 새 네이티브 모듈입니다. 이전에 빌드한 APK/IPA에는 알림 코드가 들어가지 않으므로 **`preview`·`production` 모두 새로 빌드**해야 합니다.
- **웹앱(GitHub Pages) 쪽 변경:** `index.html`에 `window.ReactNativeWebView`가 있을 때만 동작하는 얇은 브릿지(`SYNC_EXPIRATIONS`, `REQUEST_NOTIFICATION_PERMISSION`, `SEND_TEST_NOTIFICATION`, `GET_NOTIFICATION_STATUS`)와 설정 시트 알림 카드를 추가했고, `sw.js` 캐시를 `bichuk-note-v5`로 올렸습니다. 일반 브라우저에서는 아무 동작도 하지 않습니다.

---

## 5. 스토어 등록 전 체크리스트

- [ ] `privacy.html`의 **6항 문의**에 실제 문의 이메일 주소 추가 (스토어 심사에서 요구)
- [ ] `privacy.html`을 공개 URL로 호스팅 (예: 기존 `yejinni96/bichuk-note` 저장소에 올리면 `https://yejinni96.github.io/bichuk-note/privacy.html`) → 스토어 콘솔의 개인정보처리방침 URL에 등록
- [ ] Google Play Console(등록비 $25, 1회) / Apple Developer Program(연 $99) 계정 준비
- [ ] 스크린샷, 짧은 설명·긴 설명, 앱 카테고리(생활/유틸리티) 준비
- [ ] Play Console "데이터 안전" 양식: 이 앱은 **개인정보를 수집·전송하지 않음**, 입력 내용은 **기기 내에만 저장**
- [ ] 쿠팡 파트너스 대가성 문구가 앱 화면과 `privacy.html`에 포함되어 있음 (웹앱·방침 모두 반영됨)
- [ ] Apple 심사 메모(4.2 Minimum Functionality): "유통기한 D-30·D-7 로컬 알림"을 강조하고, 심사 시 `설정 → 유통기한 알림 → 테스트 알림 보내기`(또는 첫 실행 상태 배너의 `테스트 알림`)로 네이티브 기능을 바로 확인할 수 있음을 기재
- [ ] `production` 프로필로 첫 빌드 후 **비공개 테스트 트랙**으로 먼저 올려서 확인

---

## 6. 검증 결과 (2026-12-20)

프로젝트와 별도의 임시 폴더에서 Node.js v24.24.0으로 실제 검증했습니다.

| 검증 | 결과 |
|---|---|
| `npm install` (package.json 의존성 해석) | 성공 · peer 경고 없음 |
| `npx tsc --noEmit` (TypeScript 타입 검사) | 통과 (오류 0) |
| `npx expo install --check` (SDK 58 호환 버전 확인) | `Dependencies are up to date` |
| `npx expo-doctor` | **20/20 checks passed** |
| `npx expo prebuild --platform android --no-install` | 성공 · 앱 이름 `비축노트`·패키지 `com.beready.bichuknote`·스플래시 `#234E70`(다크 `#11100E`)·어댑티브 아이콘 생성 확인 |
| `npx expo prebuild --platform ios --no-install` | 성공 · `CFBundleDisplayName 비축노트`·`UIUserInterfaceStyle Automatic`·AppIcon/SplashScreenLogo 생성 확인 |
| 이미지 | icon.png 1024×1024 · adaptive-icon.png 1024×1024 · splash-icon.png 1024×1024 · splash.png 1284×2778 |

**확인하지 못한 것**: 실제 Expo 계정 로그인이 필요한 EAS 클라우드 빌드와 실제 기기 실행은 제니님 계정으로 직접 진행해야 합니다. (위 4단계를 그대로 하면 됩니다.)

**2026-12-20 자산 업데이트:** 앱 아이콘을 매트 블랙 다이어리(`icon_opt15.png`)로 교체하고, `icon.png`·`adaptive-icon.png`·`splash-icon.png`·`splash.png`와 `app.json`의 라이트 스플래시·어댑티브 배경색을 `#1C1E22`로 맞췄습니다. (위 표의 prebuild 검증은 색상·아이콘 교체 전 결과입니다.)

**2026-12-20 유통기한 로컬 알림 추가 검증:** `expo-notifications ~58.1.12`(Expo SDK 58 공식 호환 버전)를 추가한 뒤 임시 폴더에서 Node.js v24.24.0으로 확인했습니다.

| 검증 | 결과 |
|---|---|
| `npm ci` (새 `package.json`·`package-lock.json` 클린 설치) | 성공 · 482 packages · `expo-notifications@58.1.12` 확인 |
| `npx tsc --noEmit` | 통과 (오류 0) |
| `npx expo install --check` | `Dependencies are up to date` |
| `npx expo-doctor` | **20/20 checks passed** |
| `npx expo prebuild --platform android --no-install` | `POST_NOTIFICATIONS` 권한, `default_notification_channel_id=bichuk-expiry`, `notification_icon_color=#1C1E22`, `drawable-*/notification_icon.png` 생성 확인 |
| `npx expo prebuild --platform ios --no-install` | `CFBundleDisplayName 비축노트` 유지, `aps-environment` 없음(로컬 알림 전용, 원격 푸시 미사용) 확인 |
| 예약 규칙 단위 테스트 (`expiryNotifications.ts`, 2026-12-20 19:00 기준) | `2027-03` → D-30 `2027-01-30 09:00` / D-7 `2027-02-22 09:00` · `2027-01` → 지난 D-30(`2026-12-02`)은 건너뛰고 D-7 `2026-12-25 09:00`만 예약 · `2026-12`(만료)·빈 값·`2027-13`은 제외 · 80품목 입력 시 64개 상한 · 날짜 오름차순 정렬 확인 |
| 웹 브릿지 테스트 (jsdom) | 일반 브라우저: 오류 0, 알림 카드 숨김, 기존 저장 동작 유지 · 네이티브 WebView 모의: 초기/저장/삭제/설정 저장 시 `SYNC_EXPIRATIONS` 전송, `REQUEST_NOTIFICATION_PERMISSION`·`SEND_TEST_NOTIFICATION`·`GET_NOTIFICATION_STATUS` 전송, 상태 UI 갱신, 쿠팡 링크 11종·대가성 문구 유지 |

**알림 기능에서 확인하지 못한 것:** 실제 기기에서의 권한 대화상자·알림 배너 수신·잠금 화면 표시는 제니님이 새 `preview`/`production` 빌드를 설치해 확인해야 합니다.

---

## 7. 사용한 패키지 버전 (Expo SDK 58 공식 호환표 기준)

| 패키지 | 버전 |
|---|---|
| expo | ~58.1.4 |
| react | 19.3.0 |
| react-native | 0.88.2 |
| react-native-webview | 14.0.1 |
| react-native-safe-area-context | ~5.11.1 |
| expo-status-bar | ~58.0.6 |
| expo-linking | ~58.0.17 |
| expo-notifications | ~58.1.12 |
| expo-splash-screen | ~58.0.15 |
| expo-system-ui | ~58.0.7 |
| typescript (dev) | ~6.0.3 |
| @types/react (dev) | ~19.3.0 |
