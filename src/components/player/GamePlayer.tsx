import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Camera, Keyboard, Maximize, Minimize, Rabbit, Sparkles, Terminal } from "lucide-react";
import { effectiveSettings, useApp } from "../../state/store";
import { IconButton } from "../common";
import { CheatPanel, LogsPanel, PanelHead, type Ev } from "./SidePanel";
import { usePhysicalGamepad, VirtualGamepad } from "./VirtualGamepad";
import { FlashPlayer } from "./FlashPlayer";
import { LegacyRpgPlayer } from "./LegacyRpgPlayer";
import { downloadBlob } from "../../lib/media";
import type { LogEntry, PendingEval } from "./types";

const KEY_FOR_CODE: Record<string, string> = { Enter: "Enter", Escape: "Escape", Space: " ", Tab: "Tab", Backspace: "Backspace" };
function keyFor(code: string) {
  if (KEY_FOR_CODE[code]) return KEY_FOR_CODE[code];
  if (code.startsWith("Key")) return code.slice(3).toLowerCase();
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Arrow")) return code;
  if (code === "ShiftLeft" || code === "ShiftRight") return "Shift";
  return code;
}

export function GamePlayer() {
  const player = useApp((s) => s.player);
  const stopPlayer = useApp((s) => s.stopPlayer);
  const notify = useApp((s) => s.notify);
  const { settings, games } = useApp();
  const game = games.find((g) => g.id === player?.gameId);
  const s = effectiveSettings({ settings, games }, player?.gameId);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [panel, setPanel] = useState<null | "cheat" | "logs">(null);
  const [fast, setFast] = useState(false);
  const [barVisible, setBarVisible] = useState(true);
  const [padVisible, setPadVisible] = useState(!s.gamepad.hidden);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [booted, setBooted] = useState(false);
  const [status, setStatus] = useState("실행 중");
  const pending = useRef(new Map<number, PendingEval>());
  const evalSeq = useRef(0);
  const lastActivity = useRef(Date.now());
  const barTimer = useRef<number>(0);
  const isFlash = !!player?.flash;
  const isLegacyRpg = game ? game.type === "rpgm_xp" || game.type === "rpgm_vx" || game.type === "rpgm_vxace" : false;
  const isRPG = game ? game.type.startsWith("rpgm_") : false;

  const pushLog = useCallback((level: LogEntry["level"], text: string) => {
    setLogs((l) => [...l.slice(-499), { level, text, at: Date.now() }]);
  }, []);

  const onLegacyReady = useCallback(() => setStatus("준비 완료"), []);
  const onLegacyError = useCallback((message: string) => {
    setStatus("실행 실패");
    pushLog("error", message);
  }, [pushLog]);

  const touch = useCallback(() => {
    lastActivity.current = Date.now();
  }, []);

  // -------- 게임 → 런처 메시지 --------
  useEffect(() => {
    if (!player) return;
    const onMsg = (e: MessageEvent) => {
      const d = e.data;
      if (!d || !d.__joi) return;
      const w = iframeRef.current?.contentWindow;
      if (w && e.source !== w) return;
      switch (d.type) {
        case "joi-log": {
          const text = Array.isArray(d.args) ? d.args.map((a: unknown) => (typeof a === "string" ? a : JSON.stringify(a))).join(" ") : String(d.args ?? "");
          if (s.rpg.debugLogs || d.level === "error" || d.level === "warn") pushLog(d.level, text);
          break;
        }
        case "joi-copy":
          if (s.rpg.copyText) navigator.clipboard?.writeText(String(d.text ?? "")).then(() => notify("클립보드에 복사했습니다")).catch(() => {});
          break;
        case "joi-download": {
          try {
            fetch(String(d.dataUrl))
              .then((r) => r.blob())
              .then((b) => downloadBlob(b, String(d.name || "file")));
          } catch {
            /* ignore */
          }
          break;
        }
        case "joi-exit":
          exitRef.current("게임이 종료를 요청했습니다");
          break;
        case "joi-fullscreen":
          toggleFullscreenRef.current(!!d.on);
          break;
        case "joi-ready":
          setStatus("준비 완료");
          break;
        case "joi-boot":
          setBooted(true);
          break;
        case "joi-status":
          touch();
          break;
        case "joi-eval-result": {
          const p = pending.current.get(d.id);
          if (p) {
            clearTimeout(p.timer);
            pending.current.delete(d.id);
            if (d.ok) p.resolve(d.value);
            else p.reject(new Error(String(d.error || "오류")));
          }
          break;
        }
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [player, s.rpg.debugLogs, s.rpg.copyText, notify, pushLog, touch]);

  // -------- 입력 전송 --------
  const send = useCallback((code: string, down: boolean) => {
    const w = iframeRef.current?.contentWindow;
    if (!w || !code) return;
    try {
      if (typeof (w as any).__joiInput === "function") {
        (w as any).__joiInput(code, down);
        return;
      }
      const doc = w.document;
      const ev = new (w as any).KeyboardEvent(down ? "keydown" : "keyup", { code, key: keyFor(code), bubbles: true, cancelable: true });
      doc.dispatchEvent(ev);
    } catch {
      /* ignore */
    }
  }, []);

  // -------- 빨리 감기 / 글자 크기 --------
  useEffect(() => {
    const w = iframeRef.current?.contentWindow as any;
    if (!w) return;
    try {
      w.__joiSetFast?.(fast);
    } catch {
      /* ignore */
    }
  }, [fast, booted, player]);

  useEffect(() => {
    const w = iframeRef.current?.contentWindow as any;
    try {
      w?.__joiSetFontScale?.(s.rpg.fontScale);
    } catch {
      /* ignore */
    }
  }, [s.rpg.fontScale, booted, player]);

  // -------- 종료 --------
  const exit = useCallback(
    (msg?: string) => {
      try {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      } catch {
        /* ignore */
      }
      stopPlayer();
      notify(msg ?? `${game?.name ?? "게임"} 종료`);
    },
    [stopPlayer, notify, game?.name],
  );
  const exitRef = useRef(exit);
  exitRef.current = exit;

  // -------- 전체 화면 --------
  const toggleFullscreen = useCallback(async (on?: boolean) => {
    try {
      if (on ?? !document.fullscreenElement) await rootRef.current?.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      /* ignore */
    }
  }, []);
  const toggleFullscreenRef = useRef(toggleFullscreen);
  toggleFullscreenRef.current = toggleFullscreen;

  useEffect(() => {
    const on = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  // -------- 자동 종료 --------
  useEffect(() => {
    if (!s.autoCloseGames) return;
    const t = window.setInterval(() => {
      if (Date.now() - lastActivity.current > s.autoCloseMinutes * 60000) exit("입력이 없어 게임을 자동 종료했습니다");
    }, 10000);
    return () => clearInterval(t);
  }, [s.autoCloseGames, s.autoCloseMinutes, exit]);

  // -------- 물리 게임패드 --------
  usePhysicalGamepad(!isFlash, s.gamepad.mapping, send, touch);

  // -------- 런처 쪽에 포커스가 있을 때 키보드 전달 --------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const w = iframeRef.current?.contentWindow;
      if (!w || w.document.hasFocus()) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const ae = document.activeElement as HTMLElement | null;
      if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.tagName === "SELECT")) return;
      send(e.code, true);
      send(e.code, false);
      touch();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [send, touch]);

  // -------- 치트 평가 --------
  const ev = useCallback<Ev>(
    (code) =>
      new Promise((resolve, reject) => {
        const w = iframeRef.current?.contentWindow;
        if (!w) return reject(new Error("게임이 실행 중이 아닙니다"));
        const id = ++evalSeq.current;
        const timer = window.setTimeout(() => {
          pending.current.delete(id);
          reject(new Error("게임이 응답하지 않습니다"));
        }, 4000);
        pending.current.set(id, { resolve, reject, timer });
        w.postMessage({ __joi: true, type: "joi-cmd", cmd: "eval", id, code }, "*");
      }),
    [],
  );

  const screenshot = () => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    const canvases = Array.from(doc.querySelectorAll("canvas")) as HTMLCanvasElement[];
    const c = canvases.sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (!c) {
      notify("캡처할 화면이 없습니다");
      return;
    }
    const out = document.createElement("canvas");
    out.width = c.width;
    out.height = c.height;
    out.getContext("2d")!.drawImage(c, 0, 0);
    out.toBlob((b) => {
      if (!b) return;
      downloadBlob(b, `${(game?.name ?? "screenshot").replace(/[\\/:*?"<>|]+/g, "_")}-${Date.now()}.png`);
      notify("스크린샷을 저장했습니다");
    }, "image/png");
  };

  const showBar = () => {
    setBarVisible(true);
    clearTimeout(barTimer.current);
    barTimer.current = window.setTimeout(() => setBarVisible(false), 3500);
  };
  useEffect(() => {
    showBar();
    return () => clearTimeout(barTimer.current);
  }, []);

  if (!player) return null;

  const gamepad = !isFlash && padVisible && !s.gamepad.hidden && (
    <VirtualGamepad
      mapping={s.gamepad.mapping}
      diagonal={s.gamepad.diagonal}
      opacity={s.gamepad.opacity}
      size={s.gamepad.size}
      swapButtons={s.gamepad.swapButtons}
      send={send}
      onActivity={touch}
    />
  );

  return (
    <div className={"player" + (barVisible ? "" : " immersive")} ref={rootRef} onPointerDown={touch}>
      {isLegacyRpg && game ? (
        <LegacyRpgPlayer game={game} onReady={onLegacyReady} onError={onLegacyError} />
      ) : isFlash && player.flash ? (
        <FlashPlayer url={player.url} ruffle={s.ruffle} />
      ) : (
        <iframe
          ref={iframeRef}
          src={player.url}
          title={game?.name ?? "게임"}
          allow="fullscreen; autoplay; gamepad; clipboard-write; clipboard-read; downloads; cross-origin-isolated"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals allow-pointer-lock allow-storage-access-by-user-activation"
        />
      )}

      <div className="edge-zone" onClick={showBar} onPointerDown={showBar} />

      {gamepad}

      <div className="top-bar" onPointerDown={(e) => e.stopPropagation()}>
        <IconButton label="게임 종료" onClick={() => exit()}>
          <ArrowLeft size={22} />
        </IconButton>
        <div className="ptitle" onClick={() => setPanel(null)}>
          {game?.name ?? "게임"}
          <small>
            {status}
            {fast ? " · 빨리 감기" : ""}
            {s.rpg.fontScale !== 100 ? ` · 글자 ${s.rpg.fontScale}%` : ""}
          </small>
        </div>
        {!isFlash && (
          <IconButton label="빨리 감기" active={fast} onClick={() => setFast(!fast)}>
            <Rabbit size={20} />
          </IconButton>
        )}
        {!isFlash && (
          <IconButton label="스크린샷" onClick={screenshot}>
            <Camera size={20} />
          </IconButton>
        )}
        {!isFlash && (
          <IconButton label="가상 게임패드" active={padVisible} onClick={() => setPadVisible(!padVisible)}>
            <Keyboard size={20} />
          </IconButton>
        )}
        <IconButton label="치트" active={panel === "cheat"} disabled={!s.enableCheats} onClick={() => (s.enableCheats ? setPanel(panel === "cheat" ? null : "cheat") : notify("설정에서 치트를 켜세요"))}>
          <Sparkles size={20} />
        </IconButton>
        <IconButton label="로그" active={panel === "logs"} onClick={() => setPanel(panel === "logs" ? null : "logs")}>
          <Terminal size={20} />
        </IconButton>
        <IconButton label={isFullscreen ? "전체 화면 종료" : "전체 화면"} onClick={() => toggleFullscreen()}>
          {isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
        </IconButton>
      </div>

      {panel && (
        <div className="panel">
          <PanelHead title={panel === "cheat" ? "치트" : "로그"} onClose={() => setPanel(null)} />
          {panel === "cheat" ? <CheatPanel ev={ev} enabled={s.enableCheats} rpg={isRPG} /> : <LogsPanel logs={logs} onClear={() => setLogs([])} onClose={() => setPanel(null)} />}
        </div>
      )}
    </div>
  );
}
