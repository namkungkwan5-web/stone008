import { useEffect, useMemo, useRef, useState } from "react";
import { Archive, CheckCircle2, FileCode2, FolderOpen, ImagePlus, PackageOpen, ShieldAlert, Wand2 } from "lucide-react";
import { useApp } from "../../state/store";
import { Dialog, Field, Progress } from "../common";
import { detectGame } from "../../lib/detect";
import { findExecutables, FolderSource, filesFromFolderList, iconFromBlob, importArchive, importFolder, PasswordRequired } from "../../lib/importer";
import { PasswordRequiredError, zipIsEncrypted, type ExtractProgress } from "../../lib/archive";
import { applyPatch } from "../../lib/jgp";
import { makeIconDataUrl, placeholderIcon, safeFileName } from "../../lib/media";
import { GAME_TYPES, gameTypeInfo, type GameType } from "../../lib/types";
import { formatBytes } from "../../lib/vfs";
import { FileBrowser, idbSource } from "../filebrowser/FileBrowser";
import { DirectorySource, verifyDirectoryPermission } from "../../lib/directory";

type Entries = { path: string; file: Blob }[];

function StepBar({ step, total }: { step: number; total: number }) {
  return (
    <div className="steps" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={"st" + (i <= step ? " on" : "")} />
      ))}
    </div>
  );
}

function ProgressView({ title, progress }: { title: string; progress: ExtractProgress | null }) {
  return (
    <div>
      <p style={{ marginTop: 0 }}>
        {title} <b>{progress ? Math.round(progress.ratio * 100) : 0}%</b>
      </p>
      <Progress value={progress?.ratio ?? 0} />
      <p style={{ fontSize: 12.5, color: "var(--on-surface-variant)", wordBreak: "break-all", minHeight: 18 }}>{progress?.current}</p>
      <p className="notice info" style={{ marginTop: 12 }}>
        <span className="n-ic">
          <Wand2 size={18} />
        </span>
        <span>파일은 이 브라우저의 IndexedDB에 저장됩니다. 창을 닫지 마세요. 용량이 큰 게임은 수 분이 걸릴 수 있습니다.</span>
      </p>
    </div>
  );
}

