import { Capacitor, registerPlugin } from "@capacitor/core";
import type { GameType } from "./types";

export interface NativeRgssBridge {
  /** 네이티브 파일 선택기로 관리 중인 게임의 실제 폴더를 반환한다. */
  resolveGameRoot(gameId: string): Promise<string | null>;
  /** ZIP 변환 없이 원본 게임 폴더를 RGSS 엔진에 전달한다. */
  launch(request: { gameId: string; gameType: Extract<GameType, "rpgm_xp" | "rpgm_vx" | "rpgm_vxace">; title: string; rootPath: string }): Promise<void>;
  stop(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
}

interface NativeRgssPlugin {
  resolveGameRoot(options: { gameId: string }): Promise<{ rootPath: string | null }>;
  launch(request: {
    gameId: string;
    gameType: Extract<GameType, "rpgm_xp" | "rpgm_vx" | "rpgm_vxace">;
    title: string;
    rootPath: string;
  }): Promise<void>;
  stop(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
}

const NativeRgssPlugin = registerPlugin<NativeRgssPlugin>("JoiNativeRgss");

declare global {
  interface Window {
    __joiNativeRgss?: NativeRgssBridge;
  }
}

export function getNativeRgssBridge(): NativeRgssBridge | null {
  if (typeof window === "undefined") return null;
  return window.__joiNativeRgss ?? null;
}

/** 네이티브 플랫폼에서만 Capacitor RGSS 플러그인을 기존 실행 계약에 연결한다. */
export function installNativeRgssBridge(): void {
  if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return;
  if (window.__joiNativeRgss) return;

  window.__joiNativeRgss = {
    async resolveGameRoot(gameId) {
      const result = await NativeRgssPlugin.resolveGameRoot({ gameId });
      return result.rootPath;
    },
    launch(request) {
      return NativeRgssPlugin.launch(request);
    },
    stop() {
      return NativeRgssPlugin.stop();
    },
    pause() {
      return NativeRgssPlugin.pause();
    },
    resume() {
      return NativeRgssPlugin.resume();
    },
  };
}
