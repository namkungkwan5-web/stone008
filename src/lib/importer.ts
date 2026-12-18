import { clearGameFiles, deleteFile, gameUsage, getFile, hasFile, putFile, putFiles, putGame, readJSON, rebaseGameFiles } from "./db";
import { detectGame, type Detection, type FileSource } from "./detect";
import { extractArchive, type ExtractProgress } from "./archive";
import { makeIconDataUrl, placeholderIcon } from "./media";
import { isJunkPath, joinPath, normalizePath } from "./vfs";
import type { Game, GameType } from "./types";
import { DirectorySource, saveDirectoryHandle } from "./directory";

export const JGP_META_PATH = ".joiplay/package.json";

export interface JgpMeta {
  format: "joiplay-web-package";
  version: 1;
  packageId?: string;
  name: string;
  gameVersion?: string;
  type: GameType;
  execPath: string;
  baseDir?: string;
  icon?: string;
  description?: string;
}

export function newGameId(): string {
  const r = new Uint8Array(6);
  crypto.getRandomValues(r);
  return "g" + Array.from(r, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 8);
}

class IdbSource implements FileSource {
  private paths: string[] | null = null;
  constructor(private gameId: string) {}
  async list() {
    if (!this.paths) {
      const { listPaths } = await import("./db");
      this.paths = (await listPaths(this.gameId)).map((f) => f.path);
    }
    return this.paths;
  }
  async exists(path: string) {
    return hasFile(this.gameId, normalizePath(path));
  }
  async text(path: string) {
    const f = await getFile(this.gameId, normalizePath(path));
    if (!f) return null;
    const head = await f.data.slice(0, 64 * 1024 * 1024).arrayBuffer();
    return new TextDecoder("utf-8").decode(head);
  }
  invalidate() {
    this.paths = null;
  }
}

/** 폴더 선택(webkitdirectory) 파일 목록 → 경로 정리 */
export function filesFromFolderList(list: FileList | File[]): { path: string; file: File }[] {
  const out: { path: string; file: File }[] = [];
  for (const f of Array.from(list)) {
    const rel = normalizePath((f as any).webkitRelativePath || f.name);
    if (!rel || isJunkPath(rel)) continue;
    out.push({ path: rel, file: f });
  }
  return out;
}

/** 메모리 기반 파일 소스 (경로 목록 유지) */
export class FolderSource implements FileSource {
  private map = new Map<string, Blob>();
  readonly paths: string[];
  constructor(entries: { path: string; file: Blob }[]) {
    for (const e of entries) this.map.set(normalizePath(e.path).toLowerCase(), e.file);
    this.paths = entries.map((e) => normalizePath(e.path));
  }
  list() {
    return Promise.resolve([...this.paths]);
  }
  exists(path: string) {
    return Promise.resolve(this.map.has(normalizePath(path).toLowerCase()));
  }
  async text(path: string) {
    const f = this.map.get(normalizePath(path).toLowerCase());
    if (!f) return null;
    return await f.slice(0, 64 * 1024 * 1024).text();
  }
  blob(path: string) {
    return this.map.get(normalizePath(path).toLowerCase());
  }
}

/** 폴더 경로를 게임 루트 기준 상대 경로로 바꿈 (공통 폴더 제거) */
export function rebaseEntries(entries: { path: string; file: Blob }[], root: string) {
  if (!root) return entries.map((e) => ({ path: normalizePath(e.path), file: e.file }));
  const prefix = normalizePath(root).toLowerCase() + "/";
  return entries
    .filter((e) => normalizePath(e.path).toLowerCase().startsWith(prefix))
    .map((e) => ({ path: normalizePath(e.path).slice(prefix.length), file: e.file }));
}

export async function iconFromBlob(blob: Blob | undefined): Promise<string | undefined> {
  if (!blob) return undefined;
  return (await makeIconDataUrl(blob)) ?? undefined;
}

export interface ImportOptions {
  password?: string;
  onProgress?: (p: ExtractProgress) => void;
  name?: string;
}

export class PasswordRequired extends Error {
  constructor(public kind: "archive" | "jgp" = "archive") {
    super("PASSWORD_REQUIRED");
  }
}

