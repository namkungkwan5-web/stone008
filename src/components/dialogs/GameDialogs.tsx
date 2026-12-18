import { useState } from "react";
import { Download, FolderOpen, GitFork, Info, Package, Pencil, Play, Settings, ShieldAlert, Trash2, Wand2 } from "lucide-react";
import { useApp } from "../../state/store";
import { Dialog, MenuItem, Progress, Sheet } from "../common";
import { FileBrowser, idbSource } from "../filebrowser/FileBrowser";
import { MetaEditor } from "./ImportDialogs";
import { applyPatch, exportGame } from "../../lib/jgp";
import { downloadBlob, safeFileName } from "../../lib/media";
import { GAME_TYPES, gameTypeInfo, type GameType } from "../../lib/types";
import { dirname, formatBytes } from "../../lib/vfs";

function useGame(gameId: string) {
  const games = useApp((s) => s.games);
  return games.find((g) => g.id === gameId);
}

export function GameMenuSheet({ gameId }: { gameId: string }) {
  const { closeDialog, openDialog, launch, settings } = useApp();
  const game = useGame(gameId);
  if (!game) return null;
  const info = gameTypeInfo(game.type);
  const go = (d: Parameters<typeof openDialog>[0]) => () => {
    closeDialog();
    setTimeout(() => openDialog(d));
  };
  return (
    <Sheet
      title={
        <span style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
          <img src={game.icon} alt="" style={{ width: 36, height: 36, borderRadius: 9, flex: "none" }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {game.name}
            <small style={{ display: "block", fontWeight: 400, fontSize: 12, opacity: 0.7 }}>
              {info.label}
              {game.version ? ` · v${game.version}` : ""}
            </small>
          </span>
        </span>
      }
      onClose={closeDialog}
    >
      <MenuItem icon={<Play size={20} />} label="실행" onClick={() => (closeDialog(), launch(game))} />
      <MenuItem icon={<Settings size={20} />} label="설정" sub={game.settings ? "사용자 지정" : "전역"} onClick={go({ kind: "settings", gameId })} />
      <MenuItem icon={<Pencil size={20} />} label="편집" onClick={go({ kind: "editGame", gameId })} />
      <MenuItem icon={<FolderOpen size={20} />} label="폴더 열기" onClick={go({ kind: "fileBrowser", gameId })} />
      <MenuItem icon={<GitFork size={20} />} label="패치" onClick={go({ kind: "patch", gameId })} />
      <MenuItem icon={<Package size={20} />} label="내보내기" onClick={go({ kind: "export", gameId })} />
      <MenuItem icon={<Info size={20} />} label="정보" onClick={go({ kind: "aboutGame", gameId })} />
      <MenuItem danger icon={<Trash2 size={20} />} label="삭제" onClick={go({ kind: "deleteGame", gameId })} />
      {!info.runnable && (
        <p className="notice" style={{ margin: "10px 16px 16px" }}>
          <span className="n-ic">
            <ShieldAlert size={18} />
          </span>
          <span>{info.hint}</span>
        </p>
      )}
      {settings.contentFilter && (
        <p style={{ fontSize: 12, color: "var(--on-surface-variant)", padding: "0 20px" }}>콘텐츠 필터 사용 중: 해당되는 경우 일부 이미지·영상이 흐리게 표시될 수 있습니다.</p>
      )}
    </Sheet>
  );
}

export function AboutGameDialog({ gameId }: { gameId: string }) {
  const { closeDialog, launch } = useApp();
  const game = useGame(gameId);
  if (!game) return null;
  const info = gameTypeInfo(game.type);
  const dt = (n?: number) => (n ? new Date(n).toLocaleString("ko-KR") : "-");
  return (
    <Dialog
      title="게임 정보"
      icon={<Info size={20} />}
      onClose={closeDialog}
      actions={
        <>
          <button type="button" className="text-btn" onClick={closeDialog}>
            닫기
          </button>
          <button type="button" className="text-btn filled" onClick={() => (closeDialog(), launch(game))}>
            실행
          </button>
        </>
      }
    >
      <div className="about-hero">
        <div className="big-logo" style={{ overflow: "hidden", padding: 0 }}>
          <img src={game.icon} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
        <h1>{game.name}</h1>
        <p>
          {info.label}
          {game.version ? ` · v${game.version}` : ""} {game.demo && <span className="badge ok">샘플</span>}
        </p>
      </div>
      {game.description && <p style={{ fontSize: 14 }}>{game.description}</p>}
      <div className="stat-grid">
        <div className="stat">
          <b>{formatBytes(game.totalSize)}</b>
          <span>용량</span>
        </div>
        <div className="stat">
          <b>{game.fileCount.toLocaleString()}</b>
          <span>파일</span>
        </div>
        <div className="stat">
          <b>{game.playCount}</b>
          <span>실행 횟수</span>
        </div>
        <div className="stat">
          <b>{dt(game.lastPlayedAt)}</b>
          <span>최근 실행</span>
        </div>
        <div className="stat">
          <b>{dt(game.addedAt)}</b>
          <span>추가</span>
        </div>
        <div className="stat">
          <b>{game.updatedAt !== game.addedAt ? dt(game.updatedAt) : "-"}</b>
          <span>수정</span>
        </div>
      </div>
      <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
        <tbody>
          <tr>
            <td style={{ opacity: 0.7, padding: "6px 0" }}>실행 파일</td>
            <td style={{ wordBreak: "break-all" }}>{game.execPath || "-"}</td>
          </tr>
          <tr>
            <td style={{ opacity: 0.7, padding: "6px 0" }}>게임 ID</td>
            <td style={{ fontFamily: "monospace" }}>{game.id}</td>
          </tr>
          <tr>
            <td style={{ opacity: 0.7, padding: "6px 0" }}>패키지 ID</td>
            <td style={{ fontFamily: "monospace", wordBreak: "break-all" }}>{game.packageId ?? "-"}</td>
          </tr>
        </tbody>
      </table>
      <p style={{ fontSize: 12, color: "var(--on-surface-variant)" }}>JoiPlay Web는 게임 저작권을 보유하지 않습니다. 개인이 정당하게 소유한 게임을 개인 기기에서 실행하는 용도로 사용하세요.</p>
    </Dialog>
  );
}

export function UnsupportedDialog({ gameId }: { gameId: string }) {
  const { closeDialog, openDialog } = useApp();
  const game = useGame(gameId);
  if (!game) return null;
  const info = gameTypeInfo(game.type);
  return (
    <Dialog
      title="실행할 수 없는 게임"
      icon={<ShieldAlert size={20} />}
      onClose={closeDialog}
      actions={
        <>
          <button type="button" className="text-btn" onClick={() => (closeDialog(), setTimeout(() => openDialog({ kind: "editGame", gameId })))}>
            타입 변경
          </button>
          <button type="button" className="text-btn filled" onClick={closeDialog}>
            확인
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>
        <b>{game.name}</b>은(는) <b>{info.label}</b> 게임입니다.
      </p>
      <p className="notice">
        <span className="n-ic">
          <ShieldAlert size={18} />
        </span>
        <span>{info.hint}</span>
      </p>
      <p style={{ fontSize: 13.5, color: "var(--on-surface-variant)" }}>
        이 게임은 라이브러리에 그대로 보관됩니다. 폴더 열기, 패치, 내보내기, 백업은 정상적으로 사용할 수 있습니다. 실제로 웹으로 포팅된 버전(예: HTML5 빌드)이라면 편집에서 실행 파일을 HTML로
        바꾸고 타입을 HTML 또는 RPG Maker MV로 변경하세요.
      </p>
    </Dialog>
  );
}

export function EditGameDialog({ gameId }: { gameId: string }) {
  const { closeDialog, saveGame, notify } = useApp();
  const game = useGame(gameId);
  const [name, setName] = useState(game?.name ?? "");
  const [version, setVersion] = useState(game?.version ?? "");
  const [type, setType] = useState<GameType>(game?.type ?? "html");
  const [execPath, setExecPath] = useState(game?.execPath ?? "");
  const [icon, setIcon] = useState<string | undefined>(game?.icon);
  const [description, setDescription] = useState(game?.description ?? "");
  const [browse, setBrowse] = useState(false);
  if (!game) return null;
  return (
    <>
      <Dialog
        title="게임 편집"
        icon={<Pencil size={20} />}
        onClose={closeDialog}
        actions={
          <>
            <button type="button" className="text-btn" onClick={closeDialog}>
              취소
            </button>
            <button
              type="button"
              className="text-btn filled"
              disabled={!name.trim()}
              onClick={async () => {
                await saveGame({ ...game, name: name.trim(), version: version.trim(), type, execPath: execPath.trim(), icon, description: description.trim() || undefined, updatedAt: Date.now() });
                notify("저장했습니다.");
                closeDialog();
              }}
            >
              저장
            </button>
          </>
        }
      >
        <MetaEditor
          name={name}
          setName={setName}
          version={version}
          setVersion={setVersion}
          type={type}
          setType={setType}
          execPath={execPath}
          setExecPath={setExecPath}
          onBrowseExec={() => setBrowse(true)}
          icon={icon}
          setIcon={setIcon}
        />
        <label className="field">
          <span>설명</span>
          <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} onKeyDown={(e) => e.stopPropagation()} style={{ resize: "vertical" }} />
        </label>
        {GAME_TYPES.find((t) => t.id === type && !t.runnable) && <p className="notice info" style={{ fontSize: 12.5 }}>이 타입은 라이브러리에 보관만 되고 실행되지 않습니다.</p>}
      </Dialog>
      {browse && (
        <FileBrowser
          title="실행 파일 선택"
          source={idbSource(game.id)}
          initialPath={dirname(game.execPath)}
          pickMode
          pickHint="게임을 실행할 파일을 선택하세요 (예: index.html, Game.exe)."
          onPick={(p) => {
            setExecPath(p);
            setBrowse(false);
          }}
          onClose={() => setBrowse(false)}
        />
      )}
    </>
  );
}

export function DeleteGameDialog({ gameId }: { gameId: string }) {
  const { closeDialog, removeGame, notify } = useApp();
  const game = useGame(gameId);
  if (!game) return null;
  return (
    <Dialog
      title="게임 삭제"
      icon={<Trash2 size={20} />}
      onClose={closeDialog}
      actions={
        <>
          <button type="button" className="text-btn" onClick={closeDialog}>
            취소
          </button>
          <button
            type="button"
            className="text-btn danger"
            onClick={async () => {
              await removeGame(game.id, true);
              notify(`${game.name} 삭제됨`);
              closeDialog();
            }}
          >
            삭제
          </button>
        </>
      }
    >
      <p>
        <b>{game.name}</b>과(와) 저장된 게임 파일 {game.fileCount.toLocaleString()}개({formatBytes(game.totalSize)}) 및 세이브 파일을 모두 삭제할까요?
      </p>
      <p style={{ color: "var(--on-surface-variant)", fontSize: 13 }}>삭제한 게임은 복구할 수 없습니다. 먼저 내보내기나 백업을 사용하세요.</p>
    </Dialog>
  );
}

export function PatchDialog({ gameId }: { gameId: string }) {
  const { closeDialog, refreshGames, notify } = useApp();
  const game = useGame(gameId);
  const [busy, setBusy] = useState(false);
  const [ratio, setRatio] = useState(0);
  const [current, setCurrent] = useState("");
  const [error, setError] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const run = async (f: File | undefined) => {
    if (!f || !game) return;
    setFile(f);
    setBusy(true);
    setError("");
    try {
      const r = await applyPatch(game, f, (p) => {
        setRatio(p.ratio);
        setCurrent(p.current);
      });
      await refreshGames();
      notify(`패치 적용 완료 (${r.files}개 파일)`);
      closeDialog();
    } catch (e) {
      setError((e as Error).message === "PASSWORD_REQUIRED" ? "암호가 필요한 패치 파일은 지원하지 않습니다." : String((e as Error).message || e));
    } finally {
      setBusy(false);
    }
  };

  if (!game) return null;
  return (
    <Dialog title="패치" icon={<GitFork size={20} />} onClose={busy ? undefined : closeDialog} preventBackdropClose={busy}>
      {error && <p className="notice" style={{ marginTop: 0 }}>{error}</p>}
      <p style={{ marginTop: 0, fontSize: 14 }}>
        <b>{game.name}</b>의 패치 파일(ZIP/JGP)을 선택하면 게임 폴더의 같은 경로 파일을 덮어씁니다. 기존 세이브 파일은 유지됩니다.
      </p>
      {!busy && (
        <label className="dropzone" style={{ display: "block" }}>
          <input type="file" accept=".zip,.jgp,.rar,.7z" className="hidden-input" onChange={(e) => (run(e.target.files?.[0]), (e.target.value = ""))} />
          <div className="big">
            <GitFork size={36} strokeWidth={1.5} />
          </div>
          <p>
            <b>패치 파일 선택</b>
          </p>
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--on-surface-variant)" }}>ZIP, JGP, RAR, 7Z</p>
        </label>
      )}
      {busy && (
        <div>
          <p style={{ marginTop: 0 }}>
            <b>{file?.name}</b> 적용 중…
          </p>
          <Progress value={ratio || undefined} indeterminate={!ratio} />
          <p style={{ fontSize: 12, color: "var(--on-surface-variant)", wordBreak: "break-all" }}>{current}</p>
        </div>
      )}
    </Dialog>
  );
}

