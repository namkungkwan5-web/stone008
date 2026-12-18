import { useCallback, useEffect, useRef, useState } from "react";
import type { PadButton } from "../../lib/types";

function capture(el: HTMLElement, id: number) {
  try {
    el.setPointerCapture(id);
  } catch {
    /* 합성 이벤트 등 */
  }
}

type Dir = "up" | "down" | "left" | "right";
const DIRS: Dir[] = ["up", "down", "left", "right"];

export interface PadProps {
  mapping: Record<PadButton, string>;
  diagonal: boolean;
  opacity: number;
  size: number;
  swapButtons: boolean;
  send: (code: string, down: boolean) => void;
  onActivity: () => void;
}

/** 방향 계산: 방향키 패드 중심 기준 벡터 */
function dirsFrom(cx: number, cy: number, x: number, y: number, diagonal: boolean): Dir[] {
  const dx = x - cx;
  const dy = y - cy;
  const r = Math.hypot(dx, dy);
  if (r < 12) return [];
  const ang = Math.atan2(dy, dx) * (180 / Math.PI); // -180..180, 아래쪽 양수
  const near = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180) < 30;
  const out: Dir[] = [];
  const right = near(ang, 0);
  const down = near(ang, 90);
  const left = near(ang, 180);
  const up = near(ang, -90);
  if (diagonal) {
    if (up) out.push("up");
    if (down) out.push("down");
    if (left) out.push("left");
    if (right) out.push("right");
  } else {
    if (Math.abs(dx) > Math.abs(dy)) out.push(dx > 0 ? "right" : "left");
    else out.push(dy > 0 ? "down" : "up");
  }
  return out;
}

