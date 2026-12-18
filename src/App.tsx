import { useEffect, useRef, useState } from "react";
import { Check, CloudOff, Lock } from "lucide-react";
import { useApp } from "./state/store";
import { applyTheme } from "./lib/theme";
import { installRipple } from "./components/common";
import { AppBar, GameLibrary, LauncherFab, TypeChips } from "./components/launcher/Launcher";
import { DialogHost } from "./components/dialogs/DialogHost";
import { GamePlayer } from "./components/player/GamePlayer";

function Snackbar() {
  const snack = useApp((s) => s.snack);
  const dismiss = useApp((s) => s.dismissSnack);
  const timer = useRef<number>(0);
  useEffect(() => {
    if (!snack) return;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(dismiss, snack.action ? 7000 : 3800);
    return () => clearTimeout(timer.current);
  }, [snack, dismiss]);
  if (!snack) return null;
  return (
    <div className="snackbar" role="status" key={snack.id}>
      <span className="txt">{snack.text}</span>
      {snack.action && (
        <button
          type="button"
          className="text-btn"
          onClick={() => {
            dismiss();
            snack.action!.run();
          }}
        >
          {snack.action.label}
        </button>
      )}
      <button type="button" className="text-btn" aria-label="닫기" onClick={dismiss}>
        <Check size={16} />
      </button>
    </div>
  );
}

function LockScreen() {
  const password = useApp((s) => s.settings.lockPassword);
  const setLocked = useApp((s) => s.setLocked);
  const [v, setV] = useState("");
  const [wrong, setWrong] = useState(false);
  const submit = () => {
    if (v === password) setLocked(false);
    else {
      setWrong(true);
      setV("");
      setTimeout(() => setWrong(false), 700);
    }
  };
  return (
    <div className="lock-screen">
      <div className="lock-card" style={wrong ? { animation: "shake 360ms" } : undefined}>
        <div className="lock-ic">
          <Lock size={40} />
        </div>
        <div style={{ textAlign: "center" }}>
          <h2 style={{ margin: 0 }}>JoiPlay Web</h2>
          <p style={{ margin: "4px 0 0", color: "var(--on-surface-variant)", fontSize: 13 }}>암호를 입력하세요</p>
        </div>
        <input
          type="password"
          autoFocus
          value={v}
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => (e.stopPropagation(), e.key === "Enter" && submit())}
          style={wrong ? { borderColor: "var(--error)" } : undefined}
        />
        {wrong && <span style={{ color: "var(--error)", fontSize: 13 }}>암호가 올바르지 않습니다</span>}
        <button type="button" className="text-btn filled" style={{ width: "100%", height: 52, justifyContent: "center" }} onClick={submit} disabled={!v}>
          잠금 해제
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const { settings, ready, locked, player, dialog, swReady, notify } = useApp();

  useEffect(() => applyTheme(settings), [settings]);
  useEffect(() => installRipple(), []);

  // Service Worker 미지원 경고
  useEffect(() => {
    if (!ready) return;
    if (!swReady && !sessionStorage.getItem("joi-nosw-warned")) {
      sessionStorage.setItem("joi-nosw-warned", "1");
      notify("Service Worker를 사용할 수 없어 게임을 실행할 수 없습니다. HTTPS 또는 localhost에서 열어 주세요.");
    }
  }, [ready, swReady, notify]);

  // Android 뒤로 가기 / 브라우저 뒤로 가기 → 열린 화면 닫기
  useEffect(() => {
    const st = useApp.getState();
    if (!st.player && !st.dialog && !st.locked) return;
    const onPop = (e: PopStateEvent) => {
      const s2 = useApp.getState();
      if (s2.player) s2.stopPlayer();
      else if (s2.dialog) s2.closeDialog();
      void e;
    };
    window.addEventListener("popstate", onPop);
    history.pushState({ joi: 1 }, "");
    return () => window.removeEventListener("popstate", onPop);
  }, [player, dialog, locked]);

  if (!ready) {
    return (
      <div className="empty" style={{ minHeight: "100dvh", justifyContent: "center" }}>
        <div className="art">
          <CloudOff size={40} strokeWidth={1.4} />
        </div>
        <p>불러오는 중…</p>
      </div>
    );
  }

  if (locked) return <LockScreen />;

  return (
    <>
      <main className="launcher" aria-hidden={!!player || !!dialog}>
        <AppBar />
        <TypeChips />
        <GameLibrary />
        <LauncherFab />
      </main>
      <DialogHost />
      {player && <GamePlayer key={player.gameId + player.startedAt} />}
      <Snackbar />
    </>
  );
}
