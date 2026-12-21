import { useEffect, useRef, useState } from "react";
import { Nostalgist } from "nostalgist";
import { getFile, listPaths } from "../../lib/db";
import { DirectorySource, loadDirectoryHandle, verifyDirectoryPermission } from "../../lib/directory";
import { buildZip, type ZipEntry } from "../../lib/jgp";
import { getNativeRgssBridge, type NativeRgssBridge } from "../../lib/native-rgss";
import { basename, normalizePath } from "../../lib/vfs";
import type { Game } from "../../lib/types";

type Props = { game: Game; onReady?: () => void; onError?: (message: string) => void };

// RGSS1/2/3 실행을 위한 공개 mkxp-z Emscripten 빌드.
// 배포 시에는 라이선스를 확인한 뒤 자체 호스팅 URL로 교체할 수 있다.
const CORE_JS = "https://white-axe.github.io/mkxp-z-libretro-emscripten/nostalgist-crysalis/mkxp-z_libretro.js";
const CORE_WASM = "https://white-axe.github.io/mkxp-z-libretro-emscripten/nostalgist-crysalis/mkxp-z_libretro.wasm";

async function makeGameArchive(game: Game): Promise<Blob> {
  const paths: string[] = [];
  let source: DirectorySource | null = null;
  if (game.storageMode === "directory") {
    const handle = await loadDirectoryHandle(game.id);
    if (!handle || !(await verifyDirectoryPermission(handle))) throw new Error("게임 폴더 읽기 권한이 없습니다. 게임을 다시 연결해 주세요.");
    source = new DirectorySource(handle);
    paths.push(...(await source.list()).map(normalizePath));
  } else {
    paths.push(...(await listPaths(game.id)).map((item) => normalizePath(item.path)));
  }
  const usablePaths = paths.filter((path) => path && !/\.(exe|dll|so|dylib)$/i.test(path));
  const hasRgssData = usablePaths.some((p) => /^data\/system\.rv?data2?$/i.test(p) || /^data\/system\.rxdata$/i.test(p));
  const hasRgssArchive = usablePaths.some((p) => /^game\.rgss(ad|3a)$/i.test(p));
  if (!hasRgssData && !hasRgssArchive) {
    throw new Error("RPG Maker Data/System 또는 Game.rgss 압축을 찾지 못했습니다. 게임 루트 폴더를 연결했는지 확인해 주세요.");
  }
  async function* entries(): AsyncGenerator<ZipEntry> {
    for (const path of usablePaths) {
      const blob = source ? await source.blob(path) : (await getFile(game.id, path))?.data;
      if (blob) yield { path, data: blob };
    }
  }
  // RGSS는 압축보다 안정적인 순차 읽기가 중요하므로 전체 파일을 저장 방식으로 묶는다.
  return buildZip(entries(), undefined, { storeAll: true });
}

export function LegacyRpgPlayer({ game, onReady, onError }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const emulatorRef = useRef<Awaited<ReturnType<typeof Nostalgist.launch>> | null>(null);
  const nativeRef = useRef<NativeRgssBridge | null>(null);
  const [status, setStatus] = useState("게임 파일을 준비하는 중…");

  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      try {
        const native = getNativeRgssBridge();
        const nativeRoot = native ? await native.resolveGameRoot(game.id) : null;
        if (native && nativeRoot) {
          setStatus("네이티브 RGSS 엔진으로 원본 게임 폴더를 여는 중…");
          await native.launch({ gameId: game.id, gameType: game.type as "rpgm_xp" | "rpgm_vx" | "rpgm_vxace", title: game.name, rootPath: nativeRoot });
          nativeRef.current = native;
          setStatus("네이티브 RGSS 준비 완료");
          onReady?.();
          return;
        }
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
        void nativeRef.current?.stop().catch(() => {});
      } catch {
        /* 코어가 초기화 중이면 종료할 수 없음 */
      }
      emulatorRef.current = null;
      nativeRef.current = null;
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
