import type { AppSettings, SettingsPatch } from "./types";

export const PRIMARY_COLORS: { name: string; value: string }[] = [
  { name: "JoiPlay Purple", value: "#D0BCFF" },
  { name: "Lavender", value: "#EADDFF" },
  { name: "Sky", value: "#A8C7FA" },
  { name: "Mint", value: "#A5E9D8" },
  { name: "Sage", value: "#C2E7A8" },
  { name: "Sunshine", value: "#E8E08A" },
  { name: "Peach", value: "#F5C6A5" },
  { name: "Coral", value: "#F7B1B1" },
  { name: "Rose", value: "#F2B8C6" },
  { name: "Teal", value: "#9FD6E3" },
];

/** RPG Maker 기본 키 배치 (Z X C Shift A S Q W) */
export const DEFAULT_MAPPING: AppSettings["gamepad"]["mapping"] = {
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  a: "KeyZ",
  b: "KeyX",
  c: "KeyC",
  x: "ShiftLeft",
  y: "KeyA",
  z: "KeyS",
  l: "KeyQ",
  r: "KeyW",
  start: "Enter",
  select: "Escape",
};

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "night",
  primaryColor: "#D0BCFF",
  autoCloseGames: false,
  autoCloseMinutes: 30,
  enableCheats: true,
  lockScreen: false,
  lockPassword: "",
  experimental: false,
  contentFilter: false,
  layout: "grid_small",
  disableAnimations: false,
  gamepad: {
    hidden: false,
    diagonal: true,
    opacity: 60,
    size: 100,
    mapping: { ...DEFAULT_MAPPING },
    swapButtons: false,
  },
  html: {
    useHttpServer: true,
    nwjsApi: true,
    webgl: "auto",
    desktopMode: false,
    externalModules: true,
  },
  rpg: {
    debugLogs: false,
    customFont: "",
    smoothScaling: false,
    vsync: true,
    frameSkip: true,
    fastForwardSpeed: 4,
    solidFonts: false,
    fontScale: 100,
    copyText: false,
    downscaleLargeBitmaps: true,
    windowSize: "auto",
    useWebGL2: false,
    usePixi5: false,
    pathCache: true,
    postloadScripts: true,
  },
  renpy: {
    autoSave: true,
    hwVideo: true,
    usePhoneVariant: true,
    vsync: true,
    lessMemory: false,
    lessUpdates: false,
    modelBased: true,
    recompile: false,
  },
  rpgOld: {
    useRuby18: true,
    pFixes: true,
    inputOverrides: true,
    tilemapFix: true,
    disableAutotileAnim: false,
    mapOptimizer: true,
    pokemonInputFix: true,
  },
  ruffle: {
    renderBackend: "opengl",
    quality: "high",
    scaleMode: "showAll",
    letterbox: "visible",
  },
  filter: {
    search: "",
    types: [],
    sort: "none",
  },
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/** 깊은 병합: 패치의 undefined 값은 무시, 객체는 재귀 병합 */
export function mergeSettings<T>(base: T, patch?: SettingsPatch | null): T {
  if (!patch) return structuredClone(base);
  const out: any = Array.isArray(base) ? [...(base as any)] : { ...(base as any) };
  for (const [k, v] of Object.entries(patch as any)) {
    if (v === undefined) continue;
    if (isPlainObject(v) && isPlainObject(out[k])) out[k] = mergeSettings(out[k], v as any);
    else out[k] = structuredClone(v);
  }
  return out;
}

export function resolveSettings(global: AppSettings, gamePatch?: SettingsPatch): AppSettings {
  return mergeSettings(mergeSettings(DEFAULT_SETTINGS, global as any), gamePatch);
}

/** SW/브리지에 넘길 실행 관련 설정만 추림 */
export function engineConfig(s: AppSettings) {
  return {
    webgl: s.html.webgl,
    webgl2: s.rpg.useWebGL2,
    nwjsApi: s.html.nwjsApi,
    externalModules: s.html.externalModules,
    desktopMode: s.html.desktopMode,
    debugLogs: s.rpg.debugLogs,
    customFont: s.rpg.customFont,
    smoothScaling: s.rpg.smoothScaling,
    vsync: s.rpg.vsync,
    frameSkip: s.rpg.frameSkip,
    fastForwardSpeed: s.rpg.fastForwardSpeed,
    fontScale: s.rpg.fontScale,
    copyText: s.rpg.copyText,
    downscaleLargeBitmaps: s.rpg.downscaleLargeBitmaps,
    windowSize: s.rpg.windowSize,
    pathCache: s.rpg.pathCache,
    postloadScripts: s.rpg.postloadScripts,
    enableCheats: s.enableCheats,
    contentFilter: s.contentFilter,
    gamepadMapping: s.gamepad.mapping,
  };
}

export type EngineConfig = ReturnType<typeof engineConfig>;
