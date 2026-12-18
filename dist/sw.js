/* JoiPlay Web — Service Worker
 * /__joi/<gameId>/<path>  → IndexedDB의 게임 파일 서빙 (JoiPlay의 가상 파일 시스템 대응)
 *   ?list=1  → 디렉터리 목록 JSON (fs.readdirSync)
 *   ?write=1 (POST) → 파일 쓰기 (fs.writeFileSync, MV/MZ 데스크탑 세이브)
 * HTML 응답에는 게임 브리지 스크립트와 게임별 설정을 주입한다.
 */

const DB_NAME = "joiplay-web";
const DB_VERSION = 1;
const PREFIX = "/__joi/";

let dbPromise = null;
let bridgePromise = null;
let overridesPromise = null;
const configCache = new Map();

self.addEventListener("install", (e) => {
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(self.clients.claim());
});

self.addEventListener("message", (e) => {
  const data = e.data || {};
  if (data.type === "joi-set-config" && data.gameId) {
    configCache.set(data.gameId, data.config);
    kvPut(`engine:${data.gameId}`, data.config).catch(() => {});
    e.source && e.source.postMessage && e.source.postMessage({ type: "joi-config-saved", gameId: data.gameId });
  }
  if (data.type === "joi-drop-config" && data.gameId) {
    configCache.delete(data.gameId);
  }
  if (data.type === "joi-clear-bridge") {
    bridgePromise = null;
    overridesPromise = null;
  }
});

