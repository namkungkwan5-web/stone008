import { useEffect, useRef, useState } from "react";
import { zipSync } from "fflate";
import { Nostalgist } from "nostalgist";
import { getFile, listPaths } from "../../lib/db";
import { DirectorySource, loadDirectoryHandle, verifyDirectoryPermission } from "../../lib/directory";
import { basename, normalizePath } from "../../lib/vfs";
import type { Game } from "../../lib/types";

type Props = { game: Game; onReady?: () => void; onError?: (message: string) => void };

// RGSS1/2/3 실행을 위한 공개 mkxp-z Emscripten 빌드.
// 배포 시에는 라이선스를 확인한 뒤 자체 호스팅 URL로 교체할 수 있다.
const CORE_JS = "https://white-axe.github.io/mkxp-z-libretro-emscripten/nostalgist-crysalis/mkxp-z_libretro.js";
const CORE_WASM = "https://white-axe.github.io/mkxp-z-libretro-emscripten/nostalgist-crysalis/mkxp-z_libretro.wasm";

async function makeGameArchive(game: Game): Promise<Blob> {
  const entries: Record<string, Uint8Array> = {};
  if (game.storageMode === "directory") {
    const handle = await loadDirectoryHandle(game.id);
    if (!handle || !(await verifyDirectoryPermission(handle))) throw new Error("게임 폴더 읽기 권한이 없습니다. 게임을 다시 연결해 주세요.");
    const source = new DirectorySource(handle);
    for (const path of await source.list()) {
      const normalized = normalizePath(path);
      if (!normalized || /\.(exe|dll|so|dylib)$/i.test(normalized)) continue;
      const blob = await source.blob(normalized);
      if (blob) entries[normalized] = new Uint8Array(await blob.arrayBuffer());
    }
  } else {
    for (const item of await listPaths(game.id)) {
      const path = normalizePath(item.path);
      if (!path || /\.(exe|dll|so|dylib)$/i.test(path)) continue;
      const file = await getFile(game.id, path);
      if (file) entries[path] = new Uint8Array(await file.data.arrayBuffer());
    }
  }
  if (!Object.keys(entries).some((p) => /^data\/system\.rv?data2?$/i.test(p) || /^data\/system\.rxdata$/i.test(p))) {
    throw new Error("RPG Maker Data/System 파일을 찾지 못했습니다. 게임 루트 폴더를 연결했는지 확인해 주세요.");
  }
  return new Blob([zipSync(entries, { level: 0 })], { type: "application/zip" });
}

export function LegacyRpgPlayer({ game, onReady, onError }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const emulatorRef = useRef<Awaited<ReturnType<typeof Nostalgist.launch>> | null>(null);
  const [status, setStatus] = useState("게임 파일을 준비하는 중…");

  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      try {
        setStatus("RGSS 게임 데이터를 mkxp-z 형식으로 준비하는 중…");
        const archive = await makeGameArchive(game);
        if (cancelled || !canvasRef.current) return;
        setStatus("RGSS mkxp-z WASM 엔진을 불러오는 중…");
        const emulator = await Nostalgist.launch({
          core: "mkxp-z",
          element: canvasRef.current,
          rom: { fileName: `${basename(game.name).replace(/[^\w가-힣.-]+/g, "_") || "game"}.mkxpz`, fileContent: archive },
          resolveCoreJs: () => CORE_JS,
          resolveCoreWasm: () => CORE_WASM,
          cache: { core: true, rom: false },
          retroarchConfig: { video_fullscreen: false },
          retroarchCoreConfig: {},
          onLog: ({ message, level }: { message: string; level: string }) => {
            if (level === "error") console.warn("[RGSS/mkxp-z]", message);
          },
        });
        if (cancelled) {
          emulator.exit({ removeCanvas: false });
          return;
        }
        emulatorRef.current = emulator;
        setStatus("준비 완료");
        onReady?.();
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        const message = `RGSS(mkxp-z) WASM 엔진 실행에 실패했습니다. 공개 엔진을 불러오려면 인터넷 연결과 CORS가 필요합니다. ${detail}`;
        setStatus(message);
        onError?.(message);
      }
    };
    void start();
    return () => {
      cancelled = true;
      try {
        emulatorRef.current?.exit({ removeCanvas: false });
      } catch {
        /* 코어가 초기화 중이면 종료할 수 없음 */
      }
      emulatorRef.current = null;
    };
  }, [game, onError, onReady]);

  return (
    <div className="legacy-rpg-player" style={{ width: "100%", height: "100%", display: "grid", placeItems: "center", background: "#090b12", position: "relative" }}>
      <canvas ref={canvasRef} style={{ maxWidth: "100%", maxHeight: "100%", imageRendering: "pixelated" }} />
      <div style={{ position: "absolute", left: 12, right: 12, bottom: 12, padding: "8px 10px", borderRadius: 8, background: "rgba(0,0,0,.68)", color: "#e5e7eb", fontSize: 12 }}>
        {status}
      </div>
    </div>
  );
}
