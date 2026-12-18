import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  Download,
  File as FileIcon,
  FileArchive,
  FileCode2,
  FileImage,
  FileJson2,
  FileMusic,
  FileText,
  Folder,
  MoreVertical,
  Pencil,
  Trash2,
  Upload,
} from "lucide-react";
import { deleteFile, getFile, listPaths, putFile, renameFile } from "../../lib/db";
import { listDir, dirname, joinPath, normalizePath, formatBytes, basename, type DirEntry } from "../../lib/vfs";
import { IconButton, Dialog, MenuItem, Sheet } from "../common";
import { downloadBlob } from "../../lib/media";

export interface BrowseSource {
  listAll(): Promise<{ path: string; size: number; mtime: number }[]>;
  read(path: string): Promise<Blob | null>;
  remove(path: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  write(path: string, blob: Blob): Promise<void>;
}

export function idbSource(gameId: string): BrowseSource {
  return {
    listAll: () => listPaths(gameId),
    async read(p) {
      const r = await getFile(gameId, p);
      return r?.data ?? null;
    },
    remove: (p) => deleteFile(gameId, p),
    rename: (a, b) => renameFile(gameId, a, b),
    write: (p, blob) => putFile(gameId, p, blob),
  };
}

export function memorySource(entries: { path: string; file: Blob }[]): BrowseSource {
  const map = new Map(entries.map((e) => [normalizePath(e.path).toLowerCase(), e]));
  return {
    async listAll() {
      return [...map.values()].map((e) => ({ path: normalizePath(e.path), size: e.file.size, mtime: 0 }));
    },
    async read(p) {
      return map.get(normalizePath(p).toLowerCase())?.file ?? null;
    },
    async remove(p) {
      map.delete(normalizePath(p).toLowerCase());
    },
    async rename(a, b) {
      const e = map.get(normalizePath(a).toLowerCase());
      if (e) {
        map.delete(normalizePath(a).toLowerCase());
        map.set(normalizePath(b).toLowerCase(), { path: b, file: e.file });
      }
    },
    async write(p, blob) {
      map.set(normalizePath(p).toLowerCase(), { path: p, file: blob });
    },
  };
}

function fileIcon(name: string, isDir: boolean) {
  if (isDir) return <Folder size={18} />;
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico"].includes(ext)) return <FileImage size={18} />;
  if (["js", "mjs", "ts", "html", "htm", "css", "rpy", "rb", "xml", "fnt"].includes(ext)) return <FileCode2 size={18} />;
  if (["json", "ini", "rpgproject"].includes(ext)) return <FileJson2 size={18} />;
  if (["ogg", "m4a", "mp3", "wav", "opus"].includes(ext)) return <FileMusic size={18} />;
  if (["zip", "rar", "7z", "jgp", "tar", "gz"].includes(ext)) return <FileArchive size={18} />;
  if (["txt", "md", "log", "exe", "sh", "py"].includes(ext)) return <FileText size={18} />;
  return <FileIcon size={18} />;
}

function isText(name: string) {
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return ["txt", "md", "log", "json", "js", "mjs", "ts", "html", "htm", "css", "xml", "fnt", "ini", "sh", "py", "rpy", "rb", "csv", "yml", "yaml"].includes(ext);
}
function isImage(name: string) {
  return ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico"].includes(name.slice(name.lastIndexOf(".") + 1).toLowerCase());
}

export function FileBrowser({
  source,
  initialPath = "",
  title,
  onClose,
  pickMode,
  pickHint,
  onPick,
  editable = true,
  headerExtra,
}: {
  source: BrowseSource;
  initialPath?: string;
  title: React.ReactNode;
  onClose: () => void;
  pickMode?: boolean;
  pickHint?: string;
  onPick?: (path: string) => void;
  editable?: boolean;
  headerExtra?: React.ReactNode;
}) {
  const [path, setPath] = useState(normalizePath(initialPath));
  const [entries, setEntries] = useState<DirEntry[] | null>(null);
  const [selected, setSelected] = useState<DirEntry | null>(null);
  const [menuFor, setMenuFor] = useState<DirEntry | null>(null);
  const [preview, setPreview] = useState<{ entry: DirEntry; url?: string; text?: string; error?: string } | null>(null);
  const [renaming, setRenaming] = useState<DirEntry | null>(null);
  const [newName, setNewName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<DirEntry | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    setEntries(null);
    source.listAll().then((files) => alive && setEntries(listDir(files, path)));
    setSelected(null);
    return () => {
      alive = false;
    };
  }, [source, path, version]);

