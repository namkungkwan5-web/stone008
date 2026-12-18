import { AsyncUnzipInflate, Unzip, UnzipPassThrough } from "fflate";
import { isJunkPath, normalizePath } from "./vfs";

export type ArchiveKind = "zip" | "rar" | "7z" | "tar" | "gzip" | "unknown";

export interface ExtractProgress {
  phase: "reading" | "extracting" | "saving";
  /** 0..1 */
  ratio: number;
  fileCount: number;
  current: string;
}

export class PasswordRequiredError extends Error {
  constructor() {
    super("PASSWORD_REQUIRED");
  }
}

export type SaveFn = (path: string, blob: Blob, mtime?: number) => Promise<void>;

export function sniffArchive(head: Uint8Array): ArchiveKind {
  const b = (i: number) => head[i] ?? -1;
  if (b(0) === 0x50 && b(1) === 0x4b && (b(2) === 3 || b(2) === 5) && (b(3) === 4 || b(3) === 6)) return "zip";
  if (b(0) === 0x52 && b(1) === 0x61 && b(2) === 0x72 && b(3) === 0x21 && b(4) === 0x1a && b(5) === 0x07) return "rar";
  if (b(0) === 0x37 && b(1) === 0x7a && b(2) === 0xbc && b(3) === 0xaf && b(4) === 0x27 && b(5) === 0x1c) return "7z";
  if (b(0) === 0x1f && b(1) === 0x8b) return "gzip";
  if (head.length > 262 && head[257] === 0x75 && head[258] === 0x73 && head[259] === 0x74 && head[260] === 0x61 && head[261] === 0x72) return "tar";
  return "unknown";
}

/** EOCD 위치 찾기 (버퍼 끝에서 역방향 탐색) */
export function findEocd(data: Uint8Array): number {
  for (let i = data.length - 22; i >= 0; i--) {
    if (data[i] === 0x50 && data[i + 1] === 0x4b && data[i + 2] === 0x05 && data[i + 3] === 0x06) return i;
  }
  return -1;
}

/** 중앙 디렉터리 엔트리를 스캔해 암호화(전통/AES) 여부 확인 */
export function centralDirEncrypted(cd: Uint8Array): boolean {
  const dv = new DataView(cd.buffer, cd.byteOffset, cd.byteLength);
  let off = 0;
  while (off + 46 <= cd.length && dv.getUint32(off, true) === 0x02014b50) {
    const flags = dv.getUint16(off + 8, true);
    if (flags & 0x1) return true;
    const nameLen = dv.getUint16(off + 28, true);
    const extraLen = dv.getUint16(off + 30, true);
    const commentLen = dv.getUint16(off + 32, true);
    off += 46 + nameLen + extraLen + commentLen;
  }
  return false;
}

/** Blob의 끝부분과 중앙 디렉터리만 읽어 암호화 여부 판별 (대용량 파일 대응) */
export async function zipIsEncrypted(file: Blob): Promise<boolean> {
  const tailLen = Math.min(file.size, 65557 + 22);
  const tailStart = file.size - tailLen;
  const tail = new Uint8Array(await file.slice(tailStart).arrayBuffer());
  const eocd = findEocd(tail);
  if (eocd < 0) return false;
  const dv = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let cdSize = dv.getUint32(eocd + 12, true);
  let cdOffset = dv.getUint32(eocd + 16, true);
  if (cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    // ZIP64
    const z64 = eocd - 20;
    if (z64 >= 0 && dv.getUint32(z64, true) === 0x07064b50) {
      const z64off = Number(dv.getBigUint64(z64 + 8, true));
      const rec = new Uint8Array(await file.slice(z64off, z64off + 56).arrayBuffer());
      const rdv = new DataView(rec.buffer);
      cdSize = Number(rdv.getBigUint64(40, true));
      cdOffset = Number(rdv.getBigUint64(48, true));
    }
  }
  const maxScan = 8 * 1024 * 1024;
  const size = Math.min(cdSize, maxScan);
  if (!size) return false;
  if (cdOffset < tailStart) {
    const cd = new Uint8Array(await file.slice(cdOffset, cdOffset + size).arrayBuffer());
    return centralDirEncrypted(cd);
  }
  return centralDirEncrypted(tail.subarray(cdOffset - tailStart, cdOffset - tailStart + size));
}

/** latin1로 읽힌 ZIP 이름 바이트를 UTF-8 → CP949 순으로 디코드 */
export function decodeName(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder("euc-kr").decode(bytes);
    } catch {
      return new TextDecoder("utf-8").decode(bytes);
    }
  }
}

