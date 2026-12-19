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
- `android/app/src/main/java/com/joiplay/web/JoiNativeRgssPlugin.java`: Android 폴더 선택·보안 URI 권한 저장 골격
- `ios/App/App/JoiNativeRgssPlugin.swift`: iOS 플러그인 등록·엔진 연결 골격
- 명령: `pnpm build && pnpm cap:sync`

엔진 소스는 앱 코드에 복사하지 않고 다음 공개 저장소를 submodule로 연결했습니다.

- `native/engines/mkxp-z-android-reworked`: Android/Linux/iOS용 mkxp-z 포팅
- `native/engines/mkxp-z-apple-mobile`: Apple 플랫폼용 mkxp-z 포팅

처음 체크아웃할 때는 `git submodule update --init --recursive`를 실행합니다. 두 엔진은 GPL 계열 라이선스이므로 배포 시 해당 저장소의 소스 제공·저작권 고지·라이선스 조건을 함께 유지해야 합니다.

현재 Sandbox에서는 Xcode/macOS 서명과 실제 Android SDK/NDK 엔진 빌드를 수행할 수 없습니다. 따라서 플랫폼 셸, 폴더 선택, 플러그인 계약과 엔진 submodule은 준비했지만, `launch`의 실제 mkxp-z 세션 호출과 iOS security-scoped bookmark 저장은 플랫폼 빌드 환경에서 마무리해야 합니다.

## 구현 순서

1. Android Studio/NDK 또는 macOS/Xcode에서 submodule의 엔진을 별도 native target으로 빌드합니다. 엔진 전체를 Capacitor 웹 번들에 넣지 않습니다.
2. 네이티브 파일 선택 결과와 게임 ID를 연결하고 앱 sandbox 경로를 저장합니다.
3. Swift/Kotlin `JoiNativeRgss` 플러그인을 등록하고 `window.__joiNativeRgss`에 연결합니다.
4. XP/VX/VX Ace별 Ruby 버전과 `mkxp.json` 설정을 전달합니다.
5. RTP 경로, 세이브 경로, 터치·게임패드 매핑, 엔진 종료 상태를 테스트합니다.

네이티브 엔진이 없는 웹에서는 기존 mkxp-z WASM 실행기가 사용되며, 큰 게임은 브라우저의 단일 Blob/WASM 메모리 한계로 인해 직접 폴더 실행보다 불리할 수 있습니다.