  const crumbs = useMemo(() => {
    const parts = path ? path.split("/") : [];
    return [{ name: "루트", path: "" }, ...parts.map((p, i) => ({ name: p, path: parts.slice(0, i + 1).join("/") }))];
  }, [path]);

  const open = (e: DirEntry) => {
    if (e.type === "dir") {
      setPath(e.path);
      return;
    }
    setSelected(e);
  };

  const doPreview = async (e: DirEntry) => {
    setMenuFor(null);
    if (isImage(e.name)) {
      const blob = await source.read(e.path);
      setPreview({ entry: e, url: blob ? URL.createObjectURL(blob) : undefined });
    } else if (isText(e.name)) {
      const blob = await source.read(e.path);
      let text = blob ? await blob.slice(0, 200_000).text() : "";
      if (text.length > 20000) text = text.slice(0, 20000) + "\n… (미리보기 20,000자 제한)";
      setPreview({ entry: e, text });
    } else {
      const blob = await source.read(e.path);
      if (!blob) return;
      if (blob.type === "application/json") setPreview({ entry: e, text: await blob.text() });
      else setPreview({ entry: e, error: "미리보기를 지원하지 않는 형식입니다." });
    }
  };

  const doDownload = async (e: DirEntry) => {
    setMenuFor(null);
    const blob = await source.read(e.path);
    if (blob) downloadBlob(blob, e.name);
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.type === "dir") {
      const all = await source.listAll();
      const prefix = confirmDelete.path + "/";
      for (const f of all) if (f.path.startsWith(prefix)) await source.remove(f.path);
    } else await source.remove(confirmDelete.path);
    setConfirmDelete(null);
    setVersion((v) => v + 1);
  };

  const doRename = async () => {
    if (!renaming || !newName.trim()) return;
    const target = joinPath(dirname(renaming.path), newName.trim());
    await source.rename(renaming.path, target);
    setRenaming(null);
    setVersion((v) => v + 1);
  };

  const doUpload = async (files: FileList | null) => {
    if (!files) return;
    for (const f of Array.from(files)) {
      await source.write(joinPath(path, f.name), f);
    }
    if (uploadRef.current) uploadRef.current.value = "";
    setVersion((v) => v + 1);
  };

  const accept = (e: DirEntry | null = selected) => {
    if (!pickMode || !e || !onPick) return;
    if (e.type === "dir") {
      setPath(e.path);
      return;
    }
    onPick(e.path);
  };

  const showExecOnly = !!pickMode;

  return (
    <Dialog
      title={title}
      icon={<Folder size={20} />}
      onClose={onClose}
      wide
      actions={
        <>
          {editable && (
            <>
              <input ref={uploadRef} type="file" multiple className="hidden-input" onChange={(e) => doUpload(e.target.files)} />
              <button type="button" className="text-btn ripple-host" onClick={() => uploadRef.current?.click()}>
                <Upload size={16} /> 업로드
              </button>
            </>
          )}
          {headerExtra}
          {pickMode ? (
            <button type="button" className="text-btn filled ripple-host" disabled={!selected} onClick={() => accept()}>
              선택
            </button>
          ) : (
            <button type="button" className="text-btn" onClick={onClose}>
              닫기
            </button>
          )}
        </>
      }
    >
      {pickMode && pickHint && <p style={{ margin: "0 0 10px", color: "var(--on-surface-variant)", fontSize: 13 }}>{pickHint}</p>}
      <div className="fb-bar">
        <IconButton small label="상위 폴더" disabled={!path} onClick={() => setPath(dirname(path))}>
          <ChevronLeft size={18} />
        </IconButton>
        <div className="fb-crumbs">
          {crumbs.map((c, i) => (
            <button type="button" key={c.path + i} className="fb-crumb ripple-host" onClick={() => setPath(c.path)}>
              {c.name}
            </button>
          ))}
        </div>
      </div>
      <div className="fb-list">
        {!entries && (
          <div style={{ padding: 30, textAlign: "center", color: "var(--on-surface-variant)" }}>불러오는 중…</div>
        )}
        {entries && !entries.length && <div style={{ padding: 30, textAlign: "center", color: "var(--on-surface-variant)" }}>빈 폴더</div>}
        {entries?.map((e) => {
          const dimmed = showExecOnly && e.type === "file" && !/\.(exe|sh|py|html?|swf)$/i.test(e.name);
          return (
            <div
              key={e.path}
              className={"fb-row ripple-host" + (e.type === "dir" ? " dir" : "")}
              style={{ cursor: "pointer", opacity: dimmed ? 0.5 : 1, background: selected?.path === e.path ? "var(--primary-container)" : undefined }}
              onClick={() => open(e)}
              onDoubleClick={() => pickMode && accept(e)}
            >
              <span className="fb-ic">{fileIcon(e.name, e.type === "dir")}</span>
              <span className="fb-name">{e.name}</span>
              <span className="fb-size">{e.type === "dir" ? `${e.fileCount ?? 0}개 · ${formatBytes(e.size)}` : formatBytes(e.size)}</span>
              {!pickMode && (
                <span className="fb-actions" onClick={(ev) => ev.stopPropagation()}>
                  <IconButton small label="파일 메뉴" onClick={() => setMenuFor(e)}>
                    <MoreVertical size={16} />
                  </IconButton>
                </span>
              )}
            </div>
          );
        })}
      </div>

      {menuFor && (
        <Sheet onClose={() => setMenuFor(null)} title={basename(menuFor.path)}>
          {menuFor.type === "file" && (
            <>
              <MenuItem icon={<FileText size={20} />} label="미리보기" onClick={() => doPreview(menuFor)} />
              <MenuItem icon={<Download size={20} />} label="다운로드" onClick={() => doDownload(menuFor)} />
              {pickMode && <MenuItem icon={<FileCode2 size={20} />} label="이 파일로 선택" onClick={() => accept(menuFor)} />}
            </>
          )}
          {editable && (
            <MenuItem
              icon={<Pencil size={20} />}
              label="이름 변경"
              onClick={() => {
                setRenaming(menuFor);
                setNewName(menuFor.name);
                setMenuFor(null);
              }}
            />
          )}
          {editable && <MenuItem danger icon={<Trash2 size={20} />} label="삭제" onClick={() => (setConfirmDelete(menuFor), setMenuFor(null))} />}
        </Sheet>
      )}

      {preview && (
        <Dialog title={preview.entry.name} onClose={() => setPreview(null)} wide>
          {preview.url && <img src={preview.url} alt="" style={{ maxWidth: "100%", borderRadius: 12, imageRendering: "pixelated" }} />}
          {preview.text !== undefined && (
            <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 12.5, maxHeight: "60dvh", overflow: "auto", background: "var(--surface-container)", padding: 12, borderRadius: 12 }}>
              {preview.text}
            </pre>
          )}
          {preview.error && <p>{preview.error}</p>}
        </Dialog>
      )}

      {renaming && (
        <Dialog
          title="이름 변경"
          onClose={() => setRenaming(null)}
          actions={
            <>
              <button type="button" className="text-btn" onClick={() => setRenaming(null)}>
                취소
              </button>
              <button type="button" className="text-btn filled" onClick={doRename}>
                저장
              </button>
            </>
          }
        >
          <label className="field">
            <span>새 이름</span>
            <input type="text" value={newName} autoFocus onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => (e.stopPropagation(), e.key === "Enter" && doRename())} />
          </label>
        </Dialog>
      )}

      {confirmDelete && (
        <Dialog
          title="삭제"
          icon={<Trash2 size={20} />}
          onClose={() => setConfirmDelete(null)}
          actions={
            <>
              <button type="button" className="text-btn" onClick={() => setConfirmDelete(null)}>
                취소
              </button>
              <button type="button" className="text-btn danger" onClick={doDelete}>
                삭제
              </button>
            </>
          }
        >
          <p>
            <b>{confirmDelete.path}</b>
            {confirmDelete.type === "dir" ? " 폴더와 그 안의 모든 파일을" : " 파일을"} 삭제할까요? 이 작업은 되돌릴 수 없습니다.
          </p>
        </Dialog>
      )}
    </Dialog>
  );
}
