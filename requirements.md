# JoiPlay Web — 요구사항

사용자가 소유한 RPG Maker·HTML 게임을 한 곳에서 가져오고 실행하는 정적·클라이언트 전용 게임 라이브러리. ArkRPG의 파일 가져오기·엔진 자동 인식·터치 실행 경험을 참고하되, ArkRPG 코드나 바이너리는 사용하지 않는다.

## 1. 런처와 라이브러리

- 게임 라이브러리: Grid (Small), Grid (Large), List 레이아웃
- 게임 카드: 아이콘, 이름, 버전, 엔진 타입, 실행 방식(Web/WASM/Native) 표시
- FAB: 게임 폴더 추가, 압축 파일 가져오기, `.jgp` 패키지 설치
- 폴더·ZIP·RAR·7Z·TAR 가져오기와 암호 패키지 지원
- 게임 엔진 자동 감지 및 사용자가 게임별 실행 파일 선택 가능
- 게임 메뉴: Patch, Export, Edit, Delete, Settings, Open Folder, About
- 앱 메뉴: Layout, Settings, Backup/Restore, Remove Missing Games, Help, About
- 정렬/필터: 이름 검색, 타입 필터, 이름·최근 플레이·인기도 정렬

## 2. 실행기

- MV/MZ/NW.js: 게임 폴더의 HTML을 Service Worker 가상 파일 시스템과 Joi 브리지로 실행
- HTML/TyranoBuilder/Construct: iframe 기반 실행
- Flash: Ruffle 실행
- XP/VX/VX Ace: `Game.exe`를 실행하지 않고 게임 데이터·리소스를 RGSS1/2/3 호환 mkxp-z WASM 엔진에 전달
- XP/VX/VX Ace의 WASM 코어가 없거나 네트워크/CORS가 차단되면 원인을 한글로 표시
- Capacitor 확장 시 Files/Storage Access Framework와 네이티브 RGSS 실행기를 별도 어댑터로 연결
- 임의 Windows `.exe` 직접 실행은 지원하지 않으며 네이티브 실행기 확장 대상으로 안내

## 3. 플레이 경험

- 풀스크린 실행, 자동 숨김 상단 바, 종료·빠른 진행·스크린샷·게임패드·치트·전체화면
- 가상 게임패드: D-pad, A/B/C/X/Y/Z, L/R, Start/Select
- 물리 게임패드(Gamepad API)와 키보드 지원
- MV/MZ 치트 메뉴, 디버그 로그, 비활동 자동 종료
- 실행 방식과 엔진 호환성 안내를 실행 전·카드·가져오기 화면에서 일관되게 표시

## 4. 설정과 데이터

- 전역·게임별 테마, 레이아웃, 게임패드, HTML, RPG, 구형 RPG 설정
- IndexedDB 저장과 Chrome 직접 폴더 연결을 모두 지원
- MV/MZ 세이브, 게임별 세이브 분리, `.jgp` export, 패치, 전체 백업/복원
- 앱은 서버·로그인·원격 데이터베이스를 사용하지 않음
- 게임 파일은 사용자의 기기에서 처리하며 게임 다운로드를 제공하지 않음

## 5. Capacitor 확장 제약

- iOS/Android 앱은 웹 UI와 네이티브 파일 선택 계층을 공유할 수 있음
- XP/VX/VX Ace 네이티브 실행기는 ArkRPG 앱에서 추출하지 않음
- mkxp-z 포팅 시 GPL 및 포함 라이브러리 라이선스를 준수
- 네이티브 실행기가 없는 환경에서는 WASM 또는 관리 전용 모드로 안전하게 fallback
