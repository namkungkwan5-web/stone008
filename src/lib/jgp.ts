import { AsyncZipDeflate, Zip, ZipPassThrough } from "fflate";
import { clearGameFiles, getFile, gameUsage, listGames, listPaths, putFile, putGame, saveSettings } from "./db";
import type { AppSettings, Game } from "./types";
import { JGP_META_PATH, type JgpMeta } from "./importer";
import { normalizePath } from "./vfs";
import { extractArchive, extractZipStream } from "./archive";
import { DEFAULT_SETTINGS, mergeSettings } from "./settings";

export interface ZipProgress {
  done: number;
  total: number;
  ratio: number;
  current: string;
}

const STORE_EXTS = /\.(png|jpe?g|gif|webp|ogg|m4a|mp3|aac|wav|opus|webm|mp4|ogv|zip|gz|br|ttf|otf|woff2?|wasm|swf|7z|rar)$/i;

export interface ZipEntry {
  path: string;
  data: Blob | string;
}

/** 스트리밍 ZIP 생성 (메모리 사용 최소화) */
export async function buildZip(entries: AsyncIterable<ZipEntry>, onProgress?: (p: ZipProgress) => void, options: { storeAll?: boolean } = {}): Promise<Blob> {
  const chunks: Uint8Array[] = [];
  let resolveDone: () => void;
  let rejectDone: (e: unknown) => void;
  const done = new Promise<void>((r) => (resolveDone = r));
  done.catch(() => {});
  const done2 = new Promise<void>((_, rej) => (rejectDone = rej));
  const zip = new Zip((err, chunk, final) => {
    if (err) return rejectDone(err);
    if (chunk && chunk.length) chunks.push(chunk);
    if (final) resolveDone();
  });
  let i = 0;
  for await (const e of entries) {
    const path = normalizePath(e.path);
    const blob = typeof e.data === "string" ? new Blob([e.data]) : e.data;
    const f = options.storeAll || STORE_EXTS.test(path) ? new ZipPassThrough(path) : new AsyncZipDeflate(path, { level: 6 });
    zip.add(f);
    if (typeof e.data === "string") {
      f.push(new Uint8Array(await blob.arrayBuffer()), true);
    } else if (blob.size === 0) {
      f.push(new Uint8Array(0), true);
    } else {
      // 원본 전체를 Uint8Array로 복사하지 않고 8 MiB씩 압축기에 전달한다.
      for (let offset = 0; offset < blob.size; offset += 8 * 1024 * 1024) {
        const end = Math.min(blob.size, offset + 8 * 1024 * 1024);
        f.push(new Uint8Array(await blob.slice(offset, end).arrayBuffer()), end === blob.size);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    i++;
    onProgress?.({ done: i, total: 0, ratio: 0, current: path });
    // 이벤트 루프 양보 (UI 갱신)
    if (i % 20 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  zip.end();
  await Promise.race([done, done2]);
  return new Blob(chunks as BlobPart[], { type: "application/zip" });
}

async function* gameFileEntries(game: Game, onProgress?: (p: ZipProgress) => void, prefix = ""): AsyncGenerator<{ path: string; data: Blob | string }> {
  const paths = await listPaths(game.id);
  const meta: JgpMeta = {
    format: "joiplay-web-package",
    version: 1,
    packageId: game.packageId ?? game.id,
    name: game.name,
    gameVersion: game.version,
    type: game.type,
    execPath: game.execPath,
    baseDir: game.baseDir,
    icon: game.icon,
    description: game.description,
  };
  yield { path: prefix + JGP_META_PATH, data: JSON.stringify(meta, null, 2) };
  for (const p of paths) {
    const rec = await getFile(game.id, p.path);
    if (rec) yield { path: prefix + p.path, data: rec.data };
  }
}

/** 게임을 .jgp 패키지로 내보내기 (JoiPlay Export) */
export async function exportGame(game: Game, onProgress?: (p: ZipProgress) => void): Promise<Blob> {
  return buildZip(gameFileEntries(game, onProgress), onProgress);
}

/** ZIP 패치 적용 (기존 파일 덮어쓰기) — JoiPlay Patch */
export async function applyPatch(game: Game, zip: Blob, onProgress?: (p: ZipProgress) => void): Promise<{ files: number; meta?: JgpMeta }> {
  const paths: string[] = [];
  let meta: JgpMeta | undefined;
  await extractArchive(
    zip as File,
    async (path, blob, mtime) => {
      await putFile(game.id, path, blob, mtime);
      paths.push(path);
      if (path.toLowerCase() === JGP_META_PATH) {
        try {
          meta = JSON.parse(await blob.text());
        } catch {
          meta = undefined;
        }
      }
      onProgress?.({ done: paths.length, total: paths.length, ratio: 0, current: path });
    },
    { onProgress: (p) => onProgress?.({ done: p.fileCount, total: p.fileCount, ratio: p.ratio, current: p.current }) },
  );
  const updated = { ...game };
  if (meta && (meta as JgpMeta).format === "joiplay-web-package") {
    const m = meta as JgpMeta;
    updated.name = m.name || updated.name;
    updated.version = m.gameVersion || updated.version;
    updated.type = m.type || updated.type;
    updated.execPath = m.execPath || updated.execPath;
    updated.icon = m.icon || updated.icon;
    if (m.description) updated.description = m.description;
  }
  updated.updatedAt = Date.now();
  await putGame(updated);
  return { files: paths.length, meta };
}

// ---------------- 백업 / 복원 ----------------

export interface BackupMeta {
  format: "joiplay-web-backup";
  version: 1;
  createdAt: number;
  settings: AppSettings;
  games: Omit<Game, "icon">[] & { icon?: string }[];
  includesFiles: boolean;
}

export async function exportBackup(
  games: Game[],
  settings: AppSettings,
  opts: { includeFiles: boolean; onProgress?: (p: ZipProgress) => void },
): Promise<Blob> {
  const meta: BackupMeta = {
    format: "joiplay-web-backup",
    version: 1,
    createdAt: Date.now(),
    settings,
    games: games.map((g) => ({ ...g })),
    includesFiles: opts.includeFiles,
  };
  async function* gen(): AsyncGenerator<ZipEntry> {
    yield { path: "backup.json", data: JSON.stringify(meta, null, 2) };
    if (!opts.includeFiles) return;
    for (const g of games) {
      const paths = await listPaths(g.id);
      let n = 0;
      for (const p of paths) {
        const rec = await getFile(g.id, p.path);
        if (rec) yield { path: `games/${g.id}/${p.path}`, data: rec.data };
        n++;
        if (n % 40 === 0) opts.onProgress?.({ done: n, total: paths.length, ratio: n / paths.length, current: g.name + " / " + p.path });
      }
    }
  }
  return buildZip(gen(), opts.onProgress);
}

export async function restoreBackup(file: Blob, opts: { mode: "merge" | "replace"; onProgress?: (p: ZipProgress) => void }): Promise<{ games: number; settings: boolean }> {
  let meta: BackupMeta | null = null;
  const filePaths: { gameId: string; path: string; blob: Blob }[] = [];
  await extractZipStream(file, async (path, blob, mtime) => {
    if (path.toLowerCase() === "backup.json") {
      try {
        meta = JSON.parse(await blob.text());
      } catch {
        meta = null;
      }
      return;
    }
    const m = path.match(/^games\/([^/]+)\/(.+)$/);
    if (m) filePaths.push({ gameId: m[1], path: m[2], blob });
    opts.onProgress?.({ done: 0, total: 0, ratio: 0, current: path });
  });
  if (!meta || (meta as BackupMeta).format !== "joiplay-web-backup") throw new Error("JoiPlay Web 백업 파일이 아닙니다.");
  const backup = meta as BackupMeta;
  if (opts.mode === "replace") {
    const existing = await listGames();
    for (const g of existing) await clearGameFiles(g.id);
  }
  const gamesMap = new Map<string, Game>();
  for (const g of backup.games) {
    gamesMap.set(g.id, { ...(g as Game), playCount: g.playCount ?? 0, updatedAt: g.updatedAt ?? g.addedAt });
  }
  for (const f of filePaths) {
    await putFile(f.gameId, f.path, f.blob);
  }
  for (const g of gamesMap.values()) {
    const usage = await gameUsage(g.id);
    await putGame({ ...g, ...usage });
  }
  const settings = mergeSettings(DEFAULT_SETTINGS, backup.settings as any);
  await saveSettings(settings);
  return { games: gamesMap.size, settings: true };
}
