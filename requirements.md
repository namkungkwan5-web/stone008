# JoiPlay Web — 요구사항

사용자 요청: JoiPlay-1.21.000 APK의 기능을 그대로 옮긴 웹 사이트.

## 1. 런처

- 게임 라이브러리: Grid (Small), Grid (Large), List 레이아웃 (앱 메뉴 > Layout)
- 게임 카드: 아이콘, 이름, 버전, 타입 표시, 세 점 버튼(메뉴)
- FAB(+): Add Game, Import Archive File, Install Package
- Add Game: 가져온 게임 목록에서 게임 선택 → 실행 파일(EXE, SH, PY, HTML) 선택 → 이름 → 버전 → 아이콘 → 완료
- Import Archive: ZIP/RAR/7Z/TAR, 암호 입력, 추출 진행률 → 감지 → 이름/버전/아이콘 단계
- Install Package: .jgp(메타 포함 ZIP) 설치, 같은 패키지 ID면 업데이트
- 게임 메뉴: Patch, Export, Edit, Delete, Settings, Open Folder, About
- 앱 메뉴: Layout(그리드/리스트, 애니메이션 끄기), Settings, Backup/Restore, Remove Missing Games, Help, About
- 정렬/필터: 이름 검색, 타입 필터(All/선택), 정렬(Unsorted, Name, Date, Popularity), 기본 정렬 저장

## 2. 설정 (Game Selection: Global 또는 개별 게임)

- App: Theme(System/Wallpaper/Day/Night/Amoled), Primary Color, Auto-close Games(분), Enable Cheats, Lock Screen(비밀번호), Experimental Features, Content Filter
- Gamepad: Hide Virtual Gamepad, Diagonal Movement, Button Opacity, Button Size, 버튼별 키 매핑
- HTML: Use HTTP Server(항상 사용), NWJSAPI, WebGL(Auto/On/Off), Desktop Mode, Allow External Modules
- RPG: Debug Logs, Custom Font, Smooth Scaling, VSync, FrameSkip, Fast Forward Speed, Font Scale, Copy Text to Clipboard, Downscale Large Bitmaps, Window Size, Use WebGL2, Use PixiJS v5
- Ren'Py/RPG Maker XP·VX·VXAce 설정: 항목 표시, 웹 미지원 배지

## 3. 실행기

- 풀스크린 실행, 상단 바 자동 숨김(탭으로 토글): 뒤로, 제목, 빠른 진행, 스크린샷, 키보드(게임패드 숨김), 치트, 전체화면
- 가상 게임패드: D-pad, A/B/C/X/Y/Z, L/R, Start/Select — 투명도/크기/숨기기 설정 적용, 대각선 이동
- 물리 게임패드(Gamepad API) 지원
- 치트 메뉴(MV/MZ): 골드, 파티 회복, 레벨, 아이템, 변수, 스위치, 관통 이동, 이동 속도
- Debug Logs 패널
- 비활동 시 Auto-close
- Flash는 Ruffle로 실행

## 4. 데이터

- 모든 게임 파일은 IndexedDB에 저장 (브라우저 내장, 서버 없음)
- 대소문자 무시 경로 탐색, 확장자 대체 탐색
- MV/MZ 세이브(데스크톱 빌드 `save/` 파일, 웹 빌드 localStorage) 게임별 보관
- Export(게임을 .jgp로), Patch(ZIP을 덮어쓰기), Backup/Restore(전체 라이브러리 ZIP)
- Open Folder: 앱 내 파일 브라우저 (탐색, 미리보기, 다운로드, 업로드, 이름 변경, 삭제)

## 5. 제약

- Ren'Py, RPG Maker XP/VX/VX Ace, 네이티브 EXE는 브라우저에서 실행 불가 → 관리·설정 가능, 실행 시 안내
- 서버·로그인·DB 없음
- JoiPlay 원본의 코드/아이콘을 포함하지 않음
