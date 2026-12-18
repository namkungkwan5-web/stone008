# JoiPlay Web — 아키텍처

## 1. 개요

JoiPlay(Android 게임 실행기, v1.21.000)의 기능을 브라우저에서 재현한 정적 웹 앱입니다. 서버·데이터베이스 없이 모든 데이터(게임 파일, 설정, 세이브)를 브라우저 IndexedDB에 저장합니다. APK 분석 결과를 근거로 런처·설정·게임 메뉴의 기능과 항목을 그대로 옮겼습니다.

참고한 APK 내부 자료: `assets/documentation.md`(사용 설명서), `assets/html/*`(HTML 엔진 래퍼, `JoiMV.js`/`JoiMZ.js` 호환 패치, `nwjsapi.js`, `tyrano_player.js`), `assets/renpy/*.rpy`, `assets/ruffle/index.html`, `assets/gamedb.zip`(게임 DB). JoiPlay 본체의 코드·아이콘·폰트는 복제하지 않았고, 동작 방식만 재구현했습니다. RPG Maker MV/MZ 코어 스크립트(KADOKAWA 저작물)도 포함하지 않았습니다. 각 게임 폴더에 들어 있는 자기 코어 스크립트를 그대로 실행합니다.

## 2. 기술 스택

- Vite 7 + React 19 + TypeScript (정적 빌드, `dist/` → `/manus-storage` 불필요, 백엔드 없음)
- 상태: zustand (라이브러리/필터/설정/다이얼로그 상태)
- 저장소: IndexedDB (`idb`). 테이블 `games`, `files`, `kv`
- 압축 해제: `fflate`(ZIP 스트리밍, 저메모리), `libarchive.js`(RAR·7Z·TAR·암호 ZIP, WASM — `public/libarchive/`에 벤더링)
- 아이콘: `lucide-react`
- 테스트: Vitest (+ `fake-indexeddb`)

## 3. 가상 파일 시스템과 게임 실행

게임 파일은 평탄한 경로 테이블(`files: key = gameId + '|' + path.toLowerCase()`)에 Blob으로 저장합니다. 경로 소문자 인덱스로 JoiPlay의 "Path Cache(대소문자 무시 파일 시스템)"를 재현합니다.

`public/sw.js` (Service Worker, 범위 `/`)가 게임 요청을 가로챕니다.

- `GET /__joi/<gameId>/<path>` → IndexedDB에서 파일 반환 (정확한 MIME, Range 지원, 확장자 대체 탐색 `.png/.jpg`, 오디오 `.ogg/.m4a/.mp3/.wav` — JoiPlay "Faster Path Enumeration")
- `GET /__joi/<gameId>/<dir>?list=1` → 디렉터리 목록 JSON (fs.readdirSync 용)
- `POST /__joi/<gameId>/<path>?write=1` → 파일 쓰기 (fs.writeFileSync 용, MV/MZ 데스크톱 빌드 세이브 `save/*.rpgsave`)
- HTML 파일을 반환할 때 `<head>` 시작부에 주입 스크립트(`public/engine/joi-bridge.js` + 게임별 설정 JSON) 삽입

게임 실행기(`public/engine/joi-bridge.js`)는 JoiPlay의 `JoiMV.js`/`nwjsapi.js`와 같은 역할입니다.

- 가상 게임패드 입력 수신(`window.__joiInput`) → 키보드 이벤트 디스패치, 물리 게임패드 API 지원
- NW.js/Node 호환 계층(설정 "NWJSAPI"): `process`, `require('fs'|'path'|'os'|'nw.gui')`, `Buffer` 최소 구현. `Utils.isNwjs()`가 참이 되는 MV/MZ 데스크톱 빌드의 세이브·플러그인 로딩을 동기 XHR 기반 가상 fs로 처리
- localStorage 네임스페이스(`g:<gameId>:` 접두) — 게임 간 세이브 분리
- 화면 맞춤: 창 크기 설정, Font Scale(UI 스케일), Smooth Scaling(이미지 렌더링 보간)
- 빠른 진행(Fast Forward Speed): MV/MZ `SceneManager._deltaTime` 축소로 게임 시간 배속
- JoiPlay `overrides.json`의 안전 패치 일부(FPS 미터 실패 무시, 화면 업데이트) 재현
- 로그 캡처(console/error) → 앱 내 디버그 로그 패널 (RPG 설정 "Debug Logs")
- Flash(.swf): CDN의 Ruffle을 동적으로 로드해 재생 (실패 시 안내)

