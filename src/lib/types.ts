export type GameType =
  | "rpgm_mv"
  | "rpgm_mz"
  | "rpgm_xp"
  | "rpgm_vx"
  | "rpgm_vxace"
  | "renpy"
  | "html"
  | "flash"
  | "tyrano"
  | "construct"
  | "electron"
  | "windows_exe";

export interface GameTypeInfo {
  id: GameType;
  label: string;
  short: string;
  color: string;
  /** 게임을 실행하는 계층: 웹 문서, WASM 코어, 향후 네이티브 어댑터 */
  execution: "web" | "wasm" | "native";
  /** 브라우저에서 바로 실행할 수 있는 엔진인지 */
  runnable: boolean;
  hint?: string;
}

export const GAME_TYPES: GameTypeInfo[] = [
  { id: "rpgm_mv", label: "RPG Maker MV", short: "MV", color: "#7c4dff", execution: "web", runnable: true },
  { id: "rpgm_mz", label: "RPG Maker MZ", short: "MZ", color: "#536dfe", execution: "web", runnable: true },
  {
    id: "rpgm_xp",
    label: "RPG Maker XP",
    short: "XP",
    color: "#c2410c",
    execution: "wasm",
    runnable: true,
    hint: "RGSS1용 mkxp-z WASM 엔진으로 실행합니다. 코어 로딩을 위해 인터넷 연결이 필요하며 Game.exe는 실행하지 않습니다.",
  },
  {
    id: "rpgm_vx",
    label: "RPG Maker VX",
    short: "VX",
    color: "#0f766e",
    execution: "wasm",
    runnable: true,
    hint: "RGSS2용 mkxp-z WASM 엔진으로 실행합니다. 코어 로딩을 위해 인터넷 연결이 필요하며 Game.exe는 실행하지 않습니다.",
  },
  {
    id: "rpgm_vxace",
    label: "RPG Maker VX Ace",
    short: "VXA",
    color: "#15803d",
    execution: "wasm",
    runnable: true,
    hint: "RGSS3용 mkxp-z WASM 엔진으로 실행합니다. 코어 로딩을 위해 인터넷 연결이 필요하며 Game.exe는 실행하지 않습니다.",
  },
  {
    id: "renpy",
    label: "Ren'Py",
    short: "RPY",
    color: "#b91c1c",
    execution: "native",
    runnable: false,
    hint: "Python 기반 Ren'Py 엔진이 필요해 브라우저에서는 실행할 수 없습니다. (JoiPlay Android 앱에서 실행하세요)",
  },
  { id: "html", label: "HTML", short: "HTML", color: "#0284c7", execution: "web", runnable: true },
  { id: "tyrano", label: "TyranoBuilder", short: "TYR", color: "#be185d", execution: "web", runnable: true },
  { id: "construct", label: "Construct 2/3", short: "C2/3", color: "#047857", execution: "web", runnable: true },
  { id: "flash", label: "Flash", short: "SWF", color: "#dc2626", execution: "wasm", runnable: true },
  { id: "electron", label: "Electron / NW.js", short: "NW", color: "#4338ca", execution: "web", runnable: true },
  {
    id: "windows_exe",
    label: "Windows 실행 파일",
    short: "EXE",
    color: "#64748b",
    execution: "native",
    runnable: false,
    hint: "일반 Windows .exe는 브라우저 보안 샌드박스에서 직접 실행할 수 없습니다. 압축을 변환하지 않고 내부의 MV/MZ 웹 파일 또는 RGSS Data/Graphics/Audio 구조만 자동 실행합니다.",
  },
];

export function gameTypeInfo(type: GameType): GameTypeInfo {
  return GAME_TYPES.find((t) => t.id === type) ?? GAME_TYPES.find((t) => t.id === "html")!;
}

export function executionLabel(execution: GameTypeInfo["execution"]): string {
  if (execution === "wasm") return "WASM";
  if (execution === "native") return "네이티브 확장";
  return "웹 실행";
}

