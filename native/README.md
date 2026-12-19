# 네이티브 RGSS 실행기

JoiPlay Web의 React 라이브러리는 `window.__joiNativeRgss` 브리지가 제공되면 ZIP 변환 없이 네이티브 RGSS 엔진을 우선 사용합니다. 브리지가 없으면 브라우저용 mkxp-z WASM 경로로 fallback합니다.

## 브리지 계약

`src/lib/native-rgss.ts`의 `NativeRgssBridge`를 Capacitor 플러그인 또는 네이티브 Swift/Kotlin 호스트에서 구현합니다.

- `resolveGameRoot(gameId)`: Files/Storage Access Framework에서 관리하는 실제 게임 폴더 반환
- `launch({ gameId, gameType, title, rootPath })`: 원본 폴더를 RGSS1/2/3 엔진에 직접 전달
- `stop()`: 현재 엔진 세션 정리

## 엔진 후보

- Android: [mkxp-z-android-reworked](https://github.com/BookerRues9/mkxp-z-android-reworked), GPL-3.0
- iOS/iPadOS: [mkxp-z-apple-mobile](https://github.com/mateo-m/mkxp-z-apple-mobile), GPL-3.0 및 추가 조건
- 공통 원본: [mkxp-z](https://github.com/mkxp-z/mkxp-z), GPL-2.0-or-later

ArkRPG 또는 Empo의 앱 바이너리·코드는 복사하지 않습니다. 엔진을 배포할 때 각 저장소의 소스 제공, 저작권 고지, GPL 및 추가 조건을 지켜야 합니다. 게임과 RTP 파일은 사용자가 합법적으로 보유하고 직접 가져오는 구조로 유지합니다.

## 현재 Capacitor 셸

프로젝트에는 Node 22와 호환되는 Capacitor 8.7.1 기반 Android/iOS 셸이 생성되어 있습니다.

- `capacitor.config.ts`: `com.joiplay.web`, `dist`를 앱 자산으로 사용
- `android/`, `ios/`: Capacitor 플랫폼 프로젝트
- `src/lib/native-rgss.ts`: `JoiNativeRgss` Capacitor 플러그인을 `window.__joiNativeRgss`에 연결
- 명령: `pnpm build && pnpm cap:sync`

현재 Sandbox에서는 Xcode/macOS 서명과 실제 Android NDK 엔진 빌드를 수행할 수 없습니다. 따라서 플랫폼 셸은 준비되었지만, `JoiNativeRgss`의 Swift/Kotlin 구현과 mkxp-z 네이티브 엔진은 다음 단계에서 별도 native target으로 추가해야 합니다.

## 구현 순서

1. Capacitor 앱에 iOS `mkxp-z-apple-mobile` 또는 Android `mkxp-z-android-reworked` 엔진을 별도 native target으로 빌드합니다.
2. 네이티브 파일 선택 결과와 게임 ID를 연결하고 앱 sandbox 경로를 저장합니다.
3. Swift/Kotlin 브리지를 `window.__joiNativeRgss`에 연결합니다.
4. XP/VX/VX Ace별 Ruby 버전과 `mkxp.json` 설정을 전달합니다.
5. RTP 경로, 세이브 경로, 터치·게임패드 매핑, 엔진 종료 상태를 테스트합니다.

네이티브 엔진이 없는 웹에서는 기존 mkxp-z WASM 실행기가 사용되며, 큰 게임은 브라우저의 단일 Blob/WASM 메모리 한계로 인해 직접 폴더 실행보다 불리할 수 있습니다.
