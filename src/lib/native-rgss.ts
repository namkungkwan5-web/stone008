import type { GameType } from "./types";

export interface NativeRgssBridge {
  /** 네이티브 파일 선택기로 관리 중인 게임의 실제 폴더를 반환한다. */
  resolveGameRoot(gameId: string): Promise<string | null>;
  /** ZIP 변환 없이 원본 게임 폴더를 RGSS 엔진에 전달한다. */
  launch(request: { gameId: string; gameType: Extract<GameType, "rpgm_xp" | "rpgm_vx" | "rpgm_vxace">; title: string; rootPath: string }): Promise<void>;
  stop(): Promise<void>;
}

declare global {
  interface Window {
    __joiNativeRgss?: NativeRgssBridge;
  }
}

export function getNativeRgssBridge(): NativeRgssBridge | null {
  if (typeof window === "undefined") return null;
  return window.__joiNativeRgss ?? null;
}
