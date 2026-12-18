/** 평탄한 경로 목록 위의 가상 디렉터리 유틸 */

export function normalizePath(p: string): string {
  const parts: string[] = [];
  for (const seg of p.replace(/\\/g, "/").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join("/");
}

export function dirname(p: string): string {
  const n = normalizePath(p);
  const i = n.lastIndexOf("/");
  return i < 0 ? "" : n.slice(0, i);
}

export function basename(p: string): string {
  const n = normalizePath(p);
  return n.slice(n.lastIndexOf("/") + 1);
}

export function extname(p: string): string {
  const b = basename(p);
  const i = b.lastIndexOf(".");
  return i <= 0 ? "" : b.slice(i).toLowerCase();
}

export function joinPath(...parts: string[]): string {
  return normalizePath(parts.filter(Boolean).join("/"));
}

export function isJunkPath(p: string): boolean {
  const lower = p.toLowerCase();
  return (
    lower.startsWith("__macosx/") ||
    lower.includes("/__macosx/") ||
    lower.endsWith("/.ds_store") ||
    lower === ".ds_store" ||
    lower.endsWith("thumbs.db") ||
    lower.endsWith("/thumbs.db") ||
    lower.endsWith("desktop.ini") ||
    lower.includes("/.git/") ||
    lower.endsWith("/.git")
  );
}

/**
 * 여러 파일이 공통으로 갖는 최상위 폴더를 반환.
 * 예: ["MyGame/www/index.html", "MyGame/Game.exe"] → "MyGame"
 */
export function commonRoot(paths: string[]): string {
  const firstSegs = new Set(paths.map((p) => normalizePath(p).split("/")[0]));
  if (firstSegs.size === 1) {
    const root = [...firstSegs][0];
    // 최상위에 파일이 하나라도 직접 있으면 폴더가 아님
    const hasTopFile = paths.some((p) => normalizePath(p) === root);
    if (!hasTopFile && paths.some((p) => normalizePath(p).startsWith(root + "/"))) return root;
  }
  return "";
}

export function stripRoot(paths: string[], root: string): string[] {
  if (!root) return paths.map(normalizePath);
  const prefix = root + "/";
  return paths.map(normalizePath).filter((p) => p.startsWith(prefix)).map((p) => p.slice(prefix.length));
}

export interface DirEntry {
  name: string;
  path: string;
  type: "dir" | "file";
  size: number;
  mtime: number;
  fileCount?: number;
}

/** 경로 목록으로부터 dir 디렉터리의 바로 아래 항목 목록 생성 */
export function listDir(
  files: { path: string; size: number; mtime: number }[],
  dir: string,
): DirEntry[] {
  const d = normalizePath(dir);
  const prefix = d ? d + "/" : "";
  const dirs = new Map<string, DirEntry>();
  const out: DirEntry[] = [];
  for (const f of files) {
    const p = normalizePath(f.path);
    if (!p.startsWith(prefix)) continue;
    const rest = p.slice(prefix.length);
    const slash = rest.indexOf("/");
    if (slash >= 0) {
      const name = rest.slice(0, slash);
      let e = dirs.get(name);
      if (!e) {
        e = { name, path: joinPath(d, name), type: "dir", size: 0, mtime: 0, fileCount: 0 };
        dirs.set(name, e);
        out.push(e);
      }
      e.size += f.size;
      e.fileCount = (e.fileCount ?? 0) + 1;
      e.mtime = Math.max(e.mtime, f.mtime);
    } else if (rest) {
      out.push({ name: rest, path: p, type: "file", size: f.size, mtime: f.mtime });
    }
  }
  out.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, "ko", { numeric: true }) : a.type === "dir" ? -1 : 1));
  return out;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
}
