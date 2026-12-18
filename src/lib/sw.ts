import type { engineConfig } from "./settings";

let ready = false;

export function swSupported() {
  return typeof navigator !== "undefined" && "serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1" || location.hostname.endsWith(".manus.computer"));
}

/** Service Worker 등록. 첫 방문 시 컨트롤러가 없으면 한 번 새로고침 */
export async function ensureServiceWorker(): Promise<boolean> {
  if (!("serviceWorker" in navigator)) return false;
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      if (!sessionStorage.getItem("joi-sw-reload")) {
        sessionStorage.setItem("joi-sw-reload", "1");
        location.reload();
        return new Promise<boolean>(() => {});
      }
      await new Promise<void>((r) => {
        const t = setTimeout(r, 3000);
        navigator.serviceWorker.addEventListener("controllerchange", () => {
          clearTimeout(t);
          r();
        }, { once: true });
      });
    }
    ready = !!navigator.serviceWorker.controller;
    return ready;
  } catch (e) {
    console.warn("Service worker registration failed", e);
    return false;
  }
}

export function isSWReady() {
  return ready && !!navigator.serviceWorker.controller;
}

export function setEngineConfig(gameId: string, config: ReturnType<typeof engineConfig>) {
  const c = navigator.serviceWorker.controller;
  if (c) c.postMessage({ type: "joi-set-config", gameId, config });
}

export function dropEngineConfig(gameId: string) {
  const c = navigator.serviceWorker.controller;
  if (c) c.postMessage({ type: "joi-drop-config", gameId });
}

export function gameUrl(gameId: string, execPath: string) {
  const enc = execPath
    .replace(/^\/+/, "")
    .split("/")
    .map((s) => encodeURIComponent(s))
    .join("/");
  return `/__joi/${encodeURIComponent(gameId)}/${enc}`;
}
