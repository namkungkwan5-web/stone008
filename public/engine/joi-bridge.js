/* JoiPlay Web engine bridge
 * RPG Maker MV/MZ, HTML, TyranoBuilder, Construct 게임에 주입되어
 * JoiPlay(Android)의 JoiMV.js / nwjsapi.js / node_wrapper 와 같은 역할을 합니다.
 * - 가상 게임패드 입력 → 키보드 이벤트
 * - NW.js / Node.js(process, require fs/path/os/nw.gui) 에뮬레이션
 * - localStorage 게임별 네임스페이스
 * - 빠른 진행, 글꼴 크기, 부드러운 스케일링, 창 크기, WebGL 강제
 * - 오디오 잠금 해제, 클립보드 복사, 로그 전달, 다운로드 중계
 */
var CFG = window.__JOI_CONFIG__ || {};
var GID = String(CFG.gameId || "");
var ROOT = "/__joi/" + encodeURIComponent(GID) + "/";
var VROOT = "/game";
var EXEC = String(CFG.execPath || "index.html").replace(/^\/+/, "");
var MAIN_FILE = VROOT + "/" + EXEC;

function post(type, payload) {
  try {
    window.parent.postMessage(Object.assign({ __joi: true, type: type, gameId: GID }, payload || {}), "*");
  } catch (e) {}
}

function encodePath(p) {
  return p
    .split("/")
    .map(function (seg) {
      return encodeURIComponent(seg);
    })
    .join("/");
}

// ---------------- 로그 ----------------

function fmtArg(a) {
  if (typeof a === "string") return a;
  if (a instanceof Error) return a.stack || a.message;
  try {
    return JSON.stringify(a);
  } catch (e) {
    return String(a);
  }
}

["log", "warn", "error", "info"].forEach(function (level) {
  var orig = console[level] ? console[level].bind(console) : function () {};
  console[level] = function () {
    post("joi-log", { level: level, args: Array.prototype.slice.call(arguments).map(fmtArg) });
    orig.apply(null, arguments);
  };
});

window.addEventListener(
  "error",
  function (e) {
    post("joi-log", { level: "error", args: [String(e.message) + (e.filename ? " (" + e.filename.split("/").pop() + ":" + e.lineno + ")" : "")] });
  },
  true,
);
window.addEventListener("unhandledrejection", function (e) {
  var r = e.reason;
  post("joi-log", { level: "error", args: ["Unhandled rejection: " + (r && r.stack ? r.stack : String(r))] });
});

// ---------------- 경로 ----------------

