import { useEffect, useRef, useState } from "react";
import type { AppSettings } from "../../lib/types";

const RUFFLE_URLS = ["https://unpkg.com/@ruffle-rs/ruffle@0.2.1/ruffle.js", "https://cdn.jsdelivr.net/npm/@ruffle-rs/ruffle@0.2.1/ruffle.js"];

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("load failed: " + src));
    document.head.appendChild(s);
  });
}

async function ensureRuffle() {
  if ((window as any).RufflePlayer) return;
  let last: unknown;
  for (const u of RUFFLE_URLS) {
    try {
      await loadScript(u);
      await (window as any).RufflePlayer?.load?.();
      if ((window as any).RufflePlayer) return;
    } catch (e) {
      last = e;
    }
  }
  throw last ?? new Error("Ruffle를 불러올 수 없습니다");
}

/** SWF를 Ruffle(오픈소스 Flash 에뮬레이터)로 실행 */
export function FlashPlayer({ url, ruffle }: { url: string; ruffle: AppSettings["ruffle"] }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let disposed = false;
    let player: any = null;
    (async () => {
      try {
        await ensureRuffle();
        if (disposed || !hostRef.current) return;
        const R = (window as any).RufflePlayer;
        player = R.newest().createPlayer();
        player.style.width = "100%";
        player.style.height = "100%";
        player.config = {
          autoplay: "on",
          unmuteOverlay: "visible",
          logLevel: "warn",
          renderer: ruffle.renderBackend === "vulkan" ? "wgpu" : ruffle.renderBackend,
          quality: ruffle.quality,
          scale: ruffle.scaleMode,
          letterbox: ruffle.letterbox === "visible" ? "on" : ruffle.letterbox === "hidden" ? "fullscreen" : "off",
          openUrlMode: "allow",
          allowNetworking: "internal",
        };
        hostRef.current.appendChild(player);
        await player.load(url);
      } catch (e) {
        if (!disposed) setError(String((e as Error).message || e));
      }
    })();
    return () => {
      disposed = true;
      try {
        player?.remove?.();
      } catch {
        /* ignore */
      }
    };
  }, [url, ruffle]);

  return (
    <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "#000" }}>
      <div ref={hostRef} style={{ position: "absolute", inset: 0 }} />
      {error && (
        <div className="notice" style={{ position: "relative", maxWidth: 420, margin: 20, background: "#2a1b1b" }}>
          <div>
            <b>Flash 게임을 실행할 수 없습니다.</b>
            <p style={{ margin: "6px 0 0", fontSize: 13 }}>
              Flash 에뮬레이터(Ruffle)를 불러오지 못했습니다. 인터넷 연결을 확인하세요.
              <br />
              <small style={{ opacity: 0.7 }}>{error}</small>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
