/* Folio Pages, native (2026-12-01). Replaces the two built-in add-ons "Folio Pages" and "Folio Site Skins".
 *
 * Why native: the add-ons cost an extension-process background page (Less, a color library, 36 compiled styles) plus Dark Reader
 * injected into EVERY frame of EVERY page. Here the pieces run only when needed and nothing stays resident:
 *   - the palette comes straight from Folio's own prefs (no bridge, no socket);
 *   - a site's Catppuccin style is compiled on its first visit, in a throw-away windowless browser (~20-100 ms) and kept in memory;
 *   - a page only gets what it needs: a ready stylesheet (known sites), Dark Reader (everything else, loaded lazily),
 *     or the WhatsApp skin. See FolioPagesChild.sys.mjs.
 * Prefs: folio.pages.enabled (default true), folio.pages.disabledHosts (JSON array of host names). */
const { setTimeout, clearTimeout } = ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, { NetUtil: "resource://gre/modules/NetUtil.sys.mjs" });

const RES = "resource://folio-pages/";
const SKIN = "resource://folio-skins/";
const PREF_WALL = "folio.theme.wallpaper.path";
const PREF_ROLES_CACHE = "folio.pages.rolesCache"; // {rev, roles}: the palette roles of the last wallpaper/accent
const PREF_PAL = "folio.theme.palette";
const PREF_SEE = "folio.seethrough.active";
const PREF_ON = "folio.pages.enabled";
const PREF_HOSTS = "folio.pages.disabledHosts";
// With see-through but no palette published yet: a neutral silver, never Folio's old purple.
const FALLBACK = { accent: "#d4d4d8", sidebarBg: "#16161a" };
const SELF_THEMED = ["127.0.0.1"]; // sites that ship their own theme
const HEX = /^#[0-9a-f]{6}$/i;
const okColors = c => !!c && HEX.test(c.accent) && HEX.test(c.sidebarBg);

function readColors() {
  try { return JSON.parse(Services.prefs.getStringPref(PREF_PAL, "")) || null; } catch (e) { return null; }
}

function hit(m, u) {
  try {
    if (m.t === "domain") return u.hostname === m.v || u.hostname.endsWith("." + m.v);
    if (m.t === "url-prefix") return u.href.startsWith(m.v);
    if (m.t === "url") return u.href === m.v;
    if (m.t === "regexp") return new RegExp("^(?:" + m.v + ")$").test(u.href);
  } catch (e) {}
  return false;
}