var pathMod = (function () {
  function normalize(p) {
    p = String(p == null ? "" : p).replace(/\\/g, "/");
    var abs = p.charAt(0) === "/";
    var out = [];
    var parts = p.split("/");
    for (var i = 0; i < parts.length; i++) {
      var seg = parts[i];
      if (!seg || seg === ".") continue;
      if (seg === "..") {
        if (out.length && out[out.length - 1] !== "..") out.pop();
        else if (!abs) out.push("..");
      } else out.push(seg);
    }
    return (abs ? "/" : "") + out.join("/");
  }
  function join() {
    var parts = Array.prototype.slice.call(arguments).filter(function (x) {
      return x != null && x !== "";
    });
    return normalize(parts.join("/"));
  }
  function dirname(p) {
    var n = normalize(p);
    var i = n.lastIndexOf("/");
    if (i < 0) return ".";
    if (i === 0) return "/";
    return n.slice(0, i);
  }
  function basename(p, ext) {
    var n = normalize(p);
    var b = n.slice(n.lastIndexOf("/") + 1);
    if (ext && b.slice(-ext.length) === ext) b = b.slice(0, -ext.length);
    return b;
  }
  function extname(p) {
    var b = basename(p);
    var i = b.lastIndexOf(".");
    return i <= 0 ? "" : b.slice(i);
  }
  function resolve() {
    var args = Array.prototype.slice.call(arguments);
    var last = args[args.length - 1];
    var res = /^\//.test(String(last)) ? "" : VROOT + "/";
    for (var i = 0; i < args.length; i++) {
      var a = String(args[i]).replace(/\\/g, "/");
      if (i > 0 && res && res !== "/" && res.slice(-1) !== "/") res += "/";
      res += a;
    }
    return normalize(res);
  }
  function relative(from, to) {
    var f = normalize(resolve(from)).split("/");
    var t = normalize(resolve(to)).split("/");
    var i = 0;
    while (i < f.length && f[i] === t[i]) i++;
    return t
      .slice(i)
      .map(function () {
        return "";
      })
      .join(".." + "/")
      .concat(t.slice(i).join("/"))
      .replace(/^\//, "");
  }
  function parse(p) {
    var n = normalize(p);
    var base = basename(n);
    var ext = extname(n);
    return { root: n.charAt(0) === "/" ? "/" : "", dir: dirname(n), base: base, ext: ext, name: base.slice(0, base.length - ext.length) };
  }
  function format(o) {
    return normalize((o.dir ? o.dir + "/" : "") + (o.base || (o.name || "") + (o.ext || "")));
  }
  function isAbsolute(p) {
    return /^\//.test(String(p)) || /^[a-zA-Z]:[\\/]/.test(String(p));
  }
  var m = {
    sep: "/",
    delimiter: ":",
    normalize: normalize,
    join: join,
    dirname: dirname,
    basename: basename,
    extname: extname,
    resolve: resolve,
    relative: relative,
    parse: parse,
    format: format,
    isAbsolute: isAbsolute,
  };
  m.posix = m;
  m.win32 = m;
  return m;
})();

function gameRelPath(p) {
  var s = String(p).replace(/\\/g, "/");
  var cwd = pathMod.dirname(MAIN_FILE);
  if (/^[a-zA-Z]:[\\/]/.test(s)) s = VROOT + "/" + s.slice(3); // 드라이브 경로는 게임 루트 기준
  else if (s.charAt(0) !== "/") s = cwd + "/" + s;
  s = pathMod.normalize(s);
  if (s.indexOf(VROOT + "/") === 0) return s.slice(VROOT.length + 1);
  if (s === VROOT) return "";
  return s.replace(/^\/+/, "");
}

function urlFor(rel) {
  return ROOT + encodePath(rel);
}

// ---------------- 동기 XHR ----------------

function syncXhr(method, url, body, binary) {
  var xhr = new XMLHttpRequest();
  xhr.open(method, url, false);
  if (binary) xhr.responseType = "arraybuffer";
  try {
    xhr.send(body || null);
  } catch (e) {
    return { status: 0, text: "", bytes: null, error: e };
  }
  var bytes = null;
  if (binary) bytes = xhr.response ? new Uint8Array(xhr.response) : new Uint8Array(0);
  return { status: xhr.status, text: xhr.responseText || "", bytes: bytes, length: xhr.getResponseHeader("Content-Length") };
}

// ---------------- Buffer ----------------

function utf8Decode(u8) {
  try {
    return new TextDecoder("utf-8").decode(u8);
  } catch (e) {
    return "";
  }
}
function utf8Encode(str) {
  return new TextEncoder().encode(String(str));
}
function b64Decode(s) {
  var bin = atob(String(s).replace(/[\s]/g, ""));
  var u8 = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
function b64Encode(u8) {
  var s = "";
  for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function hexDecode(s) {
  var u8 = new Uint8Array(s.length / 2);
  for (var i = 0; i < u8.length; i++) u8[i] = parseInt(s.substr(i * 2, 2), 16);
  return u8;
}

function asBuffer(u8) {
  if (!u8 || typeof u8 !== "object") return u8;
  if (!u8.__joiBuf) {
    try {
      Object.defineProperty(u8, "__joiBuf", { value: true, enumerable: false });
      u8.toString = function (enc) {
        if (enc === "base64") return b64Encode(u8);
        if (enc === "hex") return Array.prototype.map.call(u8, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
        if (enc === "latin1" || enc === "binary") return Array.prototype.map.call(u8, function (b) { return String.fromCharCode(b); }).join("");
        return utf8Decode(u8);
      };
      u8.toJSON = function () {
        return { type: "Buffer", data: Array.prototype.slice.call(u8) };
      };
    } catch (e) {}
  }
  return u8;
}

var BufferShim = {
  from: function (data, enc) {
    if (typeof data === "string") {
      if (enc === "base64") return asBuffer(b64Decode(data));
      if (enc === "hex") return asBuffer(hexDecode(data));
      return asBuffer(utf8Encode(data));
    }
    if (data instanceof ArrayBuffer) return asBuffer(new Uint8Array(data));
    if (ArrayBuffer.isView(data)) return asBuffer(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    if (Array.isArray(data)) return asBuffer(new Uint8Array(data));
    return asBuffer(new Uint8Array(data || 0));
  },
  alloc: function (n, fill) {
    var u8 = new Uint8Array(n);
    if (fill !== undefined) u8.fill(typeof fill === "string" ? fill.charCodeAt(0) : fill);
    return asBuffer(u8);
  },
  allocUnsafe: function (n) {
    return BufferShim.alloc(n);
  },
  isBuffer: function (v) {
    return v instanceof Uint8Array;
  },
  concat: function (list) {
    var total = 0;
    for (var i = 0; i < list.length; i++) total += list[i].length;
    var out = new Uint8Array(total);
    var off = 0;
    for (var j = 0; j < list.length; j++) {
      out.set(list[j], off);
      off += list[j].length;
    }
    return asBuffer(out);
  },
  byteLength: function (s) {
    return typeof s === "string" ? utf8Encode(s).length : s.length;
  },
};

// ---------------- fs ----------------

var fsCache = new Map();
var fsCacheBytes = 0;
var FS_CACHE_MAX = 96 * 1024 * 1024;

function fsRead(rel) {
  var url = urlFor(rel);
  var hit = fsCache.get(url);
  if (hit) {
    fsCache.delete(url);
    fsCache.set(url, hit);
    return hit;
  }
  var r = syncXhr("GET", url, null, true);
  if (r.status < 200 || r.status >= 300) {
    var err = new Error("ENOENT: no such file or directory, open '" + gameRelPath(rel) + "'");
    err.code = "ENOENT";
    err.errno = -2;
    throw err;
  }
  fsCache.set(url, r.bytes);
  fsCacheBytes += r.bytes.length;
  while (fsCacheBytes > FS_CACHE_MAX && fsCache.size > 1) {
    var first = fsCache.keys().next().value;
    fsCacheBytes -= fsCache.get(first).length;
    fsCache.delete(first);
  }
  return r.bytes;
}

function fsInvalidate(rel) {
  var url = urlFor(rel);
  if (fsCache.has(url)) {
    fsCacheBytes -= fsCache.get(url).length;
    fsCache.delete(url);
  }
}

function encOf(opts) {
  if (typeof opts === "string") return opts;
  if (opts && typeof opts === "object") return opts.encoding || (opts.flag === "r" ? null : null);
  return null;
}

var fsShim = {
  readFileSync: function (p, opts) {
    var bytes = fsRead(gameRelPath(p));
    var enc = encOf(opts);
    if (enc === "base64") return b64Encode(bytes);
    if (enc && enc !== "buffer") return utf8Decode(bytes);
    if (enc === "buffer") return asBuffer(bytes);
    // 인코딩 없이 호출 → Buffer (JoiPlay node_wrapper와 동일)
    return asBuffer(bytes);
  },
  readFile: function (p, opts, cb) {
    if (typeof opts === "function") {
      cb = opts;
      opts = null;
    }
    setTimeout(function () {
      try {
        cb(null, fsShim.readFileSync(p, opts));
      } catch (e) {
        cb(e);
      }
    }, 0);
  },
  existsSync: function (p) {
    try {
      var r = syncXhr("HEAD", urlFor(gameRelPath(p)), null, false);
      return r.status >= 200 && r.status < 300;
    } catch (e) {
      return false;
    }
  },
  statSync: function (p) {
    var rel = gameRelPath(p);
    var r = syncXhr("HEAD", urlFor(rel), null, false);
    if (r.status < 200 || r.status >= 300) {
      var l = syncXhr("GET", urlFor(rel).split("/").slice(0, -1).join("/") + "/?list=1", null, false);
      if (l.status === 200 && l.text.indexOf('"entries"') >= 0) {
        return { size: 0, mtimeMs: Date.now(), isFile: function () { return false; }, isDirectory: function () { return true; }, isSymbolicLink: function () { return false; } };
      }
      var err = new Error("ENOENT: no such file or directory, stat '" + rel + "'");
      err.code = "ENOENT";
      throw err;
    }
    var size = parseInt(r.length || "0", 10);
    return { size: size, mtimeMs: Date.now(), isFile: function () { return true; }, isDirectory: function () { return false; }, isSymbolicLink: function () { return false; } };
  },
  writeFileSync: function (p, data, opts) {
    var rel = gameRelPath(p);
    var body;
    if (typeof data === "string") {
      body = data;
      if (encOf(opts) === "base64") body = b64Decode(data);
    } else body = data;
    var r = syncXhr("POST", urlFor(rel) + "?write=1", body, false);
    fsInvalidate(rel);
    if (r.status >= 400) throw new Error("EACCES: write failed '" + rel + "'");
  },
  appendFileSync: function (p, data, opts) {
    var prev = "";
    try {
      prev = fsShim.readFileSync(p, "utf8");
    } catch (e) {}
    fsShim.writeFileSync(p, prev + (typeof data === "string" ? data : utf8Decode(data)));
  },
  mkdirSync: function () {},
  mkdir: function (p, opts, cb) {
    if (typeof opts === "function") cb = opts;
    cb && setTimeout(cb, 0);
  },
  rmdirSync: function () {},
  unlinkSync: function (p) {
    var rel = gameRelPath(p);
    syncXhr("DELETE", urlFor(rel), null, false);
    fsInvalidate(rel);
  },
  renameSync: function (a, b) {
    var data = fsShim.readFileSync(a, "buffer");
    fsShim.writeFileSync(b, data);
    try {
      fsShim.unlinkSync(a);
    } catch (e) {}
  },
  readdirSync: function (p) {
    var rel = gameRelPath(p);
    var r = syncXhr("GET", (rel ? urlFor(rel) : ROOT) + "?list=1", null, false);
    if (r.status !== 200) throw new Error("ENOENT: no such file or directory, scandir '" + rel + "'");
    try {
      var j = JSON.parse(r.text);
      return j.entries || [];
    } catch (e) {
      return [];
    }
  },
  realpathSync: function (p) {
    return gameRelPath(p);
  },
  copyFileSync: function (a, b) {
    fsShim.writeFileSync(b, fsShim.readFileSync(a, "buffer"));
  },
  chmodSync: function () {},
  utimesSync: function () {},
  watch: function () {
    return { close: function () {}, on: function () {} };
  },
  watchFile: function () {},
  unwatchFile: function () {},
  createReadStream: function (p) {
    var listeners = {};
    var stream = {
      on: function (ev, fn) {
        (listeners[ev] = listeners[ev] || []).push(fn);
        return stream;
      },
      once: function (ev, fn) {
        return stream.on(ev, fn);
      },
      pipe: function (dest) {
        return dest;
      },
    };
    setTimeout(function () {
      try {
        var data = fsShim.readFileSync(p, "buffer");
        (listeners.data || []).forEach(function (f) { f(data); });
        (listeners.end || []).forEach(function (f) { f(); });
      } catch (e) {
        (listeners.error || []).forEach(function (f) { f(e); });
      }
    }, 0);
    return stream;
  },
  createWriteStream: function (p) {
    var chunks = [];
    var endFn = null;
    return {
      write: function (d) {
        chunks.push(typeof d === "string" ? utf8Encode(d) : d);
        return true;
      },
      end: function (d) {
        if (d) this.write(d);
        try {
          fsShim.writeFileSync(p, BufferShim.concat(chunks));
        } catch (e) {}
        endFn && endFn();
      },
      on: function (ev, fn) {
        if (ev === "finish" || ev === "close") endFn = fn;
        return this;
      },
      once: function (ev, fn) {
        return this.on(ev, fn);
      },
    };
  },
  constants: { F_OK: 0, R_OK: 4, W_OK: 2, X_OK: 1 },
  accessSync: function (p) {
    if (!fsShim.existsSync(p)) throw new Error("ENOENT");
  },
  promises: {
    readFile: function (p, opts) {
      return Promise.resolve(fsShim.readFileSync(p, opts));
    },
    writeFile: function (p, d) {
      return Promise.resolve(fsShim.writeFileSync(p, d));
    },
    stat: function (p) {
      return Promise.resolve(fsShim.statSync(p));
    },
    readdir: function (p) {
      return Promise.resolve(fsShim.readdirSync(p));
    },
    mkdir: function () {
      return Promise.resolve();
    },
  },
};

// ---------------- NW.js ----------------

function copyText(t) {
  post("joi-copy", { text: String(t == null ? "" : t) });
}

var nwWin = {
  title: document.title || (CFG.title || "Game"),
  width: window.innerWidth,
  height: window.innerHeight,
  x: 0,
  y: 0,
  isFullscreen: false,
  show: function () {},
  hide: function () {},
  close: function () {
    post("joi-exit");
  },
  reload: function () {
    location.reload();
  },
  maximize: function () {},
  unmaximize: function () {},
  minimize: function () {},
  restore: function () {},
  focus: function () {},
  blur: function () {},
  showDevTools: function () {},
  closeDevTools: function () {},
  enterFullscreen: function () {
    post("joi-fullscreen", { on: true });
  },
  leaveFullscreen: function () {
    post("joi-fullscreen", { on: false });
  },
  toggleFullscreen: function () {
    this.isFullscreen = !this.isFullscreen;
    post("joi-fullscreen", { on: this.isFullscreen });
  },
  setAlwaysOnTop: function () {},
  moveTo: function () {},
  resizeTo: function () {},
  setResizable: function () {},
  on: function () {},
  once: function () {},
  removeAllListeners: function () {},
};

var nwGui = {
  Window: {
    get: function () {
      return nwWin;
    },
    getCurrent: function () {
      return nwWin;
    },
    open: function (url, opts) {
      try {
        window.open(url, "_blank");
      } catch (e) {}
      return nwWin;
    },
  },
  App: {
    dataPath: "/game/AppData",
    // RPG Maker MV 1.6.x의 Utils.isOptionValid가 NW.js 실행 인자를 읽는다.
    // 브라우저에서는 실제 Game.exe 인자 대신 현재 가상 실행 파일을 제공한다.
    argv: ["Game.exe", pathMod.basename(MAIN_FILE)],
    fullArgv: ["Game.exe", pathMod.basename(MAIN_FILE)],
    quit: function () {
      post("joi-exit");
    },
    closeAllWindows: function () {
      post("joi-exit");
    },
    clearCache: function () {},
    addListener: function () {},
    on: function () {},
  },
  Clipboard: {
    get: function () {
      return window.__joiClipboardText || "";
    },
    set: function (t) {
      window.__joiClipboardText = String(t);
      copyText(t);
    },
    clear: function () {},
  },
  Menu: function () {
    return { append: function () {}, insert: function () {}, items: [], remove: function () {}, popup: function () {} };
  },
  MenuItem: function (o) {
    return Object.assign({ type: "normal" }, o || {});
  },
  Shell: {
    openExternal: function (u) {
      try {
        window.open(String(u), "_blank");
      } catch (e) {}
    },
    openItem: function () {},
    showItemInFolder: function () {},
  },
  Screen: { Init: function () {}, on: function () {}, screens: [], start: function () {} },
  Tray: function () {
    return { on: function () {}, show: function () {}, hide: function () {}, remove: function () {}, setToolTip: function () {} };
  },
  Shortcut: function (o) {
    return Object.assign({ on: function () {} }, o || {});
  },
  util: { isDevToolsOpen: function () { return false; } },
  nw: { gui: null },
};
nwGui.nw = { gui: nwGui };
var nwShim = { gui: nwGui, Window: nwGui.Window, App: nwGui.App, require: function (m) { return requireShim(m === "gui" ? "nw.gui" : m); } };

// ---------------- require ----------------

var moduleCache = {};
var moduleStack = [];

function resolveModuleFile(id) {
  var base = moduleStack.length ? moduleStack[moduleStack.length - 1] : pathMod.dirname(MAIN_FILE);
  var cand = /^\//.test(id) || /^\.\.?\//.test(id) ? pathMod.join(base, id) : null;
  if (!cand) return null;
  var tries = [cand, cand + ".js", cand + ".json", cand + "/index.js"];
  for (var i = 0; i < tries.length; i++) {
    var rel = gameRelPath(tries[i]);
    try {
      var r = syncXhr("HEAD", urlFor(rel), null, false);
      if (r.status === 200) return tries[i];
    } catch (e) {}
  }
  return null;
}

function requireShim(id) {
  id = String(id);
  if (id === "fs" || id === "fs-extra" || id === "original-fs") return fsShim;
  if (id === "path" || id === "path/posix" || id === "path/win32") return pathMod;
  if (id === "process") return proc;
  if (id === "buffer") return { Buffer: BufferShim, INSPECT_MAX_BYTES: 50 };
  if (id === "nw.gui" || id === "nw") return nwShim;
  if (id === "nw.gui/window") return nwGui.Window;
  if (id === "os") {
    return { EOL: "\r\n", tmpdir: function () { return "/tmp"; }, homedir: function () { return "/game/User"; }, platform: function () { return "win32"; }, type: function () { return "Windows_NT"; }, cpus: function () { return []; }, release: function () { return "10.0.19045"; }, hostname: function () { return "joiplay"; } };
  }
  if (id === "crypto") {
    return {
      randomBytes: function (n) {
        var u8 = new Uint8Array(n);
        (window.crypto || {}).getRandomValues && window.crypto.getRandomValues(u8);
        return asBuffer(u8);
      },
      createHash: function () {
        var data = [];
        return { update: function (d) { data.push(d); return this; }, digest: function () { return ""; } };
      },
    };
  }
  if (id === "electron") {
    return {
      ipcRenderer: { on: function () {}, send: function () {}, sendSync: function () {}, invoke: function () { return Promise.resolve(null); }, removeAllListeners: function () {} },
      remote: { app: { getPath: function () { return "/game/AppData"; }, getVersion: function () { return "1.0.0"; } }, BrowserWindow: { getFocusedWindow: function () { return nwWin; }, getAllWindows: function () { return [nwWin]; } }, shell: nwGui.Shell },
      shell: nwGui.Shell,
      contextBridge: { exposeInMainWorld: function (k, v) { window[k] = v; } },
      app: { getPath: function () { return "/game/AppData"; }, getVersion: function () { return "1.0.0"; }, isPackaged: true },
    };
  }
  if (id === "child_process") {
    var noop = function () {
      return { on: function () { return this; }, stdout: { on: function () {} }, stderr: { on: function () {} }, kill: function () {} };
    };
    return { spawn: noop, exec: function (c, cb) { cb && setTimeout(function () { cb(new Error("child_process는 웹에서 지원되지 않습니다"), "", ""); }, 0); }, execFile: noop, execSync: function () { throw new Error("execSync not supported"); } };
  }
  if (id === "url") {
    return {
      parse: function (u) {
        try {
          var x = new URL(u, location.href);
          return { protocol: x.protocol, host: x.host, hostname: x.hostname, port: x.port, pathname: x.pathname, search: x.search, query: x.search.slice(1), hash: x.hash, href: x.href };
        } catch (e) {
          return { pathname: u };
        }
      },
      format: function (o) {
        return String((o && (o.href || o.pathname)) || "");
      },
    };
  }
  if (id === "events") {
    function Emitter() {}
    Emitter.prototype.on = function () { return this; };
    Emitter.prototype.once = Emitter.prototype.on;
    Emitter.prototype.off = function () { return this; };
    Emitter.prototype.emit = function () { return false; };
    Emitter.prototype.removeAllListeners = function () { return this; };
    Emitter.prototype.addListener = Emitter.prototype.on;
    return { EventEmitter: Emitter };
  }
  if (id === "util") {
    return { format: function () { return Array.prototype.slice.call(arguments).join(" "); }, inherits: function () {}, promisify: function (fn) { return fn; }, inspect: function (o) { return String(o); } };
  }
  if (id === "zlib" || id === "stream" || id === "net" || id === "http" || id === "https" || id === "tls" || id === "dns" || id === "cluster") {
    return {};
  }
  if (CFG.externalModules !== false) {
    var file = resolveModuleFile(id);
    if (file) {
      var key = gameRelPath(file).toLowerCase();
      if (moduleCache[key]) return moduleCache[key].exports;
      var module = { exports: {}, id: file, filename: file };
      moduleCache[key] = module;
      var src = fsShim.readFileSync(file, "utf8");
      if (/\.json$/i.test(file)) module.exports = JSON.parse(src.replace(/^\uFEFF/, ""));
      else {
        moduleStack.push(pathMod.dirname(file));
        try {
          var fn = new Function("require", "module", "exports", "__filename", "__dirname", "global", src + "\n//# sourceURL=" + file);
          fn.call(module.exports, requireShim, module, module.exports, file, pathMod.dirname(file), window);
        } finally {
          moduleStack.pop();
        }
      }
      return module.exports;
    }
  }
  throw new Error("Cannot find module '" + id + "'");
}

// ---------------- process ----------------

if (CFG.nwjsApi !== false) {
var proc = {
  platform: "win32",
  arch: "x64",
  type: "renderer",
  pid: 4242,
  title: "node",
  version: "v14.21.3",
  versions: { node: "14.21.3", nw: "0.48.0", chrome: "86.0.4240.198", v8: "8.6.395.25-node.35", "nw-webkit": "537.36" },
  env: { APPDATA: "/game/AppData/Roaming", LOCALAPPDATA: "/game/AppData/Local", TEMP: "/tmp", TMP: "/tmp", USERPROFILE: "/game/User", USERNAME: "player", OS: "Windows_NT", PATH: "C:\\Windows" },
  argv: ["Game.exe", pathMod.basename(MAIN_FILE)],
  execPath: "C:\\Game.exe",
  execArgv: [],
  mainModule: { filename: MAIN_FILE, id: ".", exports: {}, paths: [] },
  cwd: function () {
    return pathMod.dirname(MAIN_FILE);
  },
  chdir: function () {},
  uptime: function () {
    return (Date.now() - perfStart) / 1000;
  },
  memoryUsage: function () {
    return { rss: 262144000, heapTotal: 167772160, heapUsed: 104857600, external: 1000 };
  },
  hrtime: function (prev) {
    var ms = performance.now() + perfStart;
    var s = Math.floor(ms / 1000);
    var ns = Math.floor((ms % 1000) * 1e6);
    if (prev) {
      s -= prev[0];
      ns -= prev[1];
      if (ns < 0) {
        s--;
        ns += 1e9;
      }
    }
    return [s, ns];
  },
  nextTick: function (fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    Promise.resolve().then(function () {
      fn.apply(null, args);
    });
  },
  on: function () {},
  once: function () {},
  off: function () {},
  emit: function () {},
  addListener: function () {},
  removeAllListeners: function () {},
  exit: function () {
    post("joi-exit");
  },
  kill: function () {
    post("joi-exit");
  },
  abort: function () {},
  umask: function () {
    return 0;
  },
  getuid: function () {
    return 0;
  },
  getgid: function () {
    return 0;
  },
  cpuUsage: function () {
    return { user: 0, system: 0 };
  },
};
proc.release = { name: "node", lts: "Fermium", sourceUrl: "" };
var perfStart = performance.timeOrigin ? performance.timeOrigin : Date.now() - performance.now();

// 전역 정의
window.process = proc;
window.require = requireShim;
window.module = proc.mainModule;
window.Buffer = BufferShim;
window.global = window;
window.nw = nwShim;
window.__dirname = pathMod.dirname(MAIN_FILE);
}
window.global = window;
window.NWJSApi = {
  isWebGL: function () {
    return CFG.webgl !== "off";
  },
  shouldDownscaleBitmaps: function () {
    return !!CFG.downscaleLargeBitmaps;
  },
  getFramerate: function () {
    return 60;
  },
  execDir: function () {
    return pathMod.dirname(MAIN_FILE);
  },
  saveFile: function (k, v) {
    try {
      window.localStorage.setItem(k, v);
    } catch (e) {}
  },
  getFile: function (k) {
    try {
      return window.localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  },
  removeFile: function (k) {
    try {
      window.localStorage.removeItem(k);
    } catch (e) {}
  },
  saveBlob: function (b64, path) {
    post("joi-download", { dataUrl: b64, name: pathMod.basename(String(path || "file")) });
  },
  lockOrientation: function (o) {
    try {
      screen.orientation && screen.orientation.lock && screen.orientation.lock(o).catch(function () {});
    } catch (e) {}
  },
  unlockOrientation: function () {},
};
window.gc = function () {};
window.focus = window.focus.bind(window);

window.joiSaveAs = function (blob, type, path) {
  try {
    var reader = new FileReader();
    reader.onloadend = function () {
      post("joi-download", { dataUrl: reader.result, name: pathMod.basename(String(path || blob.name || "file")) });
    };
    reader.readAsDataURL(blob);
  } catch (e) {
    console.warn("joiSaveAs failed", e);
  }
};

// screen.orientation / speechSynthesis 스텁 (JoiPlay globals.js 대응)
try {
  if (!window.screen.orientation) {
    window.screen.orientation = {
      type: "landscape-primary",
      angle: 90,
      lock: function () {
        return Promise.resolve();
      },
      unlock: function () {},
      addEventListener: function () {},
    };
  }
} catch (e) {}
try {
  window.speechSynthesis = window.speechSynthesis || { getVoices: function () { return []; }, speak: function () {}, cancel: function () {}, pause: function () {}, resume: function () {} };
} catch (e) {}

// ---------------- localStorage 게임별 네임스페이스 ----------------

(function () {
  var prefix = "g:" + GID + ":";
  var lenDesc = Object.getOwnPropertyDescriptor(Storage.prototype, "length");
  var origKey = Storage.prototype.key;
  function wrap(real) {
    function realKeys() {
      var keys = [];
      var n = lenDesc.get.call(real);
      for (var j = 0; j < n; j++) {
        var k = origKey.call(real, j);
        if (k && k.indexOf(prefix) === 0) keys.push(k.slice(prefix.length));
      }
      return keys;
    }
    function realKey(i) {
      var k = realKeys()[i];
      return k === undefined ? null : k;
    }
    return new Proxy(real, {
      get: function (t, p) {
        if (p === "getItem") return function (k) { return t.getItem(prefix + k); };
        if (p === "setItem") return function (k, v) { return t.setItem(prefix + k, String(v)); };
        if (p === "removeItem") return function (k) { return t.removeItem(prefix + k); };
        if (p === "key") return function (i) { return realKey(i); };
        if (p === "clear") return function () { realKeys().forEach(function (k) { t.removeItem(prefix + k); }); };
        if (p === "length") return realKeys().length;
        var v = t[p];
        return typeof v === "function" ? v.bind(t) : v;
      },
      set: function (t, p, v) {
        t.setItem(prefix + p, String(v));
        return true;
      },
      has: function (t, p) { return typeof p === "string" && t.getItem(prefix + p) !== null; },
    });
  }
  function install(name) {
    var real;
    try {
      real = window[name];
    } catch (e) {
      return;
    }
    var w = wrap(real);
    try {
      Object.defineProperty(window, name, { get: function () { return w; }, configurable: true });
    } catch (e) {}
  }
  install("localStorage");
  install("sessionStorage");
})();

// ---------------- 입력 ----------------

var KEY_CODES = {
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  Enter: 13,
  NumpadEnter: 13,
  Escape: 27,
  Space: 32,
  ShiftLeft: 16,
  ShiftRight: 16,
  ControlLeft: 17,
  ControlRight: 17,
  AltLeft: 18,
  AltRight: 18,
  Tab: 9,
  Backspace: 8,
  Delete: 46,
  Home: 36,
  End: 35,
  PageUp: 33,
  PageDown: 34,
  Insert: 45,
  CapsLock: 20,
  Comma: 188,
  Period: 190,
  Slash: 191,
  Semicolon: 186,
  Quote: 222,
  BracketLeft: 219,
  BracketRight: 221,
  Backslash: 220,
  Minus: 189,
  Equal: 187,
  Backquote: 192,
  Numpad0: 96,
  Numpad1: 97,
  Numpad2: 98,
  Numpad3: 99,
  Numpad4: 100,
  Numpad5: 101,
  Numpad6: 102,
  Numpad7: 103,
  Numpad8: 104,
  Numpad9: 105,
  NumpadAdd: 107,
  NumpadSubtract: 109,
  NumpadMultiply: 106,
  NumpadDivide: 111,
  NumpadDecimal: 110,
};

function keyInfo(code) {
  code = String(code || "");
  if (KEY_CODES[code]) {
    var k = code.length === 4 && code.indexOf("Key") === 0 ? code.slice(3).toLowerCase() : code;
    return { key: k, keyCode: KEY_CODES[code] };
  }
  if (/^Key[A-Z]$/.test(code)) return { key: code.slice(3).toLowerCase(), keyCode: code.charCodeAt(3) };
  if (/^Digit[0-9]$/.test(code)) return { key: code.slice(5), keyCode: code.charCodeAt(5) };
  if (/^F([1-9]|1[0-2])$/.test(code)) return { key: code.toLowerCase(), keyCode: 111 + parseInt(code.slice(1), 10) };
  return { key: code, keyCode: 0 };
}

function fireKey(type, code) {
  var ki = keyInfo(code);
  var targets = [document, window];
  for (var t = 0; t < targets.length; t++) {
    var ev;
    try {
      ev = new KeyboardEvent(type, { bubbles: true, cancelable: true, composed: true, key: ki.key, code: code, which: ki.keyCode, keyCode: ki.keyCode });
    } catch (e) {
      ev = document.createEvent("Event");
      ev.initEvent(type, true, true);
    }
    try {
      Object.defineProperty(ev, "keyCode", { get: function () { return ki.keyCode; } });
      Object.defineProperty(ev, "which", { get: function () { return ki.keyCode; } });
    } catch (e) {}
    try {
      targets[t].dispatchEvent(ev);
    } catch (e) {}
  }
}

window.__joiInput = function (code, down) {
  if (!activated) shrinkOverlay();
  fireKey(down ? "keydown" : "keyup", code);
};
window.__joiKey = fireKey;
window.__JOI_FAST = false;
window.__joiSetFast = function (on) {
  window.__JOI_FAST = !!on;
};
window.__joiSetFontScale = function (v) {
  CFG.fontScale = Number(v) || 100;
};
window.__joiActivate = function () {
  unlockAudio();
};

// ---------------- 오디오 잠금 해제 ----------------

var activated = false;
var ctxs = [];
var pendingPlay = [];
try {
  var NativeCtx = window.AudioContext || window.webkitAudioContext;
  if (NativeCtx) {
    var Wrapped = function () {
      var c = new NativeCtx();
      ctxs.push(c);
      return c;
    };
    Wrapped.prototype = NativeCtx.prototype;
    window.AudioContext = Wrapped;
    if (window.webkitAudioContext) window.webkitAudioContext = Wrapped;
  }
  var origPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    var el = this;
    if (!activated) {
      pendingPlay.push(el);
      return Promise.resolve();
    }
    return origPlay.apply(el, arguments);
  };
  window.__joiOrigPlay = origPlay;
} catch (e) {}

function unlockAudio() {
  if (activated) return;
  activated = true;
  ctxs.forEach(function (c) {
    try {
      if (c.state !== "running" && c.resume) c.resume();
    } catch (e) {}
  });
  var orig = window.__joiOrigPlay;
  pendingPlay.splice(0).forEach(function (el) {
    try {
      orig && orig.call(el);
    } catch (e) {}
  });
  var ov = document.getElementById("joi-tap-overlay");
  if (ov) {
    ov.style.opacity = "0";
    setTimeout(function () {
      ov && ov.remove();
    }, 300);
  }
  post("joi-status", { activated: true });
}
["pointerdown", "touchstart", "mousedown", "keydown"].forEach(function (ev) {
  document.addEventListener(ev, unlockAudio, true);
});

// ---------------- 탭하여 시작 오버레이 ----------------

function showOverlay() {
  if (document.getElementById("joi-tap-overlay")) return;
  var ov = document.createElement("div");
  ov.id = "joi-tap-overlay";
  ov.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;background:rgba(10,8,16,0.72);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;color:#eaddff;font-family:Roboto,'Noto Sans KR',sans-serif;transition:opacity .3s;cursor:pointer;-webkit-tap-highlight-color:transparent;";
  var title = document.createElement("div");
  title.textContent = CFG.title || document.title || "";
  title.style.cssText = "font-size:22px;font-weight:600;opacity:.9;max-width:80%;text-align:center;";
  var icon = document.createElement("div");
  icon.innerHTML =
    '<svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="#d0bcff" stroke-width="1.6"><rect x="2" y="7" width="20" height="11" rx="4"/><path d="M7 10v4M5 12h4"/><circle cx="16" cy="11" r="1"/><circle cx="18.5" cy="13" r="1"/></svg>';
  var label = document.createElement("div");
  label.textContent = "탭하여 시작";
  label.style.cssText = "font-size:16px;padding:10px 26px;border-radius:24px;background:rgba(208,188,255,.16);border:1px solid rgba(208,188,255,.4);";
  var note = document.createElement("div");
  note.textContent = "JoiPlay Web · 사운드와 게임패드를 사용하려면 게임 화면을 탭하세요";
  note.style.cssText = "font-size:12px;opacity:.6;";
  ov.appendChild(title);
  ov.appendChild(icon);
  ov.appendChild(label);
  ov.appendChild(note);
  (document.body || document.documentElement).appendChild(ov);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", showOverlay);
} else showOverlay();

function shrinkOverlay() {
  var ov = document.getElementById("joi-tap-overlay");
  if (!ov) return;
  ov.style.background = "transparent";
  ov.style.pointerEvents = "none";
  ov.style.justifyContent = "flex-end";
  ov.style.paddingBottom = "18px";
  var icon = ov.querySelector("svg");
  var label = ov.querySelectorAll("div");
  if (icon) icon.style.width = icon.style.height = "0";
  if (label[0]) label[0].style.display = "none";
  if (label[1]) {
    label[1].textContent = "탭하여 사운드 켜기";
    label[1].style.pointerEvents = "auto";
    label[1].style.background = "rgba(208,188,255,.12)";
  }
  if (label[2]) label[2].style.display = "none";
}
window.__joiShrinkOverlay = shrinkOverlay;

// ---------------- 엔진 패치 (폴링 방식) ----------------

var PATCHES = [
  // Utils.isOptionValid — WebGL 강제 (JoiPlay JoiMV.js와 동일)
  function patchUtils() {
    var U = window.Utils;
    if (!U || U.__joi) return !!U;
    U.__joi = true;
    var orig = U.isOptionValid;
    if (typeof orig === "function") {
      U.isOptionValid = function (name) {
        var c = document.createElement("canvas");
        var isWebGLSupported = !!(c.getContext("webgl2") || c.getContext("webgl"));
        if (name === "canvas") return !(isWebGLSupported && CFG.webgl !== "off");
        if (name === "webgl") return isWebGLSupported && CFG.webgl !== "off";
        if (name === "webgl2") return CFG.webgl2 === true && isWebGLSupported;
        if (name === "test") return false;
        return orig.call(this, name);
      };
    }
    if (CFG.nwjsApi === false) {
      U.isNwjs = function () {
        return false;
      };
    }
    U.isAndroidChrome = function () {
      return false;
    };
    return true;
  },

  // SceneManager — 빠른 진행 (MV/MZ 공통: _deltaTime 축소)
  function patchSceneManager() {
    var SM = window.SceneManager;
    if (!SM || typeof SM.updateMain !== "function" || SM.__joiFF) return !!SM && SM.__joiFF;
    var orig = SM.updateMain;
    SM.updateMain = function () {
      var speed = Number(CFG.fastForwardSpeed) || 4;
      if (window.__JOI_FAST && speed > 1 && typeof this._deltaTime === "number" && this._deltaTime > 0) {
        var od = this._deltaTime;
        this._deltaTime = od / speed;
        try {
          return orig.call(this);
        } finally {
          this._deltaTime = od;
        }
      }
      return orig.call(this);
    };
    SM.__joiFF = true;
    post("joi-ready");
    return true;
  },

  // Window_Base — 글꼴 배율, 텍스트 복사
  function patchWindowBase() {
    var WB = window.Window_Base;
    if (!WB || WB.__joi) return !!WB;
    if (typeof WB.prototype.standardFontSize !== "function") return false;
    WB.__joi = true;
    var sf = WB.prototype.standardFontSize;
    WB.prototype.standardFontSize = function () {
      var s = sf.call(this);
      var scale = Number(CFG.fontScale) || 100;
      return scale === 100 ? s : Math.round(s * (scale / 100));
    };
    var dt = WB.prototype.drawText;
    if (typeof dt === "function") {
      WB.prototype.drawText = function (text, x, y) {
        if (CFG.copyText && typeof text === "string" && text) copyText(text);
        return dt.apply(this, arguments);
      };
    }
    return true;
  },

  // PIXI — 부드러운 스케일링
  function patchPixi() {
    var P = window.PIXI;
    if (!P || P.__joi) return !!P;
    P.__joi = true;
    try {
      if (CFG.smoothScaling) {
        if (P.settings && P.SCALE_MODES) P.settings.SCALE_MODE = P.SCALE_MODES.LINEAR;
        if (P.BaseTexture && P.BaseTexture.defaultOptions) P.BaseTexture.defaultOptions.scaleMode = 1;
      }
      if (P.settings && P.PRECISION && P.settings.PRECISION_FRAGMENT !== undefined) {
        try {
          P.settings.PRECISION_FRAGMENT = P.PRECISION.HIGH;
        } catch (e) {}
      }
      if (P.settings) P.settings.CAN_UPLOAD_SAME_BUFFER = false;
    } catch (e) {}
    return true;
  },

  // Graphics — 창 크기, 스케일링, FPS 미터
  function patchGraphics() {
    var G = window.Graphics;
    if (!G || G.__joi) return !!G;
    if (typeof G._createFPSMeter === "function") {
      var f = G._createFPSMeter;
      G._createFPSMeter = function () {
        try {
          f.apply(this, arguments);
        } catch (e) {}
      };
    }
    if (!G._canvas) return false;
    G.__joi = true;
    var c = G._canvas;
    try {
      c.style.imageRendering = CFG.smoothScaling ? "auto" : "pixelated";
    } catch (e) {}
    var m = /^(\d+)\s*x\s*(\d+)$/.exec(String(CFG.windowSize || "auto"));
    if (m) {
      var W = parseInt(m[1], 10);
      var H = parseInt(m[2], 10);
      var fit = function () {
        var s = Math.min(window.innerWidth / W, window.innerHeight / H);
        c.style.position = "absolute";
        c.style.left = "50%";
        c.style.top = "50%";
        c.style.width = W * s + "px";
        c.style.height = H * s + "px";
        c.style.transform = "translate(-50%, -50%)";
        c.style.margin = "0";
      };
      try {
        G._updateAllElements = function () {
          fit();
        };
        G._onWindowResize = function () {
          fit();
        };
        if (typeof G.resize === "function") G.resize(W, H);
        fit();
        window.addEventListener("resize", fit);
      } catch (e) {}
    }
    return true;
  },
];

function tryPatches() {
  var pending = 0;
  for (var i = 0; i < PATCHES.length; i++) {
    try {
      if (!PATCHES[i]()) pending++;
    } catch (e) {
      pending++;
    }
  }
  return pending;
}

var patchTimer = null;
var patchTries = 0;
function schedulePatches() {
  if (patchTimer || patchTries > 2400) return;
  patchTimer = setTimeout(function () {
    patchTimer = null;
    patchTries++;
    if (tryPatches() > 0) schedulePatches();
  }, patchTries < 40 ? 16 : 100);
}
tryPatches();
schedulePatches();
document.addEventListener("DOMContentLoaded", function () {
  patchTries = Math.min(patchTries, 40);
  schedulePatches();
});
window.addEventListener("load", function () {
  patchTries = Math.min(patchTries, 40);
  schedulePatches();
});
// 게임이 비동기로 스크립트를 불러올 때를 대비해 몇 초간 재시도
[500, 1500, 3000, 6000].forEach(function (t) {
  setTimeout(function () {
    patchTries = Math.min(patchTries, 40);
    schedulePatches();
  }, t);
});

// ---------------- 콘텐츠 필터 / 사용자 지정 폰트 ----------------
(function () {
  var SENSITIVE = /(^|\/)(nsfw|xxx|ero|ero_?cg|adult|hentai|r18|18\+|18plus|sex|nsfw_?cg)(\/|_|-|\.|$)/i;
  if (CFG.contentFilter) {
    var css =
      'img[src*="nsfw" i],img[src*="hentai" i],img[src*="r18" i],img[src*="ero" i],img[src*="adult" i]{filter:blur(18px) !important}';
    function apply() {
      var st = document.getElementById("__joi_cf");
      if (!st) {
        st = document.createElement("style");
        st.id = "__joi_cf";
        st.textContent = css;
        (document.head || document.documentElement).appendChild(st);
      }
      var imgs = document.images || [];
      for (var i = 0; i < imgs.length; i++) {
        var src = decodeURIComponent(imgs[i].src || "");
        var path = src.indexOf(ROOT) === 0 ? src.slice(ROOT.length) : src;
        if (SENSITIVE.test(path)) imgs[i].style.setProperty("filter", "blur(18px)", "important");
      }
    }
    apply();
    setInterval(apply, 1500);
  }
  if (CFG.customFont) {
    try {
      var fam = "JoiCustomFont";
      var st2 = document.createElement("style");
      st2.textContent =
        "@font-face{font-family:'" +
        fam +
        "';src:url('" +
        ROOT +
        String(CFG.customFont).replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/") +
        "')}html,body,canvas,div,span,li,button,input,select,textarea{font-family:'" +
        fam +
        "',sans-serif !important}";
      (document.head || document.documentElement).appendChild(st2);
    } catch (e) {}
  }
  window.__JOI_POSTLOAD = !!CFG.postloadScripts;
})();

// 부모 창에서 오는 명령
window.addEventListener("message", function (e) {
  var d = e.data;
  if (!d || !d.__joi) return;
  if (d.type === "joi-cmd") {
    if (d.cmd === "fast") window.__joiSetFast(d.value);
    else if (d.cmd === "fontScale") window.__joiSetFontScale(d.value);
    else if (d.cmd === "activate") window.__joiActivate();
    else if (d.cmd === "clipboard") window.__joiClipboardText = d.value;
    else if (d.cmd === "reload") location.reload();
    else if (d.cmd === "eval") {
      // 치트 패널 등에서 게임 컨텍스트로 표현식을 평가 (같은 출처의 런처만 호출)
      var res = { __joi: true, type: "joi-eval-result", gameId: GID, id: d.id };
      try {
        var fn = new Function("return (" + String(d.code) + ");");
        var v = fn.call(window);
        if (v && typeof v.then === "function") {
          v.then(function (x) {
            res.ok = true;
            res.value = safeValue(x);
            post("joi-eval-result", { id: d.id, ok: true, value: safeValue(x) });
          }, function (err) {
            post("joi-eval-result", { id: d.id, ok: false, error: String(err && err.message ? err.message : err) });
          });
          return;
        }
        res.ok = true;
        res.value = safeValue(v);
      } catch (err) {
        res.ok = false;
        res.error = String(err && err.message ? err.message : err);
      }
      window.parent.postMessage(res, "*");
    }
  }
});

function safeValue(v) {
  if (v === undefined) return "undefined";
  if (v === null) return "null";
  var t = typeof v;
  if (t === "string" || t === "number" || t === "boolean") return v;
  if (t === "function") return "function " + (v.name || "anonymous") + "()";
  try {
    var j = JSON.stringify(v);
    return j && j.length > 4000 ? j.slice(0, 4000) + "…" : j;
  } catch (e) {
    return String(v);
  }
}

window.addEventListener("resize", function () {
  post("joi-resize", { w: window.innerWidth, h: window.innerHeight });
});

post("joi-boot", { href: location.href });