/** ZIP 스트리밍 해제 (저메모리). 암호화 ZIP은 지원하지 않음 */
export async function extractZipStream(file: Blob, save: SaveFn, onProgress?: (p: ExtractProgress) => void): Promise<number> {
  let errors: unknown[] = [];
  let fileCount = 0;
  let queue: { path: string; blob: Blob; mtime?: number }[] = [];
  let queueBytes = 0;
  let active = 0;
  let finished = false;
  let resolveDone: () => void;
  const donePromise = new Promise<void>((r) => (resolveDone = r));
  let flushChain: Promise<void> = Promise.resolve();
  const flush = () => {
    if (!queue.length) return flushChain;
    const batch = queue.splice(0, queue.length);
    queueBytes = 0;
    flushChain = flushChain.then(async () => {
      for (const e of batch) await save(e.path, e.blob, e.mtime);
    });
    return flushChain;
  };
  const checkDone = () => {
    if (finished && active === 0) resolveDone();
  };

  const unzipper = new Unzip();
  unzipper.register(UnzipPassThrough);
  unzipper.register(AsyncUnzipInflate);
  unzipper.onfile = (f) => {
    let name: string;
    try {
      // fflate는 이름을 latin1로 읽으므로 원본 바이트를 재해석 (UTF-8/CP949)
      const raw = (f as any).name as string;
      name = decodeName(Uint8Array.from(raw, (c) => c.charCodeAt(0) & 0xff));
    } catch {
      name = f.name;
    }
    const path = normalizePath(name);
    if (!path || path.endsWith("/") || isJunkPath(path)) {
      try {
        f.start();
      } catch {
        /* ignore */
      }
      return;
    }
    const chunks: Uint8Array[] = [];
    active++;
    f.ondata = (err, chunk, final) => {
      if (err) {
        errors.push(err);
        active--;
        checkDone();
        return;
      }
      if (chunk && chunk.length) chunks.push(chunk);
      if (final) {
        fileCount++;
        const blob = new Blob(chunks as BlobPart[]);
        queue.push({ path, blob, mtime: f.mtime instanceof Date ? f.mtime.getTime() : undefined });
        queueBytes += blob.size;
        active--;
        onProgress?.({ phase: "extracting", ratio: 0, fileCount, current: path });
        checkDone();
      }
    };
    try {
      f.start();
    } catch (e) {
      errors.push(e);
      active--;
    }
  };

  const reader = (file.stream() as unknown as ReadableStream<Uint8Array>).getReader();
  let read = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    read += value.byteLength;
    unzipper.push(value, false);
    onProgress?.({ phase: "reading", ratio: read / Math.max(1, file.size), fileCount, current: "" });
    if (queueBytes > 96 * 1024 * 1024 || queue.length > 256) {
      onProgress?.({ phase: "saving", ratio: read / Math.max(1, file.size), fileCount, current: "" });
      await flush();
    }
  }
  unzipper.push(new Uint8Array(0), true);
  finished = true;
  checkDone();
  // 모든 ondata final 콜백 대기 (타임아웃 보호)
  await Promise.race([donePromise, new Promise((r) => setTimeout(r, 10 * 60_000))]);
  await flush();
  if (errors.length && fileCount === 0) throw errors[0];
  return fileCount;
}

// ---- libarchive.js (RAR / 7Z / TAR / 암호 ZIP) ----

let archiveMod: typeof import("libarchive.js") | null = null;
async function loadLibarchive() {
  if (!archiveMod) {
    archiveMod = await import("libarchive.js");
    archiveMod.Archive.init({
      getWorker: () =>
        new Worker(new URL("/libarchive/worker-bundle.js", window.location.origin), {
          type: "module",
          name: "libarchive",
        }),
    } as any);
  }
  return archiveMod;
}

export async function extractWithLibarchive(file: Blob, save: SaveFn, opts: { password?: string; onProgress?: (p: ExtractProgress) => void } = {}): Promise<number> {
  const { Archive } = await loadLibarchive();
  opts.onProgress?.({ phase: "reading", ratio: 0, fileCount: 0, current: "" });
  const archive = await Archive.open(file as File);
  try {
    if (await archive.hasEncryptedData()) {
      if (!opts.password) throw new PasswordRequiredError();
      await archive.usePassword(opts.password);
    }
    const entries = (await archive.getFilesArray()) as { file: File; path: string }[];
    let count = 0;
    for (const entry of entries) {
      const path = normalizePath(`${entry.path}/${entry.file.name}`);
      if (!path || isJunkPath(path)) continue;
      count++;
      opts.onProgress?.({ phase: "extracting", ratio: count / entries.length, fileCount: count, current: path });
      await save(path, entry.file, entry.file.lastModified);
    }
    return count;
  } finally {
    await archive.close().catch(() => {});
  }
}

export interface ExtractOptions {
  password?: string;
  onProgress?: (p: ExtractProgress) => void;
}

/** 형식 자동 판별 후 해제 */
export async function extractArchive(file: File, save: SaveFn, opts: ExtractOptions = {}): Promise<number> {
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const kind = sniffArchive(head);
  if (kind === "zip") {
    const encrypted = await zipIsEncrypted(file);
    if (!encrypted) {
      try {
        return await extractZipStream(file, save, opts.onProgress);
      } catch (e) {
        if (String((e as Error)?.message ?? e).toLowerCase().includes("encrypt")) {
          return await extractWithLibarchive(file, save, opts);
        }
        // fflate가 처리하지 못하는 ZIP(특수 압축 등)은 libarchive로
        return await extractWithLibarchive(file, save, opts);
      }
    }
    return await extractWithLibarchive(file, save, opts);
  }
  if (kind === "unknown") {
    // 확장자만 믿고 시도
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!["zip", "rar", "7z", "tar", "tgz", "gz"].includes(ext ?? "")) {
      throw new Error("지원하지 않는 압축 형식입니다. (ZIP, RAR, 7Z, TAR)");
    }
  }
  return await extractWithLibarchive(file, save, opts);
}
