import type { GameType } from "./types";
import { basename, commonRoot, dirname, extname, isJunkPath, joinPath, normalizePath, stripRoot } from "./vfs";

export interface FileSource {
  list(): Promise<string[]>;
  exists(path: string): Promise<boolean>;
  text(path: string): Promise<string | null>;
}

export interface Detection {
  type: GameType;
  execPath: string;
  name: string;
  version: string;
  /** 게임 루트(공통 폴더) 안에서 실제 루트로 사용할 디렉터리 */
  baseDir: string;
  iconPath?: string;
  /** 추출 시 제거한 공통 폴더 (참고용) */
  strippedRoot?: string;
}

const EXE_EXTS = [".exe", ".sh", ".py", ".html", ".htm", ".swf"];
const AUDIO_EXT = [".ogg", ".m4a", ".mp3", ".wav", ".opus"];

export async function detectGame(src: FileSource, fallbackName = ""): Promise<Detection> {
  const rawPaths = (await src.list()).map(normalizePath).filter((p) => p && !isJunkPath(p));
  const root = commonRoot(rawPaths);
  const paths = stripRoot(rawPaths, root);
  const lower = paths.map((p) => p.toLowerCase());
  const find = (pred: (lc: string, p: string) => boolean) => {
    const i = lower.findIndex((lc, idx) => pred(lc, paths[idx]));
    return i >= 0 ? paths[i] : undefined;
  };
  const existsLc = (p: string) => lower.includes(normalizePath(p).toLowerCase());
  const readText = (p?: string) => (p ? src.text(joinPath(root, p)) : Promise.resolve(null));
  const readJSON = async (p?: string) => {
    const t = await readText(p);
    if (!t) return null;
    try {
      return JSON.parse(t.replace(/^\uFEFF/, "")) as any;
    } catch {
      return null;
    }
  };
  const readFirst = async (pred: (lc: string) => boolean, n = 4000) => {
    const hits = paths.filter((p, i) => pred(lower[i])).slice(0, n);
    for (const p of hits) {
      const t = await readText(p);
      if (t) return t;
    }
    return null;
  };

  const exes = paths.filter((p, i) => {
    const e = extname(lower[i]);
    return EXE_EXTS.includes(e) && !lower[i].includes("/_commonredist/") && !lower[i].includes("/__redist/");
  });
  const pickExe = (names: string[]) =>
    find((lc) => names.some((n) => lc.endsWith("/" + n) || lc === n) && extname(lc) === ".exe") ??
    find((lc) => !lc.includes("/") && EXE_EXTS.includes(extname(lc)));

  const detection = async (): Promise<Omit<Detection, "name" | "version" | "baseDir"> & { name?: string; version?: string; baseDir?: string }> => {
    // ---- RPG Maker MV / MZ ----
    const mvDir = existsLc("www/index.html") ? "www" : existsLc("index.html") ? "" : null;
    if (mvDir !== null) {
      const pkgPath = find((lc) => lc === (mvDir ? mvDir + "/package.json" : "package.json"));
      const pkg = await readJSON(pkgPath);
      const deps = pkg ? { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) } : {};
      const pkgStr = pkg ? JSON.stringify(pkg).toLowerCase() : "";
      const rmmz =
        "rmmzcore" in deps ||
        "rmmz" in deps ||
        existsLc(joinPath(mvDir, "js/rmmz_core.js")) ||
        pkgStr.includes("rmmz");
      const rpgmv =
        "rpgcore" in deps ||
        "rpgm" in deps ||
        existsLc(joinPath(mvDir, "js/rpg_core.js")) ||
        pkgStr.includes("rpg");
      if (rmmz || rpgmv) {
        const type: GameType = rmmz ? "rpgm_mz" : "rpgm_mv";
        const sysPath = find((lc) => lc === joinPath(mvDir, "data/system.json").toLowerCase());
        const sys = await readJSON(sysPath);
        const titleImg =
          find((lc) => lc === joinPath(mvDir, "img/system/icon.png").toLowerCase()) ??
          find((lc) => lc === joinPath(mvDir, "icon/icon.png").toLowerCase()) ??
          find((lc) => lc === joinPath(mvDir, "img/system/title1.png").toLowerCase()) ??
          find((lc) => /^img\/titles1\/.+\.(png|jpg|webp)$/.test(joinPath(mvDir, lc))) ??
          find((lc) => /^img\/system\/icon(\.|$)/.test(joinPath(mvDir, lc)));
        return {
          type,
          execPath: joinPath(mvDir, "index.html"),
          name: (sys && typeof sys.gameTitle === "string" && sys.gameTitle.trim()) || pkg?.name || "",
          version: pkg?.version || "",
          baseDir: mvDir,
          iconPath: titleImg,
        };
      }
    }

    // ---- Flash ----
    const swf = pickSwf(find, paths, lower);
    const renpy = await detectRenpy(paths, lower, readFirst, existsLc);
    if (renpy) {
      const exe = pickExe(["game.exe", "game.sh"]);
      return { type: "renpy", execPath: exe ?? renpy.exec, iconPath: renpy.icon };
    }

    // ---- RPG Maker XP / VX / VX Ace ----
    const xpData = find((lc) => /^data\/scripts\.rxdata$/.test(lc) || /^data\/system\.rxdata$/.test(lc));
    const vxData = find((lc) => /^data\/system\.rvdata$/.test(lc));
    const vxaData = find((lc) => /^data\/system\.rvdata2$/.test(lc) || /^game\.rgss3a$/.test(lc));
    if (xpData || vxData || vxaData) {
      const type: GameType = vxaData ? "rpgm_vxace" : vxData ? "rpgm_vx" : "rpgm_xp";
      const tData = await readFirst((lc) => /^data\/system\.r(v)?data2?$/.test(lc), 5);
      const title = tData ? extractRgssTitle(tData) : "";
      return {
        type,
        // Game.exe는 Windows 런처일 뿐이다. 웹/WASM과 iOS native 모두
        // 게임 루트의 RGSS 데이터 또는 압축을 기준으로 엔진을 선택한다.
        execPath: (vxaData || vxData || xpData)!,
        name: title || readIniTitle(await readText(find((lc) => lc === "game.ini"))) || "",
      };
    }
    // 압축된 스크립트만 있는 경우 (rgssad)
    const rgssAd = find((lc) => /^game\.rgss(ad|3a)$/.test(lc));
    if (rgssAd) return { type: "rpgm_xp", execPath: rgssAd };

    if (swf) {
      return { type: "flash", execPath: swf };
    }

    // ---- TyranoBuilder ----
    if (existsLc("tyrano/tyrano.js") || find((lc) => /^tyrano\/.+\.js$/.test(lc))) {
      const idx = find((lc) => lc === "index.html");
      if (idx) return { type: "tyrano", execPath: idx };
    }

    // ---- Construct 2 / 3 ----
    const construct =
      find((lc) => lc === "c3runtime/main.js") ||
      find((lc) => /^c2runtime\/runtime(\.min)?\.js$/.test(lc)) ||
      find((lc) => lc === "data.js");
    if (construct && existsLc("index.html")) {
      return { type: "construct", execPath: find((lc) => lc === "index.html")! };
    }

    // ---- Electron / NW.js ----
    const appIdx =
      find((lc) => /^resources\/app\/index\.html$/.test(lc)) ??
      find((lc) => /^resources\/app\.asar$/i.test(lc));
    if (appIdx) return { type: "electron", execPath: appIdx };
    const appPkg = await readJSON(find((lc) => /^resources\/app\/package\.json$/.test(lc)));
    if (appPkg && appPkg.main && existsLc(joinPath("resources/app", String(appPkg.main)))) {
      return { type: "electron", execPath: joinPath("resources/app", String(appPkg.main)) };
    }

    // ---- 일반 HTML ----
    const htmlIdx =
      find((lc) => lc === "index.html") ??
      find((lc) => lc === "www/index.html") ??
      find((lc) => lc === "wwwroot/index.html") ??
      find((lc) => lc === "build/web/index.html") ??
      shallowest(findAll(find, paths, lower, (lc) => /\.html?$/.test(lc)));
    if (htmlIdx) {
      return { type: "html", execPath: htmlIdx };
    }

    // ---- 실행 파일만 있는 경우 ----
    // .exe 자체를 HTML로 취급하면 Service Worker가 바이너리를 iframe에
    // 전달하게 되어 흰 화면 또는 브라우저 오류가 발생한다. 앞의 엔진
    // 구조 감지가 모두 실패한 경우에만 명시적인 미지원 타입으로 보관한다.
    const anyExe = find((lc) => !lc.includes("/") && EXE_EXTS.includes(extname(lc)));
    if (anyExe && extname(anyExe).toLowerCase() === ".exe") return { type: "windows_exe", execPath: anyExe };

    throw new Error("실행 가능한 게임 파일(HTML, EXE, SWF 등)을 찾을 수 없습니다.");
  };

  const d = await detection();
  const baseName = fallbackName ? cleanGameName(fallbackName) : root ? basename(root) : "Game";
  return {
    type: d.type,
    execPath: d.execPath,
    name: (d.name && String(d.name).trim()) || cleanGameName(baseName),
    version: (d.version && String(d.version)) || "",
    baseDir: d.baseDir ?? "",
    iconPath: d.iconPath,
    strippedRoot: root || undefined,
  };
}