/** 압축 파일을 해제해 게임 라이브러리에 추가 (JoiPlay "Import Archive File") */
export async function importArchive(file: File, opts: ImportOptions = {}): Promise<Game> {
  const gameId = newGameId();
  try {
    await extractArchive(
      file,
      async (path, blob, mtime) => {
        await putFile(gameId, path, blob, mtime);
      },
      opts,
    );
    const src = new IdbSource(gameId);
    const paths = await src.list();
    if (!paths.length) throw new Error("압축 파일에 파일이 없습니다.");

    let meta: JgpMeta | null = null;
    try {
      const m = await readJSON<JgpMeta>(gameId, JGP_META_PATH);
      if (m && m.format === "joiplay-web-package") meta = m;
    } catch {
      meta = null;
    }

    const det = await detectGame(src, opts.name ?? file.name);
    // 압축 안에 "MyGame/..." 같은 공통 폴더가 있으면 게임 루트로 올림
    if (det.strippedRoot) {
      await rebaseGameFiles(gameId, det.strippedRoot);
      src.invalidate();
    }
    const base: Detection = {
      ...det,
      type: meta?.type ?? det.type,
      execPath: meta?.execPath ?? det.execPath,
      baseDir: meta?.baseDir ?? (det.strippedRoot ? "" : det.baseDir),
      name: meta?.name ?? (opts.name ? opts.name : det.name),
      version: meta?.gameVersion ?? det.version,
    };

    let icon: string | undefined = meta?.icon;
    if (!icon && det.iconPath) {
      const iconRec = await getFile(gameId, det.iconPath);
      if (iconRec) icon = await iconFromBlob(iconRec.data);
    }

    if (meta) {
      // JGP 메타 파일은 게임 폴더에서 제거
      const leftovers = (await src.list()).filter((p) => p.startsWith(".joiplay/"));
      for (const p of leftovers) await deleteFile(gameId, p);
    }

    const usage = await gameUsage(gameId);
    const now = Date.now();
    const game: Game = {
      id: gameId,
      packageId: meta?.packageId ?? gameId,
      name: base.name || "Game",
      version: base.version || "",
      type: base.type,
      execPath: base.execPath,
      baseDir: base.baseDir,
      icon: icon ?? placeholderIcon(base.name || "G", base.type),
      description: meta?.description,
      addedAt: now,
      updatedAt: now,
      playCount: 0,
      totalSize: usage.totalSize,
      fileCount: usage.fileCount,
    };
    await putGame(game);
    return game;
  } catch (e) {
    await clearGameFiles(gameId).catch(() => {});
    throw e;
  }
}

/** 감지된 실행 파일 목록 (Add Game 단계 1) */
export async function findExecutables(src: FileSource): Promise<string[]> {
  const paths = await src.list();
  const exts = [".exe", ".sh", ".py", ".html", ".htm", ".swf"];
  return paths
    .map(normalizePath)
    .filter((p) => exts.includes(p.slice(p.lastIndexOf(".")).toLowerCase()))
    .filter((p) => !p.toLowerCase().includes("_commonredist") && !p.toLowerCase().includes("/__redist"))
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
}

/** 폴더를 게임으로 추가 (JoiPlay "Add Game") */
export async function importFolder(
  entries: { path: string; file: Blob }[],
  opts: { execPath?: string; name: string; version: string; type?: GameType; icon?: string; root?: string; directoryHandle?: FileSystemDirectoryHandle },
): Promise<Game> {
  const gameId = newGameId();
  const rebased = rebaseEntries(entries, opts.root ?? "");
  if (!rebased.length && !opts.directoryHandle) throw new Error("게임 폴더에 파일이 없습니다.");
  try {
    if (!opts.directoryHandle) {
      for (let i = 0; i < rebased.length; i += 80) {
        await putFiles(gameId, rebased.slice(i, i + 80).map((e) => ({ path: e.path, data: e.file })));
      }
    }
    const src = opts.directoryHandle ? new DirectorySource(opts.directoryHandle) : new IdbSource(gameId);
    let type = opts.type;
    let execPath = opts.execPath ? normalizePath(opts.execPath).toLowerCase() : "";
    let autoIcon: string | undefined;
    if (!type || !execPath) {
      const det = await detectGame(src, opts.name);
      type = type ?? det.type;
      execPath = execPath || det.execPath.toLowerCase();
      if (det.iconPath) {
        const rec = opts.directoryHandle ? await new DirectorySource(opts.directoryHandle).blob(det.iconPath) : (await getFile(gameId, det.iconPath))?.data;
        if (rec) autoIcon = await iconFromBlob(rec);
      }
    }
    const realExec = (await src.list()).find((p) => p.toLowerCase() === execPath) ?? opts.execPath ?? "";
    const paths = await src.list();
    const usage = opts.directoryHandle ? { totalSize: 0, fileCount: paths.length } : await gameUsage(gameId);
    const now = Date.now();
    const game: Game = {
      id: gameId,
      packageId: gameId,
      name: opts.name || "Game",
      version: opts.version || "",
      type,
      execPath: realExec,
      baseDir: "",
      icon: opts.icon ?? autoIcon ?? placeholderIcon(opts.name || "G", type),
      addedAt: now,
      updatedAt: now,
      playCount: 0,
      totalSize: usage.totalSize,
      fileCount: usage.fileCount,
      storageMode: opts.directoryHandle ? "directory" : "indexeddb",
    };
    if (opts.directoryHandle) await saveDirectoryHandle(gameId, opts.directoryHandle);
    await putGame(game);
    return game;
  } catch (e) {
    if (!opts.directoryHandle) await clearGameFiles(gameId).catch(() => {});
    throw e;
  }
}

export { joinPath };