export const FolioPages = {
  _tracked: new Set(),
  _started: false,
  _ready: null,        // promise of the first refresh
  _roles: null,        // palette roles (object) or null = no theme right now
  _rev: "",
  _colors: null,       // the colors the roles came from
  _index: null,        // [{site, matchers}] from the raw userstyle sources (palette independent)
  _files: null,        // std / mediawiki libs + chatgpt recipe (text), read once
  _blocks: new Map(),  // site -> compiled blocks for the current palette
  _palettes: new Map(), // colors -> {roles, blocks}: the last few spaces, so switching back compiles nothing
  _inflight: new Map(),
  _wlb: null, _win: null, _closeTimer: 0, _busy: 0,
  _wa: null,           // { rev, theme }
  _timer: 0,

  // ---- start-up -----------------------------------------------------------------------------------------------
  start() {
    if (this._started) return this._ready;
    this._started = true;
    try {
      ChromeUtils.registerWindowActor("FolioPages", {
        parent: { esModuleURI: "resource:///modules/FolioPagesParent.sys.mjs" },
        child: { esModuleURI: "resource:///modules/FolioPagesChild.sys.mjs", events: { DOMDocElementInserted: {} } },
        allFrames: true,
        matches: ["http://*/*", "https://*/*"],
        // Required for web pages: without it the actor silently never loads in a web content process. Safe because the parent
        // side only answers "what does this page need" for the page's OWN url and returns plain styles/colors.
        safeForUntrustedWebProcess: true,
      });
    } catch (e) { /* registered already (second window) */ }
    const again = () => { clearTimeout(this._timer); this._timer = setTimeout(() => this._refresh().then(() => this._broadcast()), 60); }; // 60 ms: enough to join the wallpaper and palette prefs of one switch (was 400: pages kept the old space's colors for 0.7 s)
    for (const p of [PREF_WALL, PREF_PAL, PREF_SEE, PREF_ON, PREF_HOSTS]) Services.prefs.addObserver(p, again);
    const { FolioMods } = ChromeUtils.importESModule("resource:///modules/FolioMods.sys.mjs");
    FolioMods.start(); FolioMods.onChange(() => this._broadcast());
    this._ready = this._refresh();
    return this._ready;
  },

  track(actor) { this._tracked.add(actor); },
  untrack(actor) { this._tracked.delete(actor); },
  _broadcast() { for (const a of this._tracked) { try { a.sendAsyncMessage("Pages:Changed"); } catch (e) {} } },

  // ---- the palette (what the add-on's sync() did) ---------------------------------------------------------------
  async _refresh() {
    const wall = Services.prefs.getStringPref(PREF_WALL, "");
    const see = Services.prefs.getBoolPref(PREF_SEE, false);
    const colors = readColors();
    if (!wall && !see) { // no wallpaper theme and no see-through: sites are left alone
      if (this._roles) { this._roles = null; this._rev = ""; this._blocks = new Map(); this._wa = null; }
      return;
    }
    if (wall && !okColors(colors)) return; // Folio publishes the palette right after the wallpaper changes: wait for it
    const own = okColors(colors) ? colors : FALLBACK;
    const rev = (wall || "desktop") + own.accent + own.sidebarBg;
    if (rev === this._rev) return;
    const known = this._palettes.get(JSON.stringify(own));
    if (known) return this._use(known.roles, own, rev);
    // Startup (2026-12-16): the roles only change with the wallpaper/accent, so the last result is kept in a pref and reused.
    // Before, every launch opened the windowless compiler (Less + the color library) before the first frame: ~20 ms.
    try {
      const c = JSON.parse(Services.prefs.getStringPref(PREF_ROLES_CACHE, "{}"));
      if (c.rev === rev + "|" + Services.appinfo.appBuildID && c.roles) {
        this._use(c.roles, own, rev);
        return;
      }
    } catch (e) {}
    try {
      const roles = JSON.parse(await this._compiler(w => w.__folio.roles(own)));
      try { Services.prefs.setStringPref(PREF_ROLES_CACHE, JSON.stringify({ rev: rev + "|" + Services.appinfo.appBuildID, roles })); } catch (e) {}
      this._use(roles, own, rev);
    } catch (e) { console.warn("Folio Pages: palette failed:", e); }
  },

  _use(roles, own, rev) {
    const key = JSON.stringify(own), kept = this._palettes.get(key) || { roles, blocks: new Map() };
    this._palettes.delete(key); this._palettes.set(key, kept);
    if (this._palettes.size > 6) this._palettes.delete(this._palettes.keys().next().value);
    this._roles = roles; this._colors = own; this._rev = rev; this._blocks = kept.blocks;
    this._inflight = new Map(); this._wa = null;
  },

  // ---- the throw-away compiler window ---------------------------------------------------------------------------
  // Less + the color library live in a windowless browser that is closed again a few seconds after the last use.
  _open() {
    if (this._win) return this._win;
    const wlb = Services.appShell.createWindowlessBrowser(true);
    const win = wlb.docShell.domWindow;
    for (const f of ["lib/less.min.js", "lib/mcu.js", "lib/folio-palette.js", "compile-worker.js"]) Services.scriptloader.loadSubScript(RES + f, win);
    this._wlb = wlb; this._win = win;
    return win;
  },
  async _compiler(fn) {
    clearTimeout(this._closeTimer);
    this._busy = (this._busy || 0) + 1;
    try { return await fn(this._open()); } finally {
      this._busy--;
      clearTimeout(this._closeTimer);
      this._closeTimer = setTimeout(() => {
        if (this._busy) return;
        try { this._wlb?.close(); } catch (e) {}
        this._wlb = null; this._win = null;
      }, 6000);
    }
  },

  // ---- the site styles ------------------------------------------------------------------------------------------
  async _text(path) { return (await fetch(RES + path)).text(); },
  async _loadIndex() {
    if (this._index) return this._index;
    const sites = JSON.parse(await this._text("sites.json"));
    const index = [];
    for (const site of sites) {
      const src = await this._text(`styles/${site}/catppuccin.user.less`);
      const matchers = [];
      for (const head of src.matchAll(/@-moz-document([^{]*)\{/g)) {
        for (const m of head[1].matchAll(/(domain|url-prefix|url|regexp)\(\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*\)/g)) {
          matchers.push({ t: m[1], v: m[2].slice(1, -1).replace(/\\([\s\S])/g, "$1") });
        }
      }
      index.push({ site, matchers });
    }
    return (this._index = index);
  },
  async _lib() {
    if (!this._files) this._files = { std: await this._text("styles/lib/std/v1.less"), mw: await this._text("styles/lib/mediawiki/v1.less"), gpt: await this._text("chatgpt_recipe.json") };
    return this._files;
  },
  // The compiled blocks of one site for the current palette (compiled on first use).
  async _site(site) {
    if (this._blocks.has(site)) return this._blocks.get(site);
    if (this._inflight.has(site)) return this._inflight.get(site);
    const roles = this._roles, store = this._blocks, inflight = this._inflight; // of this palette, whatever comes next
    const job = (async () => {
      const lib = await this._lib();
      const pJson = JSON.stringify(roles);
      let blocks;
      if (site === "chatgpt") {
        // ChatGPT: its own native variable block instead of the userstyle (see compile-worker.js)
        const css = await this._compiler(w => w.__folio.chatgpt(pJson, lib.gpt));
        blocks = [{ matchers: [{ t: "domain", v: "chatgpt.com" }], css }];
      } else {
        const src = await this._text(`styles/${site}/catppuccin.user.less`);
        blocks = JSON.parse(await this._compiler(w => w.__folio.site(pJson, lib.std, lib.mw, src)));
      }
      store.set(site, blocks);
      return blocks;
    })().finally(() => inflight.delete(site));
    inflight.set(site, job);
    return job;
  },
  async stylesFor(u) {
    const index = await this._loadIndex();
    const sites = index.filter(e => e.matchers.some(m => hit(m, u))).map(e => e.site);
    // the chatgpt entry has no @-moz-document match for its recipe domain in some versions: match it by host
    if ((u.hostname === "chatgpt.com" || u.hostname.endsWith(".chatgpt.com") || u.hostname === "chat.openai.com") && !sites.includes("chatgpt")) sites.push("chatgpt");
    const out = [];
    for (const site of sites) {
      const blocks = await this._site(site);
      for (const b of blocks) {
        if (site === "chatgpt" && b.matchers.some(m => m.v === "chat.openai.com")) continue;
        if (b.matchers.some(m => hit(m, u))) out.push(b.css);
      }
    }
    return out.join("\n");
  },

  // ---- what a page should do (answer to the child's first question) ---------------------------------------------
  async initFor(href) {
    if (!Services.prefs.getBoolPref(PREF_ON, true)) return { mode: "off" };
    await this._ready;
    if (!this._roles) return { mode: "off" };
    let u;
    try { u = new URL(href); } catch (e) { return { mode: "off" }; }
    if (u.protocol !== "http:" && u.protocol !== "https:") return { mode: "off" };
    const host = u.hostname;
    let disabled = [];
    try { disabled = JSON.parse(Services.prefs.getStringPref(PREF_HOSTS, "[]")); } catch (e) {}
    if (SELF_THEMED.includes(host) || disabled.includes(host)) return { mode: "off" };
    if (host === "web.whatsapp.com") return { mode: "wa", theme: await this._waTheme() };
    // Google's "unusual traffic" captcha is not a search page: the Google style painted it unreadable (2026-11-27)
    const sorry = /(^|\.)google\./.test(host) && u.pathname.startsWith("/sorry");
    const css = sorry ? "" : await this.stylesFor(u);
    if (css) return { mode: "css", css };
    return { mode: "dr", roles: this._roles };
  },

  // ---- WhatsApp (the old Site Skins add-on) ---------------------------------------------------------------------
  async _waTheme() {
    if (this._wa && this._wa.rev === this._rev) return this._wa.theme;
    const see = Services.prefs.getBoolPref(PREF_SEE, false);
    const wall = Services.prefs.getStringPref(PREF_WALL, "");
    let theme;
    if (see) theme = { wallpaper: "", seethrough: true, colors: this._roles, image: "" };
    else {
      let image = "";
      try { const bytes = await IOUtils.read(wall); image = await this._compiler(w => w.__folio.image(bytes)); } catch (e) { console.warn("Folio Pages: wallpaper image:", e); }
      theme = { wallpaper: wall.split(/[\\/]/).pop(), seethrough: false, colors: this._roles, image };
    }
    this._wa = { rev: this._rev, theme };
    return theme;
  },

  // ---- Dark Reader fetches cross-origin stylesheets through here (the page's own fetch would hit CORS) ---------------
  // This is reachable from a web content process, so it is deliberately narrow (a compromised page must not be able to use the
  // browser to read your local network): public http(s) hosts only, stylesheet / image answers only, 3 MB at most.
  _publicHost(host) {
    host = host.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".lan") || !host.includes(".") && !host.includes(":")) return false;
    if (host.includes(":")) return !(/^::/.test(host) || host.startsWith("64:ff9b:") || /^f[ef]/.test(host) || host.startsWith("fe80") || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("::ffff"));
    const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host);
    if (m) {
      const [a, b] = [+m[1], +m[2]];
      if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224) return false;
    }
    return true;
  },
  // A public name can point at a private address (attack test 2026-12-22): look up where it goes before asking it anything.
  // Behind a proxy the proxy does the lookup, so nothing is asked here.
  async _publicAddress(uri) {
    const pps = Cc["@mozilla.org/network/protocol-proxy-service;1"].getService(Ci.nsIProtocolProxyService);
    const proxy = await new Promise(r => pps.asyncResolve(uri, 0, { onProxyAvailable: (_q, _u, info) => r(info) }));
    if (proxy && proxy.type !== "direct") return true;
    return new Promise(r => {
      try {
        Services.dns.asyncResolve(uri.host, Ci.nsIDNSService.RESOLVE_TYPE_DEFAULT, 0, null, { onLookupComplete: (_q, rec, status) => {
          if (!Components.isSuccessCode(status) || !rec) return r(false);
          try {
            rec.QueryInterface(Ci.nsIDNSAddrRecord);
            let n = 0;
            while (rec.hasMore()) { n++; if (!this._publicHost(rec.getNextAddrAsString())) return r(false); }
            return r(n > 0);
          } catch (e) { return r(false); }
        } }, Services.tm.currentThread, {});
      } catch (e) { r(false); }
    });
  },
  /** GET without cookies; every address on the way, redirects included, must be public. */
  async _allowed(uri) { return (uri.schemeIs("http") || uri.schemeIs("https")) && this._publicHost(uri.host) && await this._publicAddress(uri); },
  async _get(url) {
    const uri = Services.io.newURI(url);
    if (!(await this._allowed(uri))) throw new Error("blocked");
    const ch = lazy.NetUtil.newChannel({ uri, loadUsingSystemPrincipal: true, contentPolicyType: Ci.nsIContentPolicy.TYPE_FETCH }).QueryInterface(Ci.nsIHttpChannel);
    ch.loadFlags |= Ci.nsIRequest.LOAD_ANONYMOUS;
    const sink = {
      QueryInterface: ChromeUtils.generateQI(["nsIInterfaceRequestor", "nsIChannelEventSink"]),
      getInterface(iid) { return this.QueryInterface(iid); },
      asyncOnChannelRedirect: (_old, next, _flags, cb) => {
        this._allowed(next.URI).then(ok => cb.onRedirectVerifyCallback(ok ? Cr.NS_OK : Cr.NS_ERROR_ABORT), () => cb.onRedirectVerifyCallback(Cr.NS_ERROR_ABORT));
      },
    };
    ch.notificationCallbacks = sink;
    return new Promise((resolve, reject) => {
      lazy.NetUtil.asyncFetch(ch, (stream, status, req) => {
        if (!Components.isSuccessCode(status)) return reject(new Error("network"));
        try {
          const h = req.QueryInterface(Ci.nsIHttpChannel), n = stream.available();
          let type = ""; try { type = h.getResponseHeader("content-type"); } catch (e) {}
          resolve({ code: h.responseStatus, type, bytes: n ? lazy.NetUtil.readInputStream(stream, n) : new ArrayBuffer(0) });
        } catch (e) { reject(e); }
      });
    });
  },
  async fetchBytes(url) {
    try {
      const r = await this._get(url), type = r.type;
      if (!/^(text\/css|image\/)/i.test(type)) return { ok: false, error: "type" };
      const buf = new Uint8Array(r.bytes);
      if (buf.length > 3 * 1024 * 1024) return { ok: false, error: "size" };
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return { ok: r.code >= 200 && r.code < 300, status: r.code, type, b64: btoa(bin) };
    } catch (e) { return { ok: false, error: String(e) }; }
  },
};