export function ExportDialog({ gameId }: { gameId: string }) {
  const { closeDialog, notify } = useApp();
  const game = useGame(gameId);
  const [busy, setBusy] = useState(false);
  const [ratio, setRatio] = useState(0);
  const [current, setCurrent] = useState("");
  if (!game) return null;
  const run = async () => {
    setBusy(true);
    try {
      const blob = await exportGame(game, (p) => {
        setRatio(p.total ? p.done / p.total : 0);
        setCurrent(p.current);
      });
      downloadBlob(blob, safeFileName(`${game.name}${game.version ? "-v" + game.version : ""}.jgp`));
      notify(`내보내기 완료 (${formatBytes(blob.size)})`);
      closeDialog();
    } catch (e) {
      notify("내보내기 실패: " + String((e as Error).message || e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="내보내기"
      icon={<Download size={20} />}
      onClose={busy ? undefined : closeDialog}
      preventBackdropClose={busy}
      actions={
        !busy && (
          <>
            <button type="button" className="text-btn" onClick={closeDialog}>
              취소
            </button>
            <button type="button" className="text-btn filled" onClick={run}>
              <Package size={16} /> .jgp 내려받기
            </button>
          </>
        )
      }
    >
      {!busy ? (
        <>
          <p style={{ marginTop: 0 }}>
            <b>{game.name}</b>의 모든 파일({game.fileCount.toLocaleString()}개, {formatBytes(game.totalSize)})을 <b>JoiPlay 패키지(.jgp)</b> ZIP 파일로 묶습니다.
          </p>
          <p style={{ fontSize: 13.5, color: "var(--on-surface-variant)" }}>
            패키지에는 <code>.joiplay/package.json</code>(이름, 버전, 타입, 실행 파일, 아이콘)이 포함되어, 다른 기기에서 <b>패치</b>로 게임 파일만 갱신하거나 <b>패키지 설치</b>로 설치할 수 있습니다.
          </p>
          <p className="notice info">
            <span className="n-ic">
              <Wand2 size={18} />
            </span>
            <span>이미지·오디오는 압축 없이, 텍스트 스크립트는 압축해서 저장합니다. 용량이 크면 수 분이 걸릴 수 있습니다.</span>
          </p>
        </>
      ) : (
        <div>
          <p style={{ marginTop: 0 }}>패키지 생성 중…</p>
          <Progress value={ratio || undefined} indeterminate={!ratio} />
          <p style={{ fontSize: 12, color: "var(--on-surface-variant)", wordBreak: "break-all" }}>{current}</p>
        </div>
      )}
    </Dialog>
  );
}