## 4. 엔진 지원

| 타입 | 웹 실행 | 방식 |
| --- | --- | --- |
| RPG Maker MV / MZ | 지원 | 게임 폴더의 `www/index.html` / `index.html`을 그대로 로드, 브리지 주입 |
| HTML / TyranoBuilder / Construct 2·3 / Electron(HTML) | 지원 | index.html 로드, NW 호환 계층 |
| Flash | 지원(Ruffle) | .swf를 Ruffle 플레이어로 |
| Ren'Py, RPG Maker XP/VX/VX Ace | 미지원 | 네이티브 해석기(Ren'Py 엔진, Ruby) 필요 — 등록·관리·설정은 가능, 실행 시 안내 |

## 5. 디렉터리 구조

```
public/sw.js                  Service Worker (게임 파일 서빙)
public/engine/joi-bridge.js   게임 내 주입 브리지
public/libarchive/            libarchive.js worker + wasm
src/lib/                      db, vfs, detect, archive, jgp, settings, media, sample
src/state/store.ts            zustand 스토어
src/components/               launcher, dialogs, settings, player, filebrowser, common
tests/                        단위 테스트
```

## 6. 디자인

사용자가 "이 앱의 기능을 그대로" 요청했으므로 원본 JoiPlay(Android Material Design 3)를 충실히 재현합니다.

후보 스타일: (a) JoiPlay 원본 MD3 다크 클론 — 원본 재현이 요구사항(채택), (b) 픽셀 RPG 콘솔 UI(0.05), (c) 글래스모피즘 데스크톱 런처(0.03)

- **Design Movement**: Material Design 3 (Android 12+ 다이나믹 테마 구조), JoiPlay의 보라색 주조색
- **Core Principles**: 한 손 조작을 위한 큰 터치 타깃, 정보 밀도보다 게임 아이콘이 돋보이는 카드, 즉시 피드백(리플·스낵바), 설정 항목은 원본과 동일한 순서
- **Color Philosophy**: 어두운 표면(#141218 계열) 위에 주조색 보라(#D0BCFF)를 상태 표시·FAB·선택에만 사용. Amoled는 순수 검정, Day는 밝은 표면
- **Layout Paradigm**: 상단 앱바 + 하단 정렬 FAB 런처 그리드, 설정은 섹션별 카드 리스트, 실행 화면은 풀스크린 + 가장자리 가상 게임패드
- **Signature Elements**: 보라 FAB의 확장 메뉴(Add Game/Import Archive/Install Package), 원형 게임 아이콘 타일, 자동 숨김 상단 바
- **Interaction Philosophy**: 길게 누르면 게임 메뉴, 세 점 버튼으로 동일 메뉴, 실행은 탭 한 번
- **Animation**: MD3 표준 이징(emphasized 500ms 진입, 200ms 전환), 리플, 설정의 "Disable Animations" 토글
- **Typography System**: Roboto/Noto Sans KR — 앱바 Title Large 22sp, 섹션 라벨 Title Small 14sp, 항목 Body Large 16sp
- **Brand Essence**: "Android의 게임 실행기를 브라우저로" — 휴대폰 친화적, 익숙함, 실용적
- **Brand Voice**: 원본 한국어 설정 용어를 유지, 예: "게임 추가", "압축 파일 가져오기"
- **Wordmark & Logo**: 보라 원 안의 게임패드 글리프 + "JoiPlay Web"
- **Signature Brand Color**: JoiPlay 보라 #D0BCFF (다크) / #6750A4 (라이트)