export function VirtualGamepad({ mapping, diagonal, opacity, size, swapButtons, send, onActivity }: PadProps) {
  const dpadRef = useRef<HTMLDivElement>(null);
  const active = useRef(new Set<Dir>());
  const [pressed, setPressed] = useState<Set<Dir>>(new Set());
  const dpadPointer = useRef<number | null>(null);
  const held = useRef(new Map<number, string>()); // pointerId → code

  const setDirs = useCallback(
    (next: Dir[]) => {
      const cur = active.current;
      for (const d of DIRS) {
        const has = cur.has(d);
        const want = next.includes(d);
        if (has && !want) send(mapping[d], false);
        if (!has && want) send(mapping[d], true);
      }
      active.current = new Set(next);
      setPressed(new Set(next));
    },
    [mapping, send],
  );

  const releaseAll = useCallback(() => {
    setDirs([]);
    for (const code of held.current.values()) send(code, false);
    held.current.clear();
    dpadPointer.current = null;
  }, [send, setDirs]);

  useEffect(() => {
    const onBlur = () => releaseAll();
    const onVis = () => document.hidden && releaseAll();
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVis);
      releaseAll();
    };
  }, [releaseAll]);

  const pos = (e: React.PointerEvent) => {
    const r = dpadRef.current!.getBoundingClientRect();
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, x: e.clientX, y: e.clientY };
  };

  const onDpadDown = (e: React.PointerEvent) => {
    e.preventDefault();
    if (dpadPointer.current !== null) return;
    dpadPointer.current = e.pointerId;
    capture(e.currentTarget as HTMLElement, e.pointerId);
    onActivity();
    const p = pos(e);
    setDirs(dirsFrom(p.cx, p.cy, p.x, p.y, diagonal));
  };
  const onDpadMove = (e: React.PointerEvent) => {
    if (dpadPointer.current !== e.pointerId) return;
    const p = pos(e);
    setDirs(dirsFrom(p.cx, p.cy, p.x, p.y, diagonal));
  };
  const onDpadUp = (e: React.PointerEvent) => {
    if (dpadPointer.current !== e.pointerId) return;
    dpadPointer.current = null;
    setDirs([]);
  };

  const btn = (id: PadButton) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      capture(e.currentTarget as HTMLElement, e.pointerId);
      const code = mapping[id];
      held.current.set(e.pointerId, code);
      e.currentTarget.classList.add("down");
      onActivity();
      send(code, true);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.stopPropagation();
      e.currentTarget.classList.remove("down");
      const code = held.current.get(e.pointerId);
      if (code) {
        held.current.delete(e.pointerId);
        send(code, false);
      }
    },
    onPointerCancel: (e: React.PointerEvent) => {
      e.currentTarget.classList.remove("down");
      const code = held.current.get(e.pointerId);
      if (code) {
        held.current.delete(e.pointerId);
        send(code, false);
      }
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const style = { ["--pad-alpha" as string]: (opacity / 100).toFixed(2), ["--pad-size" as string]: (size / 100).toFixed(2) };
  const d = (dir: Dir) => "gp-btn gp-dir " + dir + (pressed.has(dir) ? " down" : "");
  const [leftBtn, rightBtn] = swapButtons ? (["a", "b"] as const) : (["b", "a"] as const);

  return (
    <div className="gamepad" style={style} onPointerDown={onActivity}>
      <div
        className="gp-cluster gp-dpad"
        ref={dpadRef}
        onPointerDown={onDpadDown}
        onPointerMove={onDpadMove}
        onPointerUp={onDpadUp}
        onPointerCancel={onDpadUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className={d("up")} aria-label="위">▲</div>
        <div className={d("down")} aria-label="아래">▼</div>
        <div className={d("left")} aria-label="왼쪽">◀</div>
        <div className={d("right")} aria-label="오른쪽">▶</div>
      </div>

      <div className="gp-cluster gp-buttons">
        <button type="button" className="gp-btn gp-shoulder" style={{ left: 30, top: -42 }} {...btn("l")} aria-label="L">
          L
        </button>
        <button type="button" className="gp-btn gp-shoulder" style={{ right: 6, top: -42 }} {...btn("r")} aria-label="R">
          R
        </button>
        <button type="button" className="gp-btn gp-xy" style={{ left: 0, top: 62 }} {...btn("y")} aria-label="Y">
          Y
        </button>
        <button type="button" className="gp-btn gp-xy" style={{ left: 68, top: 0 }} {...btn("x")} aria-label="X">
          X
        </button>
        <button type="button" className="gp-btn gp-small" style={{ right: 0, top: 6 }} {...btn("z")} aria-label="Z">
          Z
        </button>
        <button type="button" className="gp-btn gp-small" style={{ left: 4, top: 112 }} {...btn("c")} aria-label="C">
          C
        </button>
        <button type="button" className="gp-btn gp-ab" style={{ right: 0, bottom: 0 }} {...btn(rightBtn)} aria-label={rightBtn.toUpperCase()}>
          {rightBtn.toUpperCase()}
        </button>
        <button type="button" className="gp-btn gp-ab" style={{ left: 64, bottom: 0 }} {...btn(leftBtn)} aria-label={leftBtn.toUpperCase()}>
          {leftBtn.toUpperCase()}
        </button>
      </div>

      <div className="gp-center">
        <button type="button" className="gp-btn gp-small" {...btn("select")} aria-label="Select">
          SELECT
        </button>
        <button type="button" className="gp-btn gp-small" {...btn("start")} aria-label="Start">
          START
        </button>
      </div>
    </div>
  );
}

/** 물리 게임패드(XInput 표준 배치) → 키 매핑 */
const PAD_STANDARD: Record<number, PadButton> = {
  0: "a",
  1: "b",
  2: "x",
  3: "y",
  4: "l",
  5: "r",
  8: "select",
  9: "start",
  12: "up",
  13: "down",
  14: "left",
  15: "right",
};

export function usePhysicalGamepad(enabled: boolean, mapping: Record<PadButton, string>, send: (code: string, down: boolean) => void, onActivity: () => void) {
  useEffect(() => {
    if (!enabled) return;
    let raf = 0;
    const prev = new Map<string, boolean>();
    const prevPid = new Map<string, PadButton>();
    const loop = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const pad of pads) {
        if (!pad) continue;
        for (const [idxStr, pid] of Object.entries(PAD_STANDARD)) {
          const idx = Number(idxStr);
          const b = pad.buttons[idx];
          const on = !!b && (b.pressed || b.value > 0.5);
          const k = "b" + pad.index + "_" + idx;
          prevPid.set(k, pid);
          const was = prev.get(k) ?? false;
          if (on !== was) {
            prev.set(k, on);
            if (pid) send(mapping[pid], on);
            if (on) onActivity();
          }
        }
        // 아날로그 스틱 → 방향
        const ax = pad.axes[0] ?? 0;
        const ay = pad.axes[1] ?? 0;
        const dirs: [PadButton, boolean][] = [
          ["left", ax < -0.45],
          ["right", ax > 0.45],
          ["up", ay < -0.45],
          ["down", ay > 0.45],
        ];
        for (const [pid, on] of dirs) {
          const k = "a" + pad.index + "_" + pid;
          prevPid.set(k, pid);
          const was = prev.get(k) ?? false;
          if (on !== was) {
            prev.set(k, on);
            send(mapping[pid], on);
            if (on) onActivity();
          }
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      for (const [k, on] of prev) {
        const pid = prevPid.get(k);
        if (on && pid) send(mapping[pid], false);
      }
    };
  }, [enabled, mapping, send, onActivity]);
}