/** 이름·버전·타입·실행 파일·아이콘 편집 (추가/가져오기/편집 공용) */
export function MetaEditor({
  name,
  setName,
  version,
  setVersion,
  type,
  setType,
  execPath,
  setExecPath,
  execOptions,
  icon,
  setIcon,
  onBrowseExec,
}: {
  name: string;
  setName: (v: string) => void;
  version: string;
  setVersion: (v: string) => void;
  type?: GameType;
  setType?: (v: GameType) => void;
  execPath?: string;
  setExecPath?: (v: string) => void;
  execOptions?: string[];
  icon?: string;
  setIcon?: (v: string | undefined) => void;
  onBrowseExec?: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <label className="field">
        <span>게임 이름 *</span>
        <input type="text" value={name} autoFocus={!execOptions} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      </label>
      <label className="field">
        <span>버전</span>
        <input type="text" value={version} placeholder="예: 1.0.0" onChange={(e) => setVersion(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      </label>
      {setType && (
        <label className="field">
          <span>게임 타입</span>
          <select value={type} onChange={(e) => setType(e.target.value as GameType)}>
            {GAME_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
                {t.runnable ? "" : " (웹 미지원)"}
              </option>
            ))}
          </select>
          {type && gameTypeInfo(type).hint && (
            <small style={{ color: gameTypeInfo(type).execution === "native" ? "var(--error)" : "var(--primary)", fontSize: 12 }}>
              {gameTypeInfo(type).hint}
            </small>
          )}
        </label>
      )}
      {setExecPath && (
        <div className="field">
          <span>실행 파일</span>
          {execOptions && execOptions.length > 0 ? (
            <div className="option-list" style={{ maxHeight: 200 }}>
              {execOptions.map((p) => (
                <button
                  type="button"
                  key={p}
                  className={"option-row ripple-host" + (execPath?.toLowerCase() === p.toLowerCase() ? " selected" : "")}
                  onClick={() => setExecPath(p)}
                >
                  <FileCode2 size={18} />
                  <span className="or-name">
                    <span>{p}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div style={{ display: "flex", gap: 8 }}>
              <input type="text" value={execPath ?? ""} placeholder="index.html, game.exe …" onChange={(e) => setExecPath(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
              {onBrowseExec && (
                <button type="button" className="text-btn outline" onClick={onBrowseExec}>
                  찾아보기
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {setIcon && (
        <div className="field">
          <span>아이콘</span>
          <div className="icon-picker">
            <div className="preview">
              <img src={icon ?? placeholderIcon(name || "G", type ?? "html")} alt="" />
            </div>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden-input"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const url = await makeIconDataUrl(f);
                  if (url) setIcon(url);
                  e.target.value = "";
                }}
              />
              <button type="button" className="text-btn outline" onClick={() => fileRef.current?.click()}>
                <ImagePlus size={16} /> 이미지 선택
              </button>
              <button type="button" className="text-btn" onClick={() => setIcon(undefined)}>
                기본 아이콘 사용
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ---------------- Add Game (폴더) ----------------

export function AddGameDialog() {
  const closeDialog = useApp((s) => s.closeDialog);
  const addGame = useApp((s) => s.addGame);
  const notify = useApp((s) => s.notify);
  const launch = useApp((s) => s.launch);
  const dirRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(0);
  const [entries, setEntries] = useState<Entries | null>(null);
  const [linkedHandle, setLinkedHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [folderName, setFolderName] = useState("");
  const [execs, setExecs] = useState<string[]>([]);
  const [type, setType] = useState<GameType>("html");
  const [execPath, setExecPath] = useState("");
  const [name, setName] = useState("");
  const [version, setVersion] = useState("");
  const [icon, setIcon] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [browseExec, setBrowseExec] = useState(false);
  const [error, setError] = useState("");

  const loadEntries = async (list: File[]) => {
    setError("");
    const ents = filesFromFolderList(list);
    if (!ents.length) {
      setError("폴더가 비어 있습니다.");
      return;
    }
    setBusy(true);
    try {
      const src = new FolderSource(ents);
      const det = await detectGame(src);
      const ex = await findExecutables(src);
      const root = det.strippedRoot ?? "";
      const rel = (p: string) => (root && p.toLowerCase().startsWith(root.toLowerCase() + "/") ? p.slice(root.length + 1) : p);
      setEntries(ents.map((e) => ({ path: rel(e.path), file: e.file })));
      const relPaths = ents.map((e) => ({ path: rel(e.path), size: e.file.size, mtime: 0 }));
      const first = relPaths[0] ? relPaths[0].path.split("/")[0] : "Game";
      const webkit = (ents[0].file as File & { webkitRelativePath?: string }).webkitRelativePath;
      setFolderName(webkit ? webkit.split("/")[0] : first || "Game");
      setExecs([...new Set([rel(det.execPath), ...ex.map(rel)])]);
      setType(det.type);
      setExecPath(rel(det.execPath));
      setName(det.name || "");
      setVersion(det.version || "");
      if (det.iconPath) {
        const b = src.blob(rel(det.iconPath));
        setIcon(await iconFromBlob(b));
      } else setIcon(undefined);
      setStep(1);
    } catch (e) {
      setError(String((e as Error).message || e));
    } finally {
      setBusy(false);
    }
  };

  const connectDirectory = async () => {
    const picker = (window as Window & { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
    if (!picker) {
      setError("이 브라우저는 직접 폴더 연결을 지원하지 않습니다. Chrome/Edge에서 사용하세요.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const handle = await picker();
      if (!(await verifyDirectoryPermission(handle))) throw new Error("게임 폴더 접근 권한이 필요합니다.");
      const src = new DirectorySource(handle);
      const det = await detectGame(src, handle.name);
      const ex = await findExecutables(src);
      setEntries(null);
      setLinkedHandle(handle);
      setFolderName(handle.name);
      setExecs([...new Set([det.execPath, ...ex])]);
      setType(det.type);
      setExecPath(det.execPath);
      setName(det.name || handle.name);
      setVersion(det.version || "");
      setIcon(det.iconPath ? await iconFromBlob((await src.blob(det.iconPath)) ?? undefined) : undefined);
      setStep(1);
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") setError(String((e as Error).message || e));
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    if ((!entries && !linkedHandle) || !name.trim()) return;
    setBusy(true);
    try {
      const game = await importFolder(entries ?? [], {
        name: name.trim(),
        version: version.trim(),
        type,
        execPath,
        icon,
        directoryHandle: linkedHandle ?? undefined,
      });
      addGame(game);
      closeDialog();
      notify(`${game.name} 게임을 추가했습니다.`, { label: "실행", run: () => useApp.getState().launch(game) });
      void launch;
    } catch (e) {
      setError(String((e as Error).message || e));
      setBusy(false);
    }
  };

  const preferredExecs = useMemo(() => {
    const score = (p: string) => {
      const lc = p.toLowerCase();
      const isExe = /\.exe$/.test(lc);
      const isHtml = /\.(html?|xhtml)$/.test(lc);
      const isIndex = /(^|\/)index\.html?$/.test(lc);
      if (type === "rpgm_mv" || type === "rpgm_mz") return isIndex ? 0 : isHtml ? 1 : isExe ? 20 : 10;
      if (type === "rpgm_xp" || type === "rpgm_vx" || type === "rpgm_vxace") {
        const isRgssData = /(^|\/)(data\/system\.(rxdata|rvdata|rvdata2)|game\.rgss3a|game\.rgssad)$/.test(lc);
        return isRgssData ? 0 : isExe ? 20 : 10;
      }
      if (type === "flash") return /\.swf$/.test(lc) ? 0 : isExe ? 20 : 10;
      if (type === "html" || type === "tyrano" || type === "construct") return isIndex ? 0 : isHtml ? 1 : isExe ? 20 : 10;
      return isExe ? 20 : 0;
    };
    return [...execs].sort((a, b) => score(a) - score(b) || a.localeCompare(b));
  }, [execs, type]);

  const total = 4;
  return (
    <>
      <Dialog
        title="게임 추가"
        icon={<FolderOpen size={20} />}
        onClose={busy ? undefined : closeDialog}
        preventBackdropClose={busy}
        actions={
          step > 0 && (
            <>
              <button type="button" className="text-btn" disabled={busy} onClick={() => (step > 1 ? setStep(step - 1) : setStep(0))}>
                이전
              </button>
              {step < 3 ? (
                <button type="button" className="text-btn filled" disabled={busy || (step === 1 && !execPath) || (step === 2 && !name.trim())} onClick={() => setStep(step + 1)}>
                  다음
                </button>
              ) : (
                <button type="button" className="text-btn filled" disabled={busy || !name.trim()} onClick={finish}>
                  {busy ? "추가 중…" : "완료"}
                </button>
              )}
            </>
          )
        }
      >
        {step > 0 && <StepBar step={step} total={total} />}
        {error && (
          <p className="notice" style={{ marginTop: 0 }}>
            <span className="n-ic">
              <ShieldAlert size={18} />
            </span>
            <span>{error}</span>
          </p>
        )}
        {step === 0 && (
          <>
            <input
              ref={dirRef}
              type="file"
              className="hidden-input"
              // @ts-expect-error 폴더 선택 속성
              webkitdirectory=""
              directory=""
              multiple
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                loadEntries(files);
              }}
            />
            <div
              className={"dropzone" + (dragOver ? " over" : "")}
              onClick={() => dirRef.current?.click()}
              onDragOver={(e) => (e.preventDefault(), setDragOver(true))}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                loadEntries(Array.from(e.dataTransfer.files));
              }}
            >
              <div className="big">
                <FolderOpen size={40} strokeWidth={1.5} />
              </div>
              <p>
                <b>게임 폴더를 선택</b>하세요
              </p>
              <p style={{ fontSize: 13, color: "var(--on-surface-variant)", margin: 0 }}>
                RPG Maker MV/MZ(<code>Game.exe</code> 또는 <code>www/index.html</code>), HTML 게임의 폴더를 선택합니다. 폴더를 여기로 끌어다 놓아도 됩니다.
              </p>
            </div>
            {busy && <p style={{ marginTop: 12 }}>폴더 분석 중…</p>}
            <p style={{ fontSize: 12.5, color: "var(--on-surface-variant)" }}>
              Tip: 압축 파일(ZIP/RAR/7Z/TAR)로 받았다면 <b>압축 파일 가져오기</b>를 사용하세요.
            </p>
            <button type="button" className="text-btn tonal" onClick={connectDirectory} disabled={busy} style={{ width: "100%", marginTop: 10 }}>
              <FolderOpen size={16} /> Chrome에서 게임 폴더 직접 연결
            </button>
            <p style={{ fontSize: 12, color: "var(--on-surface-variant)", marginBottom: 0 }}>대용량 게임은 브라우저 저장소에 복사하지 않고 휴대폰/PC 폴더에서 직접 읽습니다.</p>
          </>
        )}
        {step === 1 && (
          <>
            <p style={{ marginTop: 0 }}>
              <b>{folderName}</b> 폴더에서 실행할 파일을 선택하세요.
            </p>
            {preferredExecs.length ? (
              <div className="option-list">
                {preferredExecs.map((p) => {
                  const isExe = p.toLowerCase().endsWith(".exe");
                  return <button type="button" key={p} className={"option-row ripple-host" + (execPath.toLowerCase() === p.toLowerCase() ? " selected" : "")} onClick={() => setExecPath(p)}>
                    <FileCode2 size={18} />
                    <span className="or-name">
                      <span>{p}</span>
                      {isExe && <small style={{ display: "block", color: "var(--error)" }}>Windows 실행 파일 · Chrome에서 직접 실행되지 않음</small>}
                    </span>
                    <span className="or-sub">{p.toLowerCase().endsWith(".exe") ? "비지원" : p.split(".").pop()?.toUpperCase()}</span>
                  </button>;
                })}
              </div>
            ) : (
              <p className="notice info">
                <span className="n-ic">
                  <ShieldAlert size={18} />
                </span>
                <span>실행 파일(EXE/SH/PY/HTML)을 찾지 못했습니다. 다음 단계에서 직접 경로를 입력하거나 파일 브라우저로 찾아보세요.</span>
              </p>
            )}
          </>
        )}
        {step === 2 && (
          <MetaEditor
            name={name}
            setName={setName}
            version={version}
            setVersion={setVersion}
            type={type}
            setType={setType}
            execPath={execPath}
            setExecPath={setExecPath}
            onBrowseExec={entries ? () => setBrowseExec(true) : undefined}
          />
        )}
        {step === 3 && (
          <MetaEditor
            name={name}
            setName={setName}
            version={version}
            setVersion={setVersion}
            icon={icon}
            setIcon={setIcon}
          />
        )}
      </Dialog>
      {browseExec && entries && (
        <FileBrowser
          title="실행 파일 선택"
          source={{
            listAll: async () => entries.map((e) => ({ path: e.path, size: e.file.size, mtime: 0 })),
            read: async (p) => entries.find((e) => e.path.toLowerCase() === p.toLowerCase())?.file ?? null,
            remove: async () => {},
            rename: async () => {},
            write: async () => {},
          }}
          pickMode
          pickHint="게임을 실행할 파일을 선택하세요."
          onPick={(p) => {
            setExecPath(p);
            setBrowseExec(false);
          }}
          onClose={() => setBrowseExec(false)}
          editable={false}
        />
      )}
    </>
  );
}

// ---------------- Import Archive ----------------

export function ImportArchiveDialog() {
  const closeDialog = useApp((s) => s.closeDialog);
  const addGame = useApp((s) => s.addGame);
  const refreshGames = useApp((s) => s.refreshGames);
  const notify = useApp((s) => s.notify);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [needPassword, setNeedPassword] = useState(false);
  const [progress, setProgress] = useState<ExtractProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [icon, setIcon] = useState<string | undefined>();
  const inputRef = useRef<HTMLInputElement>(null);

  const run = async (f: File, pw?: string) => {
    setBusy(true);
    setError("");
    try {
      const game = await importArchive(f, { password: pw, onProgress: setProgress });
      await refreshGames();
      setResult({ id: game.id, name: game.name });
      setIcon(game.icon);
    } catch (e) {
      if (e instanceof PasswordRequired || e instanceof PasswordRequiredError || (e as Error).message === "PASSWORD_REQUIRED") {
        setNeedPassword(true);
      } else {
        setError(String((e as Error).message || e));
      }
    } finally {
      setBusy(false);
    }
  };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setFile(f);
    setResult(null);
    setNeedPassword(false);
    setProgress(null);
    let encrypted = false;
    if (f.name.toLowerCase().endsWith(".zip")) encrypted = await zipIsEncrypted(f).catch(() => false);
    if (encrypted) setNeedPassword(true);
    else run(f);
  };

  const saveMeta = async (patch: { name?: string; version?: string; icon?: string }) => {
    const games = useApp.getState().games;
    const g = games.find((x) => x.id === result?.id);
    if (!g) return;
    const next = { ...g, ...patch };
    await useApp.getState().saveGame(next);
    void addGame;
    void refreshGames;
  };

  const [name, setName] = useState("");
  const [version, setVersion] = useState("");
  useEffect(() => {
    if (result) {
      const g = useApp.getState().games.find((x) => x.id === result.id);
      setName(g?.name ?? result.name);
      setVersion(g?.version ?? "");
    }
  }, [result]);

  return (
    <Dialog
      title="압축 파일 가져오기"
      icon={<Archive size={20} />}
      onClose={busy ? undefined : closeDialog}
      preventBackdropClose={busy}
      actions={
        result ? (
          <>
            <button type="button" className="text-btn" onClick={() => useApp.getState().openDialog({ kind: "addGame" })}>
              다른 방법으로 추가
            </button>
            <button
              type="button"
              className="text-btn filled"
              onClick={() => {
                closeDialog();
                notify("가져오기를 완료했습니다.");
              }}
            >
              완료
            </button>
          </>
        ) : needPassword ? (
          <>
            <button type="button" className="text-btn" onClick={closeDialog} disabled={busy}>
              취소
            </button>
            <button type="button" className="text-btn filled" disabled={!password || busy} onClick={() => file && run(file, password)}>
              {busy ? "해제 중…" : "암호 해제"}
            </button>
          </>
        ) : busy ? (
          <button type="button" className="text-btn" onClick={closeDialog}>
            닫기
          </button>
        ) : undefined
      }
    >
      {error && (
        <p className="notice" style={{ marginTop: 0 }}>
          <span className="n-ic">
            <ShieldAlert size={18} />
          </span>
          <span>{error}</span>
        </p>
      )}
      {!file && (
        <>
          <input ref={inputRef} type="file" accept=".zip,.rar,.7z,.tar,.gz,.tgz,.bz2,.xz,.jgp,application/zip,application/x-rar-compressed,application/x-7z-compressed" className="hidden-input" onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} />
          <div
            className={"dropzone" + (dragOver ? " over" : "")}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => (e.preventDefault(), setDragOver(true))}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              pick(e.dataTransfer.files[0]);
            }}
          >
            <div className="big">
              <Archive size={40} strokeWidth={1.5} />
            </div>
            <p>
              <b>압축 파일 선택</b> 또는 끌어다 놓기
            </p>
            <p style={{ fontSize: 13, color: "var(--on-surface-variant)", margin: 0 }}>ZIP, RAR, 7Z, TAR, GZ 지원 · 암호 걸린 압축 파일도 가져올 수 있습니다</p>
          </div>
        </>
      )}
      {file && needPassword && (
        <>
          <p style={{ marginTop: 0 }}>
            <b>{file.name}</b> ({formatBytes(file.size)}) 은 암호로 보호된 ZIP 파일입니다.
          </p>
          <label className="field">
            <span>암호</span>
            <input type="password" value={password} autoFocus onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
          </label>
        </>
      )}
      {file && busy && <ProgressView title={`${file.name} 가져오는 중`} progress={progress} />}
      {result && (
        <>
          <p style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 8, color: "#8fe08f" }}>
            <CheckCircle2 size={18} /> 가져오기를 완료했습니다. 이름과 아이콘을 확인하세요.
          </p>
          <MetaEditor name={name} setName={setName} version={version} setVersion={setVersion} icon={icon} setIcon={setIcon} />
        </>
      )}
      {result && (
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            className="text-btn tonal"
            onClick={async () => {
              await saveMeta({ name: name.trim() || result.name, version: version.trim(), icon });
              notify("게임 정보를 저장했습니다.");
              closeDialog();
            }}
          >
            정보 저장
          </button>
        </div>
      )}
    </Dialog>
  );
}

// ---------------- Install Package (.jgp) ----------------

export function InstallPackageDialog() {
  const closeDialog = useApp((s) => s.closeDialog);
  const refreshGames = useApp((s) => s.refreshGames);
  const notify = useApp((s) => s.notify);
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ExtractProgress | null>(null);
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const install = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setError("");
    try {
      const head = new Uint8Array(await f.slice(0, 512 * 1024).arrayBuffer());
      const m = new TextDecoder().decode(head).match(/"packageId"\s*:\s*"([^"]+)"/);
      const packageId = m?.[1];
      const existing = packageId ? useApp.getState().games.find((g) => g.packageId === packageId) : undefined;
      if (existing) {
        const r = await applyPatch(existing, f, (p) => setProgress({ phase: "saving", ratio: p.ratio, fileCount: p.done, current: p.current }));
        await refreshGames();
        notify(`"${existing.name}" 패키지를 업데이트했습니다. (${r.files}개 파일)`);
      } else {
        const game = await importArchive(f, { onProgress: setProgress });
        await refreshGames();
        notify(`"${game.name}" 패키지를 설치했습니다.`);
      }
      closeDialog();
    } catch (e) {
      if ((e as Error).message === "PASSWORD_REQUIRED" || e instanceof PasswordRequired) {
        setError("암호로 보호된 패키지입니다. '압축 파일 가져오기'에서 암호를 입력해 가져오세요.");
      } else setError(String((e as Error).message || e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="패키지 설치"
      icon={<PackageOpen size={20} />}
      onClose={busy ? undefined : closeDialog}
      preventBackdropClose={busy}
      actions={
        busy ? (
          <button type="button" className="text-btn" onClick={closeDialog}>
            닫기
          </button>
        ) : undefined
      }
    >
      {error && (
        <p className="notice" style={{ marginTop: 0 }}>
          <span className="n-ic">
            <ShieldAlert size={18} />
          </span>
          <span>{error}</span>
        </p>
      )}
      {!busy && (
        <>
          <input ref={inputRef} type="file" accept=".jgp,.zip" className="hidden-input" onChange={(e) => (install(e.target.files?.[0]), (e.target.value = ""))} />
          <div
            className={"dropzone" + (dragOver ? " over" : "")}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => (e.preventDefault(), setDragOver(true))}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              install(e.dataTransfer.files[0]);
            }}
          >
            <div className="big">
              <PackageOpen size={40} strokeWidth={1.5} />
            </div>
            <p>
              <b>JoiPlay 패키지(.jgp) 선택</b>
            </p>
            <p style={{ fontSize: 13, color: "var(--on-surface-variant)", margin: 0 }}>
              게임 메뉴의 <b>내보내기</b>로 만든 패키지입니다. 이미 설치된 게임의 패키지를 넣으면 패치처럼 업데이트합니다.
            </p>
          </div>
        </>
      )}
      {busy && <ProgressView title="패키지 설치 중" progress={progress} />}
    </Dialog>
  );
}

export { idbSource };
