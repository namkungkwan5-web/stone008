import type { AppSettings } from "./types";

function hexToRgb(hex: string) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number) {
  const f = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");
  return `#${f(r)}${f(g)}${f(b)}`;
}

/** 두 색 혼합 (t=0 → a, t=1 → b) */
export function mix(a: string, b: string, t: number) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function resolveThemeMode(settings: AppSettings): "day" | "night" | "amoled" | "wallpaper" {
  if (settings.theme !== "system") return settings.theme;
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: light)").matches ? "day" : "night";
}

export function applyTheme(settings: AppSettings) {
  const root = document.documentElement;
  const mode = resolveThemeMode(settings);
  const light = mode === "day";
  root.dataset.theme = mode;
  root.dataset.scheme = light ? "light" : "dark";
  root.dataset.noAnim = String(settings.disableAnimations);
  const p = settings.primaryColor || "#D0BCFF";
  const primary = light ? mix(p, "#000000", 0.55) : p;
  root.style.setProperty("--primary", primary);
  root.style.setProperty("--on-primary", luminance(primary) > 0.55 ? "#1d1b20" : "#ffffff");
  root.style.setProperty("--primary-container", light ? mix(p, "#fef7ff", 0.68) : mix(p, mode === "amoled" ? "#000000" : "#141218", 0.22));
  root.style.setProperty("--on-primary-container", light ? mix(p, "#000000", 0.55) : mix(p, "#ffffff", 0.35));
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", light ? "#fef7ff" : mode === "amoled" ? "#000000" : "#141218");
}
