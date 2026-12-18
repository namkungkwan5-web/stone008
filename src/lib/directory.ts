import { kvGet, kvSet } from "./db";
import { normalizePath } from "./vfs";
import type { FileSource } from "./detect";

export const DIRECTORY_HANDLE_PREFIX = "directory-handle:";

async function walk(handle: FileSystemDirectoryHandle, prefix = ""): Promise<string[]> {
  const out: string[] = [];
  for await (const [name, child] of (handle as FileSystemDirectoryHandle & { entries(): AsyncIterableIterator<[string, FileSystemHandle]> }).entries()) {
    const path = normalizePath(prefix ? `${prefix}/${name}` : name);
    if (child.kind === "file") out.push(path);
    else out.push(...(await walk(child as FileSystemDirectoryHandle, path)));
  }
  return out;
}

async function fileAt(root: FileSystemDirectoryHandle, path: string): Promise<File | null> {
  let current = root;
  const parts = normalizePath(path).split("/").filter(Boolean);
  const name = parts.pop();
  if (!name) return null;
  for (const part of parts) {
    current = await current.getDirectoryHandle(part);
  }
  const file = await current.getFileHandle(name);
  return file.getFile();
}

export class DirectorySource implements FileSource {
  private paths: string[] | null = null;
  constructor(readonly handle: FileSystemDirectoryHandle) {}

  async list() {
    if (!this.paths) this.paths = await walk(this.handle);
    return [...this.paths];
  }

  async exists(path: string) {
    try {
      return !!(await fileAt(this.handle, path));
    } catch {
      return false;
    }
  }

  async text(path: string) {
    try {
      const f = await fileAt(this.handle, path);
      return f ? f.slice(0, 64 * 1024 * 1024).text() : null;
    } catch {
      return null;
    }
  }

  async blob(path: string) {
    try {
      return await fileAt(this.handle, path);
    } catch {
      return null;
    }
  }
}

export async function saveDirectoryHandle(gameId: string, handle: FileSystemDirectoryHandle) {
  await kvSet(`${DIRECTORY_HANDLE_PREFIX}${gameId}`, handle);
}

export async function loadDirectoryHandle(gameId: string) {
  return kvGet<FileSystemDirectoryHandle>(`${DIRECTORY_HANDLE_PREFIX}${gameId}`);
}

export async function removeDirectoryHandle(gameId: string) {
  // IndexedDB의 kv 스토어에는 삭제 API가 없으므로 무효화 표식을 저장한다.
  await kvSet(`${DIRECTORY_HANDLE_PREFIX}${gameId}`, null);
}

export async function verifyDirectoryPermission(handle: FileSystemDirectoryHandle) {
  const options = { mode: "read" as const };
  const h = handle as FileSystemDirectoryHandle & {
    queryPermission(options?: { mode?: "read" | "readwrite" }): Promise<PermissionState>;
    requestPermission(options?: { mode?: "read" | "readwrite" }): Promise<PermissionState>;
  };
  if ((await h.queryPermission(options)) === "granted") return true;
  return (await h.requestPermission(options)) === "granted";
}
