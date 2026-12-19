# JoiPlay Web — 아키텍처

## 1. 개요

JoiPlay Web은 서버·로그인·원격 데이터베이스 없이 사용자가 소유한 게임 파일을 브라우저에서 관리하고 실행하는 정적 React 앱입니다. ArkRPG의 제품 경험에서 영감을 받아 엔진 자동 인식, 폴더·압축파일 가져오기, 엔진별 실행 경로 표시, 터치·게임패드 중심 플레이어를 제공합니다. ArkRPG의 코드·아이콘·바이너리는 포함하지 않습니다.

웹 앱은 현재 브라우저에서 가능한 실행기를 사용하고, Capacitor 앱으로 확장할 때 네이티브 RGSS 실행기를 별도 어댑터로 연결할 수 있도록 실행 경로를 분리합니다.

## 2. 기술 스택

- Vite 7 + React 19 + TypeScript (정적 빌드, 백엔드 없음)
- 상태: zustand (라이브러리·필터·설정·다이얼로그 상태)
- 저장소: IndexedDB (`games`, `files`, `kv`)
- 대용량 연결: Chrome File System Access API의 `FileSystemDirectoryHandle`
- 압축 해제: `fflate`, `libarchive.js` (ZIP/RAR/7Z/TAR 및 암호화 패키지)
- 아이콘: `lucide-react`

## 3. 실행 어댑터 구조

각 `GameTypeInfo`에는 실행 방식이 함께 기록됩니다.

- `web`: MV/MZ, HTML, TyranoBuilder, Construct, Electron/NW.js를 iframe과 Service Worker 가상 파일 시스템으로 실행
- `wasm`: Flash는 Ruffle, XP/VX/VX Ace는 RGSS1/2/3을 구현하는 mkxp-z libretro/Emscripten 엔진을 Canvas에 연결
- `native`: 웹에서는 보관·설정만 가능하며 Capacitor 앱의 네이티브 엔진 어댑터가 담당할 영역

XP/VX/VX Ace는 원본 `Game.exe`를 실행하지 않습니다. 브라우저에서 읽은 게임 파일 중 실행에 필요한 데이터·리소스를 메모리 ZIP으로 구성해 RGSS 호환 mkxp-z 엔진에 전달합니다. 공개 엔진을 앱에 강제 포함하지 않는 현재 구현은 네트워크와 CORS에 의존하며, 배포 안정화 단계에서 라이선스를 검토한 자체 호스팅 또는 앱 번들 엔진으로 교체할 수 있습니다.

Capacitor 확장 시에는 다음 경계를 유지합니다.

```text
React 라이브러리·설정 UI
  └─ RuntimeAdapter
      ├─ WebAdapter: iframe / Ruffle / mkxp-z WASM
      └─ CapacitorAdapter: Files/SAF + 네이티브 RGSS 실행기
          └─ window.__joiNativeRgss: 원본 게임 폴더 직접 전달
```

현재 웹 코드에는 `src/lib/native-rgss.ts` 브리지 계약이 있습니다. 브리지가 설치된 Capacitor 앱에서는 ZIP 생성 없이 원본 폴더를 네이티브 엔진에 전달하고, 브리지가 없으면 기존 WASM 경로로 fallback합니다. 네이티브 어댑터는 ArkRPG 바이너리를 사용하지 않고, GPL 조건을 검토한 `mkxp-z-apple-mobile` 또는 `mkxp-z-android-reworked` 포팅으로 개발합니다.

## 4. 가상 파일 시스템과 게임 실행

게임 파일은 평탄한 경로 테이블(`files: key = gameId + '|' + path.toLowerCase()`)에 Blob으로 저장합니다. 직접 연결 게임은 저장된 디렉터리 핸들에서 읽습니다.

`public/sw.js`는 `/__joi/<gameId>/<path>` 요청을 IndexedDB 또는 연결 폴더로 전달합니다. HTML 게임에는 `public/engine/joi-bridge.js`를 주입해 NW.js/Node 호환, 세이브 저장, 입력, 로그, 다운로드를 제공합니다.

## 5. 엔진 지원

| 타입 | 실행 방식 | 웹 상태 |
| --- | --- | --- |
| RPG Maker MV / MZ | Web iframe + Joi 브리지 | 지원 |
| RPG Maker XP / VX / VX Ace | mkxp-z WASM Canvas | 실험 지원, 공개 코어 네트워크 필요 |
| HTML / TyranoBuilder / Construct / Electron | Web iframe + 가상 파일 시스템 | 지원 |
| Flash | Ruffle WASM | 지원 |
| Ren'Py | Capacitor 네이티브 확장 대상 | 웹에서는 보관·설정 |

## 6. 데이터와 보안

모든 게임 파일·설정·세이브는 기본적으로 사용자 기기의 IndexedDB 또는 연결 폴더에만 있습니다. 앱은 게임을 제공하지 않으며 사용자가 합법적으로 소유한 파일만 가져옵니다. 임의의 Windows `.exe`는 브라우저 보안 샌드박스에서 실행하지 않습니다.

## 7. 디자인

ArkRPG의 엔진별 라이브러리 경험을 참고하되 JoiPlay Web의 기존 Material 3 스타일을 유지합니다. 큰 게임 아이콘, 엔진 배지, 실행 방식 배지, 한 손 조작 FAB, 자동 숨김 실행 바, 투명 가상 게임패드를 핵심 요소로 사용합니다.
