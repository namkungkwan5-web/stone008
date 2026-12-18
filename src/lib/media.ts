import type { GameType } from "./types";
import { gameTypeInfo } from "./types";

const FALLBACK_ICONS: Record<string, string> = {};

/** 이미지 Blob을 정사각형 아이콘 data URL로 변환 (가운데 크롭, 256px) */
export async function makeIconDataUrl(blob: Blob, size = 256): Promise<string | null> {
  try {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(blob);
    } catch {
      bitmap = await createImageBitmap(blob, { imageOrientation: "none" } as any);
    }
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const s = Math.min(bitmap.width, bitmap.height);
    // 아이콘은 위쪽 영역을 우선 사용 (타이틀 화면 로고)
    const sx = (bitmap.width - s) / 2;
    const sy = bitmap.height > bitmap.width ? Math.min((bitmap.height - s) / 4, (bitmap.height - s)) : 0;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, sx, sy, s, s, 0, 0, size, size);
    bitmap.close?.();
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

/** 타입별 색상 원 + 게임 이름 첫 글자 SVG 아이콘 */
export function placeholderIcon(name: string, type: GameType): string {
  const key = name + type;
  if (FALLBACK_ICONS[key]) return FALLBACK_ICONS[key];
  const info = gameTypeInfo(type);
  const ch = (name.trim()[0] ?? "?").toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${info.color}"/><stop offset="1" stop-color="#1b1626"/>
  </linearGradient></defs>
  <rect width="256" height="256" fill="url(#g)"/>
  <text x="128" y="150" font-family="Roboto, 'Noto Sans KR', sans-serif" font-size="120" font-weight="700" fill="rgba(255,255,255,0.92)" text-anchor="middle">${escapeXml(ch)}</text>
  <text x="128" y="222" font-family="Roboto, 'Noto Sans KR', sans-serif" font-size="28" font-weight="500" fill="rgba(255,255,255,0.6)" text-anchor="middle" letter-spacing="4">${escapeXml(info.short)}</text>
</svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  FALLBACK_ICONS[key] = url;
  return url;
}

function escapeXml(s: string) {
  return s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function safeFileName(s: string) {
  return s.replace(/[\\/:*?"<>|]+/g, "_").trim() || "file";
}