export interface Game {
  id: string;
  packageId?: string;
  name: string;
  version: string;
  type: GameType;
  /** 게임 루트 기준 실행 파일 상대 경로 (예: www/index.html, game.exe) */
  execPath: string;
  /** 게임 루트 폴더 안에서의 기본 디렉터리 (보통 "") */
  baseDir: string;
  icon?: string;
  description?: string;
  addedAt: number;
  updatedAt: number;
  lastPlayedAt?: number;
  playCount: number;
  totalSize: number;
  fileCount: number;
  /** 대용량 게임은 IndexedDB 복사 대신 사용자가 연결한 로컬 폴더에서 읽음 */
  storageMode?: "indexeddb" | "directory";
  demo?: boolean;
  /** 개별 게임 설정 오버라이드 */
  settings?: SettingsPatch;
}

export interface FileRecord {
  key: string;
  gameId: string;
  path: string;
  size: number;
  mtime: number;
  data: Blob;
}

export type ThemeMode = "system" | "wallpaper" | "day" | "night" | "amoled";
export type LayoutMode = "grid_small" | "grid_large" | "list";
export type SortMode = "none" | "name" | "date" | "popularity";
export type WebGLMode = "auto" | "on" | "off";

export type PadButton =
  | "up"
  | "down"
  | "left"
  | "right"
  | "a"
  | "b"
  | "c"
  | "x"
  | "y"
  | "z"
  | "l"
  | "r"
  | "start"
  | "select";

export interface AppSettings {
  theme: ThemeMode;
  primaryColor: string;
  autoCloseGames: boolean;
  autoCloseMinutes: number;
  enableCheats: boolean;
  lockScreen: boolean;
  lockPassword: string;
  experimental: boolean;
  contentFilter: boolean;
  layout: LayoutMode;
  disableAnimations: boolean;
  gamepad: {
    hidden: boolean;
    diagonal: boolean;
    opacity: number; // 10..100
    size: number; // 70..130 (%)
    mapping: Record<PadButton, string>; // KeyboardEvent.code
    swapButtons: boolean;
  };
  html: {
    useHttpServer: boolean;
    nwjsApi: boolean;
    webgl: WebGLMode;
    desktopMode: boolean;
    externalModules: boolean;
  };
  rpg: {
    debugLogs: boolean;
    customFont: string;
    smoothScaling: boolean;
    vsync: boolean;
    frameSkip: boolean;
    fastForwardSpeed: number; // 1..8
    solidFonts: boolean;
    fontScale: number; // 80..200 (%)
    copyText: boolean;
    downscaleLargeBitmaps: boolean;
    windowSize: string; // "auto" | "816x624" | ...
    useWebGL2: boolean;
    usePixi5: boolean;
    pathCache: boolean;
    postloadScripts: boolean;
  };
  renpy: {
    autoSave: boolean;
    hwVideo: boolean;
    usePhoneVariant: boolean;
    vsync: boolean;
    lessMemory: boolean;
    lessUpdates: boolean;
    modelBased: boolean;
    recompile: boolean;
  };
  rpgOld: {
    useRuby18: boolean;
    pFixes: boolean;
    inputOverrides: boolean;
    tilemapFix: boolean;
    disableAutotileAnim: boolean;
    mapOptimizer: boolean;
    pokemonInputFix: boolean;
  };
  ruffle: {
    renderBackend: "opengl" | "vulkan" | "canvas";
    quality: "low" | "medium" | "high" | "best";
    scaleMode: "showAll" | "exactFit" | "noBorder";
    letterbox: "visible" | "hidden" | "off";
  };
  filter: {
    search: string;
    types: GameType[]; // 빈 배열 = All
    sort: SortMode;
  };
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K];
};
export type SettingsPatch = DeepPartial<AppSettings>;
