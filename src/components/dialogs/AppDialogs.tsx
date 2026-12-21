import { useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Check,
  CircleHelp,
  CloudUpload,
  Download,
  Eraser,
  Gamepad2,
  Grid2x2,
  Grid3x3,
  HardDrive,
  Info,
  LayoutGrid,
  List,
  RotateCcw,
  Settings,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useApp } from "../../state/store";
import { Dialog, MenuItem, Progress, Sheet } from "../common";
import { hasFile } from "../../lib/db";
import { exportBackup, restoreBackup } from "../../lib/jgp";
import { formatBytes } from "../../lib/vfs";
import { downloadBlob, safeFileName } from "../../lib/media";

export const APP_VERSION = "1.21.0-web";

export function AppMenuSheet() {
  const { openDialog, closeDialog, games, removeGame, removeAllGames, settings, setSettings, notify } = useApp();
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [missing, setMissing] = useState<{ id: string; name: string }[] | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [checking, setChecking] = useState(false);

  const findMissing = async () => {
    setChecking(true);
    const out: { id: string; name: string }[] = [];
    for (const g of games) {
      if (!g.execPath || !(await hasFile(g.id, g.execPath))) out.push({ id: g.id, name: g.name });
    }
    setMissing(out);
    setChecking(false);
  };

  const go = (d: Parameters<typeof openDialog>[0]) => () => {
    closeDialog();
    setTimeout(() => openDialog(d));
  };

  return (
    <Sheet title="메뉴" onClose={closeDialog}>
      <MenuItem
        icon={<LayoutGrid size={20} />}
        label="레이아웃"
        sub={settings.layout === "list" ? "목록" : settings.layout === "grid_large" ? "큰 그리드" : "작은 그리드"}
        onClick={() => setLayoutOpen(!layoutOpen)}
      />
      {layoutOpen && (
        <div style={{ padding: "4px 20px 10px", display: "flex", gap: 8, flexWrap: "wrap" }}>
          {(
            [
              ["grid_small", "작은 그리드", Grid3x3],
              ["grid_large", "큰 그리드", Grid2x2],
              ["list", "목록", List],
            ] as const
          ).map(([id, label, Ic]) => (
            <button key={id} type="button" className={"chip ripple-host" + (settings.layout === id ? " selected" : "")} onClick={() => setSettings({ ...settings, layout: id })}>
              <Ic size={14} /> {label}
            </button>
          ))}
          <button
            type="button"
            className={"chip ripple-host" + (settings.disableAnimations ? " selected" : "")}
            onClick={() => setSettings({ ...settings, disableAnimations: !settings.disableAnimations })}
          >
            {settings.disableAnimations && <Check size={14} />} 애니메이션 끄기
          </button>
        </div>
      )}
      <MenuItem icon={<ArrowLeftRight size={20} />} label="호환성 목록" onClick={go({ kind: "help", compat: true })} />
      <MenuItem icon={<Settings size={20} />} label="설정" onClick={go({ kind: "settings" })} />
      <MenuItem icon={<CloudUpload size={20} />} label="백업 / 복원" onClick={go({ kind: "backup" })} />
      <MenuItem
        icon={<Eraser size={20} />}
        label="누락된 게임 제거"
        sub={checking ? "확인 중…" : undefined}
        disabled={!games.length || checking}
        onClick={() => (missing ? setMissing(null) : findMissing())}
      />
      {missing && (
        <div style={{ padding: "4px 20px 12px", fontSize: 13.5 }}>
          {missing.length === 0 ? (
            <p style={{ margin: 0, color: "var(--on-surface-variant)" }}>실행 파일이 없는 게임이 없습니다.</p>
          ) : (
            <>
              <p style={{ margin: "0 0 8px", color: "var(--on-surface-variant)" }}>실행 파일을 찾을 수 없는 게임 {missing.length}개</p>
              {missing.map((m) => (
                <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0" }}>
                  <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.name}</span>
                  <button
                    type="button"
                    className="text-btn danger"
                    onClick={async () => {
                      await removeGame(m.id, false);
                      setMissing(missing.filter((x) => x.id !== m.id));
                      notify(`${m.name} 제거됨`);
                    }}
                  >
                    제거
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="text-btn danger"
                onClick={async () => {
                  for (const m of missing) await removeGame(m.id, false);
                  notify(`${missing.length}개 게임을 제거했습니다.`);
                  setMissing([]);
                }}
              >
                모두 제거
              </button>
            </>
          )}
        </div>
      )}
      <MenuItem
        icon={<Trash2 size={20} />}
        label="게임 전부 제거"
        sub={confirmAll ? "아래에서 확인하세요" : "게임 파일과 연결 정보까지 삭제"}
        disabled={!games.length || checking}
        onClick={() => setConfirmAll(!confirmAll)}
      />
      {confirmAll && games.length > 0 && (
        <div className="notice" style={{ margin: "0 20px 12px" }}>
          <span className="n-ic">
            <ShieldAlert size={18} />
          </span>
          <span style={{ flex: 1 }}>
            <b>게임 {games.length}개를 모두 삭제할까요?</b>
            <br />IndexedDB 파일, 세이브 데이터, 연결된 폴더 핸들이 함께 제거됩니다.
            <span style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button
                type="button"
                className="text-btn danger"
                onClick={async () => {
                  const count = await removeAllGames();
                  setConfirmAll(false);
                  closeDialog();
                  notify(`게임 ${count}개를 모두 제거했습니다.`);
                }}
              >
                전부 삭제
              </button>
              <button type="button" className="text-btn" onClick={() => setConfirmAll(false)}>
                취소
              </button>
            </span>
          </span>
        </div>
      )}
      <MenuItem icon={<CircleHelp size={20} />} label="도움말" onClick={go({ kind: "help" })} />
      <MenuItem icon={<Info size={20} />} label="정보" onClick={go({ kind: "aboutApp" })} />
    </Sheet>
  );
}

export function AboutAppDialog() {
  const closeDialog = useApp((s) => s.closeDialog);
  const { games, openDialog } = useApp();
  const totalSize = games.reduce((a, g) => a + g.totalSize, 0);
  const totalFiles = games.reduce((a, g) => a + g.fileCount, 0);
  const [est, setEst] = useState<{ usage?: number; quota?: number } | null>(null);
  useEffect(() => {
    if (navigator.storage && "estimate" in navigator.storage) navigator.storage.estimate().then(setEst).catch(() => {});
  }, []);
  return (
    <Dialog title="정보" icon={<Info size={20} />} onClose={closeDialog} actions={<button type="button" className="text-btn filled" onClick={closeDialog}>확인</button>}>
      <div className="about-hero">
        <div className="big-logo">
          <Gamepad2 size={40} strokeWidth={1.6} />
        </div>
        <h1>
          JoiPlay <span style={{ color: "var(--primary)" }}>Web</span>
        </h1>
        <p>버전 {APP_VERSION}</p>
      </div>
      <p style={{ fontSize: 14 }}>
        RPG Maker와 웹 게임을 한 곳에서 관리하는 클라이언트 전용 라이브러리입니다. 폴더·압축 파일을 엔진별로 자동 인식하고, 웹 실행 또는 WASM 실행 경로를 선택합니다. 모든 게임 파일과 설정은 이 기기의
        IndexedDB 또는 연결한 폴더에만 저장되며 서버로 전송되지 않습니다.
      </p>
      <div className="stat-grid">
        <div className="stat">
          <b>{games.length}</b>
          <span>게임</span>
        </div>
        <div className="stat">
          <b>{formatBytes(totalSize)}</b>
          <span>게임 데이터</span>
        </div>
        <div className="stat">
          <b>{totalFiles.toLocaleString()}</b>
          <span>파일</span>
        </div>
        {est?.quota && (
          <div className="stat">
            <b>{formatBytes(est.usage ?? 0)}</b>
            <span>브라우저 사용량 / {formatBytes(est.quota)}</span>
          </div>
        )}
      </div>
      <p className="notice info">
        <span className="n-ic">
          <HardDrive size={18} />
        </span>
        <span>브라우저 저장소를 지우거나 시크릿 모드에서 사용하면 게임과 세이브가 삭제됩니다. 중요한 데이터는 백업/복원에서 백업하세요.</span>
      </p>
      <button type="button" className="text-btn outline" onClick={() => (closeDialog(), setTimeout(() => openDialog({ kind: "help" })))}>
        도움말 보기
      </button>
    </Dialog>
  );
}

const COMPAT: { type: string; level: "full" | "partial" | "none"; note: string }[] = [
  { type: "RPG Maker MV", level: "full", note: "NW.js API, 세이브 저장, WebGL/캔버스, 게임패드, 치트 지원" },
  { type: "RPG Maker MZ", level: "full", note: "MV와 동일 (Effekseer는 WebGL 필요)" },
  { type: "HTML / Electron / NW.js", level: "full", note: "HTTP 서버 모드, NW.js·Node API 에뮬레이션" },
  { type: "TyranoBuilder", level: "full", note: "타이란 엔진 웹 게임 실행" },
  { type: "Construct 2/3", level: "partial", note: "WebGL 게임 실행. 플러그인별 호환성 차이 있음" },
  { type: "Flash (SWF)", level: "partial", note: "Ruffle 에뮬레이터로 실행 (인터넷 연결 시)" },
  { type: "Ren'Py", level: "none", note: "Python 엔진 필요 — 라이브러리에만 보관, 실행 불가" },
  { type: "RPG Maker XP / VX / VX Ace", level: "partial", note: "RGSS용 mkxp-z WASM으로 실행하며, iOS native 엔진에서는 원본 폴더를 직접 실행. 대용량·일부 Ruby 플러그인은 native 경로 권장" },
  { type: "일반 Windows .exe", level: "none", note: "브라우저에서 직접 실행 불가 — 내부 MV/MZ 또는 RGSS 구조가 감지될 때만 해당 엔진으로 자동 실행" },
];

export function HelpDialog({ compatOnly = false }: { compatOnly?: boolean }) {
  const closeDialog = useApp((s) => s.closeDialog);
  return (
    <Dialog title={compatOnly ? "호환성 목록" : "도움말"} icon={<CircleHelp size={20} />} onClose={closeDialog} wide actions={<button type="button" className="text-btn filled" onClick={closeDialog}>확인</button>}>
      {!compatOnly && (
        <>
          <h3 style={{ margin: "0 0 8px" }}>게임 추가하기</h3>
          <ol style={{ marginTop: 0, paddingLeft: 20, lineHeight: 1.7, fontSize: 14 }}>
            <li>오른쪽 아래 <b>+</b> 버튼에서 <b>게임 추가</b>(폴더 선택), <b>압축 파일 가져오기</b>(ZIP/RAR/7Z/TAR), <b>패키지 설치</b>(.jgp) 중 하나를 선택합니다.</li>
            <li>게임 폴더를 분석하면 MV/MZ의 <code>www/index.html</code> 또는 XP/VX/VX Ace의 RGSS 데이터가 자동 선택됩니다. 일반 Windows <code>.exe</code>는 브라우저에서 직접 실행되지 않습니다.</li>
            <li>게임 아이콘을 누르면 실행, 길게 누르거나 ⋮ 버튼을 누르면 게임 메뉴가 열립니다.</li>
          </ol>
          <h3 style={{ margin: "16px 0 8px" }}>플레이어</h3>
          <ul style={{ marginTop: 0, paddingLeft: 20, lineHeight: 1.7, fontSize: 14 }}>
            <li>화면 위쪽을 누르면 상단 바가 다시 나타납니다: 뒤로, 빨리 감기, 스크린샷, 키보드, 치트/로그, 전체 화면.</li>
            <li>가상 게임패드 버튼: <kbd>Z</kbd> 결정 <kbd>X</kbd> 취소 <kbd>C</kbd> 메뉴 <kbd>Shift</kbd> 대시 <kbd>A</kbd> <kbd>S</kbd> 페이지업/다운 <kbd>Q</kbd> <kbd>W</kbd> 이전/다음 장면, <kbd>Enter</kbd> 확인, <kbd>Esc</kbd> 메뉴. 설정에서 버튼별 키를 바꿀 수 있습니다.</li>
            <li>블루투스/USB 게임패드도 그대로 사용할 수 있습니다.</li>
          </ul>
        </>
      )}
      <h3 style={{ margin: compatOnly ? "0 0 8px" : "16px 0 8px" }}>엔진 호환성</h3>
      <div className="option-list" style={{ maxHeight: 360 }}>
        {COMPAT.map((c) => (
          <div key={c.type} className="option-row" style={{ alignItems: "flex-start", cursor: "default" }}>
            <span className={"badge" + (c.level === "full" ? " ok" : "")} style={{ marginTop: 2, flex: "none" }}>
              {c.level === "full" ? "지원" : c.level === "partial" ? "부분" : "미지원"}
            </span>
            <span style={{ flex: 1 }}>
              <b style={{ fontSize: 14 }}>{c.type}</b>
              <div style={{ fontSize: 12.5, color: "var(--on-surface-variant)", marginTop: 2 }}>{c.note}</div>
            </span>
          </div>
        ))}
      </div>
    </Dialog>
  );
}

export function BackupDialog() {
  const { closeDialog, games, settings, refreshGames, setSettings, notify } = useApp();
  const [includeFiles, setIncludeFiles] = useState(false);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [progress, setProgress] = useState<{ title: string; ratio: number; current: string } | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const restoreRef = useRef<HTMLInputElement>(null);
  const busy = !!progress;

  const doExport = async () => {
    setProgress({ title: "백업 생성 중", ratio: 0, current: "" });
    try {
      const blob = await exportBackup(games, settings, {
        includeFiles,
        onProgress: (p) => setProgress({ title: "백업 생성 중", ratio: p.ratio, current: p.current }),
      });
      const d = new Date();
      downloadBlob(blob, safeFileName(`joiplayweb-backup-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}.zip`));
      notify("백업 파일을 내려받았습니다.");
    } catch (e) {
      notify("백업 실패: " + String((e as Error).message || e));
    } finally {
      setProgress(null);
    }
  };

  const doRestore = async (f: File | undefined) => {
    if (!f) return;
    if (mode === "replace" && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }
    setProgress({ title: "복원 중", ratio: 0, current: f.name });
    try {
      const r = await restoreBackup(f, { mode, onProgress: (p) => setProgress({ title: "복원 중", ratio: p.ratio, current: p.current }) });
      await refreshGames();
      const { loadSettings } = await import("../../lib/db");
      await setSettings(await loadSettings());
      notify(`복원 완료: 게임 ${r.games}개, 설정 포함`);
      closeDialog();
    } catch (e) {
      notify("복원 실패: " + String((e as Error).message || e));
    } finally {
      setProgress(null);
      setConfirmReplace(false);
    }
  };

  return (
    <Dialog title="백업 / 복원" icon={<CloudUpload size={20} />} onClose={busy ? undefined : closeDialog} preventBackdropClose={busy}>
      <h3 style={{ margin: "0 0 8px" }}>백업</h3>
      <p style={{ marginTop: 0, fontSize: 14 }}>
        게임 목록{games.length ? `(${games.length}개)` : ""}, 설정, 게임별 세이브 파일을 ZIP 하나로 내려받습니다.
      </p>
      <label style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer", margin: "10px 0" }}>
        <span className={"check" + (includeFiles ? " on" : "")} onClick={() => setIncludeFiles(!includeFiles)}>
          {includeFiles && <Check size={12} />}
        </span>
        <span style={{ fontSize: 14 }}>게임 파일까지 포함 (용량 큼, {formatBytes(games.reduce((a, g) => a + g.totalSize, 0))})</span>
      </label>
      <button type="button" className="text-btn filled" disabled={busy || !games.length} onClick={doExport}>
        <Download size={16} /> 백업 내려받기
      </button>

      <hr style={{ border: "none", borderTop: "1px solid var(--outline-variant)", margin: "18px 0" }} />

      <h3 style={{ margin: "0 0 8px" }}>복원</h3>
      <input ref={restoreRef} type="file" accept=".zip" className="hidden-input" onChange={(e) => (doRestore(e.target.files?.[0]), (e.target.value = ""))} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <button type="button" className={"chip ripple-host" + (mode === "merge" ? " selected" : "")} onClick={() => (setMode("merge"), setConfirmReplace(false))}>
          병합 (기존 게임 유지)
        </button>
        <button type="button" className={"chip ripple-host" + (mode === "replace" ? " selected" : "")} onClick={() => setMode("replace")}>
          대체 (모두 지우고 복원)
        </button>
      </div>
      {confirmReplace ? (
        <p className="notice">
          <span className="n-ic">
            <ShieldAlert size={18} />
          </span>
          <span>
            현재 라이브러리의 모든 게임이 삭제되고 백업 내용으로 바뀝니다.{" "}
            <button type="button" className="text-btn danger" onClick={() => restoreRef.current?.click()}>
              계속
            </button>
            <button type="button" className="text-btn" onClick={() => setConfirmReplace(false)}>
              취소
            </button>
          </span>
        </p>
      ) : (
        <button type="button" className="text-btn outline" disabled={busy} onClick={() => restoreRef.current?.click()}>
          <RotateCcw size={16} /> 백업 파일 선택
        </button>
      )}

      {progress && (
        <div style={{ marginTop: 14 }}>
          <p style={{ margin: "0 0 6px" }}>
            {progress.title} {Math.round(progress.ratio * 100)}%
          </p>
          <Progress value={progress.ratio} />
          <p style={{ fontSize: 12, color: "var(--on-surface-variant)", wordBreak: "break-all" }}>{progress.current}</p>
        </div>
      )}
    </Dialog>
  );
}