function findAll(
  find: (pred: (lc: string, p: string) => boolean) => string | undefined,
  paths: string[],
  lower: string[],
  pred: (lc: string) => boolean,
) {
  return paths.filter((_, i) => pred(lower[i]));
}

function shallowest(p?: string[]) {
  if (!p || !p.length) return undefined;
  return [...p].sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b))[0];
}

function pickSwf(find: (pred: (lc: string, p: string) => boolean) => string | undefined, paths: string[], lower: string[]) {
  const swfs = paths.filter((_, i) => lower[i].endsWith(".swf"));
  if (!swfs.length) return undefined;
  const preferred = ["game.swf", "main.swf", "start.swf", "index.swf", "player.swf"];
  for (const n of preferred) {
    const hit = swfs.find((p) => basename(p).toLowerCase() === n);
    if (hit) return hit;
  }
  return shallowest(swfs);
}

async function detectRenpy(
  paths: string[],
  lower: string[],
  readFirst: (pred: (lc: string) => boolean, n?: number) => Promise<string | null>,
  existsLc: (p: string) => boolean,
): Promise<{ exec: string; icon?: string } | null> {
  const hasRenpyDir = existsLc("renpy/__init__.py") || existsLc("renpy/renpy.py") || lower.some((lc) => /^lib\/py[23]-/.test(lc));
  const rpy = paths.find((_, i) => lower[i].endsWith(".rpy") && (lower[i].startsWith("game/") || lower[i].startsWith("script.rpy")));
  const rpyc = paths.find((_, i) => lower[i].endsWith(".rpyc") && lower[i].startsWith("game/"));
  if (!hasRenpyDir && !rpy && !rpyc) return null;
  // 게임 폴더 안에 rpy가 없으면 MV 게임일 가능성 → MV 스크립트가 있으면 제외
  if (existsLc("js/rpg_core.js") || existsLc("www/js/rpg_core.js") || existsLc("js/rmmz_core.js")) return null;
  const icon =
    paths.find((_, i) => /^game\/gui\/window_icon\.png$/.test(lower[i])) ??
    paths.find((_, i) => /^icon\.(png|ico)$/.test(lower[i]));
  const exe =
    paths.find((_, i) => !lower[i].includes("/") && (lower[i] === "game.exe" || lower[i] === "game.sh" || lower[i] === "game.py")) ??
    paths.find((_, i) => !lower[i].includes("/") && lower[i].endsWith(".exe"));
  return { exec: exe ?? rpy ?? rpyc ?? "game", icon };
}

function extractRgssTitle(text: string): string {
  // RGSS 마샬 문자열 "GameTitle" 패턴 추출
  const m = text.match(/"([^"\x00-\x1f]{1,60})"\x11/);
  if (m) return m[1];
  return "";
}

function readIniTitle(ini: string | null): string {
  if (!ini) return "";
  const m = ini.match(/Title\s*=\s*(.+)/i);
  return m ? m[1].trim() : "";
}

export function cleanGameName(name: string): string {
  let n = name.replace(/\.(zip|rar|7z|tar|gz|jgp|tgz)$/i, "");
  n = n.replace(/[._-]+/g, " ").replace(/\s+/g, " ").trim();
  n = n.replace(/\s+(v|ver\.?)\s*\d+(\.\d+)*$/i, "");
  return n || "Game";
}

export { AUDIO_EXT };
