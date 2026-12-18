import { create } from "zustand";
import { deleteGame, listGames, loadSettings, putGame, saveSettings } from "../lib/db";
import { mergeSettings, resolveSettings, engineConfig } from "../lib/settings";
import type { AppSettings, Game, SettingsPatch } from "../lib/types";
import { gameTypeInfo } from "../lib/types";
import { DEFAULT_SETTINGS } from "../lib/settings";
import { dropEngineConfig, gameUrl, setEngineConfig } from "../lib/sw";
import { removeDirectoryHandle } from "../lib/directory";

export type Dialog =
  | { kind: "addGame" }
  | { kind: "importArchive" }
  | { kind: "installPackage" }
  | { kind: "appMenu" }
  | { kind: "sortFilter" }
  | { kind: "gameMenu"; gameId: string }
  | { kind: "settings"; gameId?: string | null }
  | { kind: "fileBrowser"; gameId: string; path?: string; pickMode?: "exec" }
  | { kind: "aboutApp" }
  | { kind: "help"; compat?: boolean }
  | { kind: "backup" }
  | { kind: "aboutGame"; gameId: string }
  | { kind: "unsupported"; gameId: string }
  | { kind: "patch"; gameId: string }
  | { kind: "export"; gameId: string }
  | { kind: "editGame"; gameId: string }
  | { kind: "deleteGame"; gameId: string };

export interface PlayerState {
  gameId: string;
  url: string;
  flash?: string;
  startedAt: number;
}

export interface Snack {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}

interface AppState {
  ready: boolean;
  swReady: boolean;
  games: Game[];
  settings: AppSettings;
  dialog: Dialog | null;
  player: PlayerState | null;
  snack: Snack | null;
  locked: boolean;
  init: () => Promise<void>;
  refreshGames: () => Promise<void>;
  openDialog: (d: Dialog) => void;
  closeDialog: () => void;
  setSettings: (s: AppSettings) => Promise<void>;
  updateSettings: (patch: SettingsPatch, target?: string | null) => Promise<void>;
  getGame: (id: string) => Game | undefined;
  saveGame: (g: Game) => Promise<void>;
  addGame: (g: Game) => Promise<void>;
  removeGame: (id: string, deleteFiles: boolean) => Promise<void>;
  removeAllGames: () => Promise<number>;
  launch: (game: Game) => Promise<void>;
  stopPlayer: () => void;
  notify: (text: string, action?: Snack["action"]) => void;
  dismissSnack: () => void;
  setLocked: (v: boolean) => void;
}

let snackId = 1;

export function effectiveSettings(state: { settings: AppSettings; games: Game[] }, gameId?: string | null): AppSettings {
  const g = gameId ? state.games.find((x) => x.id === gameId) : undefined;
  return resolveSettings(mergeSettings(DEFAULT_SETTINGS, state.settings as any), g?.settings);
}

export const useApp = create<AppState>((set, get) => ({
  ready: false,
  swReady: false,
  games: [],
  settings: structuredClone(DEFAULT_SETTINGS),
  dialog: null,
  player: null,
  snack: null,
  locked: false,

  init: async () => {
    const [games, settings] = await Promise.all([listGames(), loadSettings()]);
    const locked = settings.lockScreen && !!settings.lockPassword;
    set({ games, settings, ready: true, locked });
  },

  refreshGames: async () => {
    const games = await listGames();
    set({ games });
  },

  openDialog: (dialog) => set({ dialog }),
  closeDialog: () => set({ dialog: null }),

  setSettings: async (settings) => {
    set({ settings });
    await saveSettings(settings);
  },

  updateSettings: async (patch, target = null) => {
    const { settings, games } = get();
    if (target) {
      const game = games.find((g) => g.id === target);
      if (!game) return;
      const next: Game = { ...game, settings: mergeSettings(game.settings ?? {}, patch as any), updatedAt: Date.now() };
      await putGame(next);
      set({ games: games.map((g) => (g.id === target ? next : g)) });
    } else {
      const next = mergeSettings(settings, patch as any);
      set({ settings: next });
      await saveSettings(next);
    }
  },

  getGame: (id) => get().games.find((g) => g.id === id),

  saveGame: async (g) => {
    await putGame(g);
    await get().refreshGames();
  },

  addGame: async (g) => {
    await putGame(g);
    await get().refreshGames();
  },

  removeGame: async (id, deleteFiles) => {
    await deleteGame(id, !deleteFiles);
    await removeDirectoryHandle(id);
    dropEngineConfig(id);
    const games = get().games.filter((g) => g.id !== id);
    set({ games });
    if (get().player?.gameId === id) set({ player: null });
  },

  removeAllGames: async () => {
    const ids = get().games.map((g) => g.id);
    for (const id of ids) await get().removeGame(id, true);
    set({ games: [], player: null });
    return ids.length;
  },

  launch: async (game) => {
    const st = get();
    const info = gameTypeInfo(game.type);
    if (!info.runnable) {
      set({ dialog: { kind: "unsupported", gameId: game.id } });
      return;
    }
    const s = resolveSettings(mergeSettings(DEFAULT_SETTINGS, st.settings as any), game.settings);
    const url = gameUrl(game.id, game.execPath);
    if (game.type === "flash") {
      set({ player: { gameId: game.id, url, flash: game.execPath, startedAt: Date.now() } });
    } else {
      setEngineConfig(game.id, engineConfig(s));
      set({ player: { gameId: game.id, url, startedAt: Date.now() } });
    }
    const next: Game = { ...game, playCount: (game.playCount || 0) + 1, lastPlayedAt: Date.now() };
    putGame(next).then(() => get().refreshGames());
  },

  stopPlayer: () => set({ player: null }),

  notify: (text, action) => set({ snack: { id: snackId++, text, action } }),
  dismissSnack: () => set({ snack: null }),
  setLocked: (locked) => set({ locked }),
}));

export { effectiveSettings as useEffectiveSettings };