// ---------------- IndexedDB ----------------

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains("games")) d.createObjectStore("games", { keyPath: "id" });
        if (!d.objectStoreNames.contains("files")) {
          const s = d.createObjectStore("files", { keyPath: "key" });
          s.createIndex("gameId", "gameId");
        }
        if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv", { keyPath: "key" });
      };
      req.onsuccess = () => {
        req.result.onclose = () => (dbPromise = null);
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function idbReq(fn) {
  const d = await openDb();
  return new Promise((resolve, reject) => {
    const tx = fn(d);
    tx.oncomplete = () => resolve(tx.__result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function fileGet(key) {
  const d = await openDb();
  return new Promise((resolve, reject) => {
    const req = d.transaction("files", "readonly").objectStore("files").get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function gameGet(id) {
  const d = await openDb();
  return new Promise((resolve, reject) => {
    const req = d.transaction("games", "readonly").objectStore("games").get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function kvGet(key) {
  const d = await openDb();
  return new Promise((resolve, reject) => {
    const req = d.transaction("kv", "readonly").objectStore("kv").get(key);
    req.onsuccess = () => resolve(req.result ? req.result.value : undefined);
    req.onerror = () => reject(req.error);
  });
}

async function kvPut(key, value) {
  await idbReq((d) => d.transaction("kv", "readwrite").objectStore("kv").put({ key, value }));
}

async function directoryHandleGet(gameId) {
  return kvGet(`directory-handle:${gameId}`);
}

async function handleFileAt(root, path) {
  let current = root;
  const parts = path.replace(/^\/+/, "").split("/").filter(Boolean);
  const name = parts.pop();
  if (!name) return null;
  for (const part of parts) current = await current.getDirectoryHandle(part);
  const fileHandle = await current.getFileHandle(name);
  const file = await fileHandle.getFile();
  return { path, size: file.size, mtime: file.lastModified, data: file };
}

async function directoryFileGet(gameId, path) {
  const handle = await directoryHandleGet(gameId);
  if (!handle) return null;
  try {
    return await handleFileAt(handle, path);
  } catch {
    return null;
  }
}

async function filePut(rec) {
  await idbReq((d) => d.transaction("files", "readwrite").objectStore("files").put(rec));
}

async function fileDelete(key) {
  await idbReq((d) => d.transaction("files", "readwrite").objectStore("files").delete(key));
}

async function listDir(gameId, dir) {
  const game = await gameGet(gameId);
  if (game && game.storageMode === "directory") {
    const handle = await directoryHandleGet(gameId);
    if (handle) {
      const entries = new Set();
      const files = [];
      let current = handle;
      try {
        for (const part of dir.split("/").filter(Boolean)) current = await current.getDirectoryHandle(part);
        for await (const [name, child] of current.entries()) {
          entries.add(name);
          if (child.kind === "file") {
            const f = await child.getFile();
            files.push({ name, size: f.size, mtime: f.lastModified });
          }
        }
        return { entries: Array.from(entries).sort(), files };
      } catch {
        // 권한이 철회됐거나 폴더가 변경된 경우 IndexedDB 경로로 계속 시도한다.
      }
    }
  }
  const d = await openDb();
  return new Promise((resolve, reject) => {
    const out = new Set();
    const files = [];
    const prefix = dir ? dir + "/" : "";
    const req = d.transaction("files", "readonly").objectStore("files").index("gameId").openCursor(gameId);
    req.onsuccess = () => {
      const cur = req.result;
      if (!cur) return resolve({ entries: Array.from(out).sort(), files });
      const p = cur.value.path;
      if (p.toLowerCase().startsWith(prefix.toLowerCase())) {
        const rest = p.slice(prefix.length);
        const slash = rest.indexOf("/");
        const name = slash >= 0 ? rest.slice(0, slash) : rest;
        out.add(name);
        if (slash < 0) files.push({ name, size: cur.value.size, mtime: cur.value.mtime });
      }
      cur.continue();
    };
    req.onerror = () => reject(req.error);
  });
}

// ---------------- MIME ----------------

const MIME = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  js: "application/javascript; charset=utf-8",
  mjs: "application/javascript; charset=utf-8",
  cjs: "application/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  css: "text/css; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  xml: "application/xml; charset=utf-8",
  fnt: "text/xml; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  opus: "audio/ogg",
  webm: "video/webm",
  mp4: "video/mp4",
  m4v: "video/mp4",
  ogv: "video/ogg",
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
  eot: "application/vnd.ms-fontobject",
  swf: "application/x-shockwave-flash",
  wasm: "application/wasm",
  rpy: "text/plain; charset=utf-8",
};

function mimeFor(path) {
  const m = path.toLowerCase().match(/\.([a-z0-9]+)$/);
  return (m && MIME[m[1]]) || "application/octet-stream";
}

const EXT_ALTERNATIVES = {
  png: ["jpg", "jpeg", "webp"],
  jpg: ["png", "jpeg", "webp"],
  jpeg: ["png", "jpg", "webp"],
  webp: ["png", "jpg"],
  ogg: ["m4a", "mp3", "wav"],
  m4a: ["ogg", "mp3", "wav"],
  mp3: ["ogg", "m4a", "wav"],
  wav: ["ogg", "m4a", "mp3"],
  webm: ["mp4", "ogg"],
  mp4: ["webm"],
  json: ["js"],
  js: ["json"],
};

function swapExt(path, ext) {
  return path.replace(/\.[a-z0-9]+$/i, "." + ext);
}

// ---------------- 패치/브리지 ----------------

async function getBridge() {
  if (!bridgePromise) {
    bridgePromise = (async () => {
      try {
        const res = await fetch("/engine/joi-bridge.js");
        if (!res.ok) return "";
        return await res.text();
      } catch {
        return "";
      }
    })();
  }
  return bridgePromise;
}

async function getOverrides() {
  if (!overridesPromise) {
    overridesPromise = (async () => {
      try {
        const res = await fetch("/engine/overrides.json");
        if (!res.ok) return [];
        return await res.json();
      } catch {
        return [];
      }
    })();
  }
  return overridesPromise;
}

function applyOverrides(src, overrides) {
  let out = src;
  for (const o of overrides) {
    if (typeof o.string === "string" && typeof o.override === "string" && out.includes(o.string)) {
      out = out.split(o.string).join(o.override);
    }
  }
  return out;
}

function escapeScript(s) {
  return s.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
}

function injectHtml(html, configJson, bridge) {
  const headTag = html.match(/<head(\s[^>]*)?>/i);
  const inject =
    `<script>window.__JOI_CONFIG__=${escapeScript(configJson)};</script>` +
    `<script data-joi-bridge>(function(){${bridge}})();</script>`;
  if (headTag && headTag.index !== undefined) {
    const at = headTag.index + headTag[0].length;
    return html.slice(0, at) + inject + html.slice(at);
  }
  const htmlTag = html.match(/<html(\s[^>]*)?>/i);
  if (htmlTag && htmlTag.index !== undefined) {
    const at = htmlTag.index + htmlTag[0].length;
    return html.slice(0, at) + inject + html.slice(at);
  }
  return inject + html;
}

// ---------------- 요청 처리 ----------------

async function lookup(gameId, path) {
  const p = path.replace(/^\/+/, "");
  const direct = await fileGet(`${gameId}|${p.toLowerCase()}`);
  if (direct) return direct;
  const linked = await directoryFileGet(gameId, p);
  if (linked) return linked;
  const alt = p.replace(/\.[a-z0-9]+$/i, (m) => m.toLowerCase());
  if (alt !== p) {
    const r = await fileGet(`${gameId}|${alt.toLowerCase()}`);
    if (r) return r;
    const linkedAlt = await directoryFileGet(gameId, alt);
    if (linkedAlt) return linkedAlt;
  }
  return null;
}

async function resolveFile(gameId, path) {
  let p = path;
  if (!p || p.endsWith("/")) p = p + "index.html";
  const hit = await lookup(gameId, p);
  if (hit) return hit;
  const m = p.match(/\.([a-z0-9]+)$/i);
  if (m) {
    const alts = EXT_ALTERNATIVES[m[1].toLowerCase()] || [];
    for (const ext of alts) {
      const r = await lookup(gameId, swapExt(p, ext));
      if (r) return r;
    }
  }
  // index.html이 없는 디렉터리 → index.htm / default.html
  if (/index\.html$/i.test(p)) {
    const dir = p.slice(0, p.length - "index.html".length);
    for (const name of ["index.htm", "default.html", "game.html"]) {
      const r = await lookup(gameId, dir + name);
      if (r) return r;
    }
  }
  return null;
}

async function getConfig(gameId) {
  if (configCache.has(gameId)) return configCache.get(gameId);
  const c = (await kvGet(`engine:${gameId}`)) || {};
  configCache.set(gameId, c);
  return c;
}

function rangeResponse(blob, mime, request, path) {
  const range = request.headers.get("range");
  const headers = new Headers({
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-cache",
    "X-Joi-Path": encodeURIComponent(path),
  });
  if (!range) {
    return new Response(blob, { status: 200, headers });
  }
  const m = range.match(/bytes=(\d*)-(\d*)/);
  if (!m) return new Response(blob, { status: 200, headers });
  let start = m[1] ? parseInt(m[1], 10) : NaN;
  let end = m[2] ? parseInt(m[2], 10) : NaN;
  const size = blob.size;
  if (isNaN(start) && isNaN(end)) return new Response(blob, { status: 200, headers });
  if (isNaN(start)) {
    start = Math.max(0, size - end);
    end = size - 1;
  } else if (isNaN(end) || end >= size) {
    end = size - 1;
  }
  if (start >= size || start > end) {
    headers.set("Content-Range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(blob.slice(start, end + 1), { status: 206, headers });
}

async function serveFile(event, gameId, path) {
  const url = new URL(event.request.url);
  const isHead = event.request.method === "HEAD";

  if (url.searchParams.get("list") === "1") {
    const dir = path.replace(/\/+$/, "");
    const r = await listDir(gameId, dir);
    return json({ ok: true, dir, entries: r.entries, files: r.files });
  }

  if (event.request.method === "POST" && url.searchParams.get("write") === "1") {
    const game = await gameGet(gameId);
    if (!game) return json({ ok: false, error: "game not found" }, 404);
    const body = await event.request.arrayBuffer();
    const p = path.replace(/^\/+/, "");
    await filePut({
      key: `${gameId}|${p.toLowerCase()}`,
      gameId,
      path: p,
      size: body.byteLength,
      mtime: Date.now(),
      data: new Blob([body], { type: mimeFor(p) }),
    });
    return json({ ok: true, size: body.byteLength });
  }

  if (event.request.method === "DELETE") {
    const p = path.replace(/^\/+/, "");
    await fileDelete(`${gameId}|${p.toLowerCase()}`);
    return json({ ok: true });
  }

  const rec = await resolveFile(gameId, path);
  if (!rec) {
    return new Response(`File not found: ${path}`, {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" },
    });
  }
  const mime = rec.data.type && rec.data.type !== "application/octet-stream" ? rec.data.type : mimeFor(rec.path);

  if (/^text\/html/i.test(mime) && !isHead) {
    const config = await getConfig(gameId);
    const game = await gameGet(gameId);
    const bridge = await getBridge();
    const html = await rec.data.text();
    const cfg = Object.assign({}, config, {
      gameId,
      gameType: game ? game.type : "html",
      execPath: rec.path,
      title: game ? game.name : "",
    });
    const body = injectHtml(html, JSON.stringify(cfg), bridge);
    return new Response(body, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" },
    });
  }

  if (/(javascript|json)/i.test(mime) && !isHead) {
    const config = await getConfig(gameId);
    if (config.postloadScripts !== false) {
      const overrides = await getOverrides();
      if (overrides.length) {
        const src = await rec.data.text();
        const patched = applyOverrides(src, overrides);
        if (patched !== src) {
          return new Response(patched, {
            status: 200,
            headers: { "Content-Type": mime, "Cache-Control": "no-cache", "X-Joi-Patched": "1" },
          });
        }
      }
    }
  }

  if (isHead) {
    return new Response(null, {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Length": String(rec.data.size),
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-cache",
      },
    });
  }
  return rangeResponse(rec.data, mime, event.request, rec.path);
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache" },
  });
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(PREFIX)) return;
  if (event.request.method !== "GET" && event.request.method !== "HEAD" && event.request.method !== "POST" && event.request.method !== "DELETE") return;
  event.respondWith(
    (async () => {
      const rest = decodeURIComponent(url.pathname.slice(PREFIX.length));
      const slash = rest.indexOf("/");
      const gameId = slash < 0 ? rest : rest.slice(0, slash);
      const path = slash < 0 ? "" : rest.slice(slash + 1);
      if (!gameId) return new Response("No game", { status: 400 });
      try {
        return await serveFile(event, gameId, path);
      } catch (err) {
        return new Response("JoiPlay SW error: " + (err && err.message ? err.message : String(err)), {
          status: 500,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }
    })(),
  );
});
