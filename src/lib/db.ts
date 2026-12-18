import { openDB, type IDBPDatabase, type DBSchema } from "idb";
import type { AppSettings, FileRecord, Game } from "./types";
import { DEFAULT_SETTINGS, mergeSettings } from "./settings";

export interface JoiDB extends DBSchema {
  games: {
    key: string;
    value: Game;
    indexes: { addedAt: number };
  };
  files: {
    key: string;
    value: FileRecord;
    indexes: { gameId: string };
  };
  kv: {
    key: string;
    value: { key: string; value: unknown };
  };
}

export const DB_NAME = "joiplay-web";
export const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<JoiDB>> | null = null;

export function db(): Promise<IDBPDatabase<JoiDB>> {
  if (!dbPromise) {
    dbPromise = openDB<JoiDB>(DB_NAME, DB_VERSION, {
      upgrade(d) {
        const games = d.createObjectStore("games", { keyPath: "id" });
        games.createIndex("addedAt", "addedAt");
        const files = d.createObjectStore("files", { keyPath: "key" });
        files.createIndex("gameId", "gameId");
        d.createObjectStore("kv", { keyPath: "key" });
      },
      terminated() {
        dbPromise = null;
      },
    });
  }
  return dbPromise;
}

export function fileKey(gameId: string, path: string) {
  return `${gameId}|${path.toLowerCase()}`;
}

export async function listGames(): Promise<Game[]> {
  const all = await (await db()).getAll("games");
  return all.sort((a, b) => a.addedAt - b.addedAt);
}

export async function getGame(id: string): Promise<Game | undefined> {
  return (await db()).get("games", id);
}

export async function putGame(game: Game) {
  await (await db()).put("games", game);
}

export async function deleteGame(id: string, keepFiles = false) {
  const d = await db();
  await d.delete("games", id);
  if (!keepFiles) await clearGameFiles(id);
}

export async function clearGameFiles(gameId: string) {
  const d = await db();
  const tx = d.transaction("files", "readwrite");
  const idx = tx.store.index("gameId");
  let cur = await idx.openCursor(gameId);
  while (cur) {
    await cur.delete();
    cur = await cur.continue();
  }
  await tx.done;
}

export async function putFile(gameId: string, path: string, data: Blob | ArrayBuffer | Uint8Array, mtime = Date.now()) {
  const blob =
    data instanceof Blob
      ? data
      : new Blob([data as BlobPart], { type: guessBlobType(path) });
  const rec: FileRecord = {
    key: fileKey(gameId, path),
    gameId,
    path,
    size: blob.size,
    mtime,
    data: blob,
  };
  await (await db()).put("files", rec);
}

/** 대량 쓰기: 한 트랜잭션으로 묶어 저장 */
export async function putFiles(
  gameId: string,
  entries: { path: string; data: Blob | Uint8Array; mtime?: number }[],
  onProgress?: (done: number) => void,
) {
  const d = await db();
  const tx = d.transaction("files", "readwrite");
  let i = 0;
  for (const e of entries) {
    const blob = e.data instanceof Blob ? e.data : new Blob([e.data as BlobPart], { type: guessBlobType(e.path) });
    tx.store.put({
      key: fileKey(gameId, e.path),
      gameId,
      path: e.path,
      size: blob.size,
      mtime: e.mtime ?? Date.now(),
      data: blob,
    });
    i++;
    if (onProgress && i % 50 === 0) onProgress(i);
  }
  await tx.done;
  onProgress?.(i);
}

export async function getFile(gameId: string, path: string): Promise<FileRecord | undefined> {
  return (await db()).get("files", fileKey(gameId, path));
}

export async function hasFile(gameId: string, path: string) {
  return !!(await (await db()).getKey("files", fileKey(gameId, path)));
}

export async function deleteFile(gameId: string, path: string) {
  await (await db()).delete("files", fileKey(gameId, path));
}

export async function renameFile(gameId: string, from: string, to: string) {
  const rec = await getFile(gameId, from);
  if (!rec) throw new Error("파일을 찾을 수 없습니다");
  const d = await db();
  const tx = d.transaction("files", "readwrite");
  tx.store.delete(rec.key);
  tx.store.put({ ...rec, key: fileKey(gameId, to), path: to });
  await tx.done;
}

export async function listPaths(gameId: string): Promise<{ path: string; size: number; mtime: number }[]> {
  const d = await db();
  const tx = d.transaction("files", "readonly");
  const keys: string[] = [];
  const sizes: number[] = [];
  const mtimes: number[] = [];
  let cur = await tx.store.index("gameId").openCursor(gameId);
  while (cur) {
    keys.push(cur.value.path);
    sizes.push(cur.value.size);
    mtimes.push(cur.value.mtime);
    cur = await cur.continue();
  }
  return keys.map((p, i) => ({ path: p, size: sizes[i], mtime: mtimes[i] }));
}

export async function gameUsage(gameId: string): Promise<{ fileCount: number; totalSize: number }> {
  const list = await listPaths(gameId);
  return { fileCount: list.length, totalSize: list.reduce((a, f) => a + f.size, 0) };
}

/** 공통 폴더(예: "MyGame/")를 제거해 경로를 게임 루트 기준으로 옮김 */
export async function rebaseGameFiles(gameId: string, root: string): Promise<number> {
  if (!root) return 0;
  const prefix = root.replace(/\/+$/, "").toLowerCase() + "/";
  const list = await listPaths(gameId);
  const targets = list.filter((f) => f.path.toLowerCase().startsWith(prefix));
  const d = await db();
  let n = 0;
  for (let i = 0; i < targets.length; i += 40) {
    const batch = targets.slice(i, i + 40);
    const recs = await Promise.all(batch.map((f) => d.get("files", fileKey(gameId, f.path))));
    const tx = d.transaction("files", "readwrite");
    recs.forEach((rec, j) => {
      if (!rec) return;
      const np = batch[j].path.slice(prefix.length);
      tx.store.delete(rec.key);
      tx.store.put({ ...rec, key: fileKey(gameId, np), path: np });
      n++;
    });
    await tx.done;
  }
  return n;
}

export async function readText(gameId: string, path: string): Promise<string | null> {
  const f = await getFile(gameId, path);
  if (!f) return null;
  return await f.data.text();
}

export async function readJSON<T = unknown>(gameId: string, path: string): Promise<T | null> {
  const t = await readText(gameId, path);
  if (!t) return null;
  try {
    return JSON.parse(t.replace(/^\uFEFF/, "")) as T;
  } catch {
    return null;
  }
}

// ---- kv ----

export async function kvGet<T>(key: string): Promise<T | undefined> {
  const r = await (await db()).get("kv", key);
  return r?.value as T | undefined;
}

export async function kvSet(key: string, value: unknown) {
  await (await db()).put("kv", { key, value });
}

export async function loadSettings(): Promise<AppSettings> {
  const stored = await kvGet<Partial<AppSettings>>("settings");
  return mergeSettings(DEFAULT_SETTINGS, stored as any);
}

export async function saveSettings(s: AppSettings) {
  await kvSet("settings", s);
}

function guessBlobType(path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    js: "application/javascript",
    json: "application/json",
    html: "text/html",
    css: "text/css",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    svg: "image/svg+xml",
    ogg: "audio/ogg",
    m4a: "audio/mp4",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    webm: "video/webm",
    mp4: "video/mp4",
    swf: "application/x-shockwave-flash",
    ttf: "font/ttf",
    otf: "font/otf",
    woff: "font/woff",
    woff2: "font/woff2",
  };
  return map[ext] ?? "application/octet-stream";
}
