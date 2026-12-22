/* Folio Mods (2026-12-20). A mod is a folder with mod.json + mod.css: CSS only, for websites or for Folio's own window.
 *   mod.json  { id, name, version, target: "site" | "folio", sites: ["youtube.com"], replaces: bool }
 * The engine, not the author, enforces the rules: check() reads the CSS with Gecko's own tokenizer and refuses anything that
 * could load from the network; a site mod only ever reaches the hosts in `sites`; a Folio mod goes into browser windows with a
 * guard sheet above it. Colors: every mod gets --mod-* variables made from the wallpaper palette (VARS below).
 * Prefs: folio.mods.enabled (the master switch), folio.mods.on (JSON array of ids). Files: <profile>/folio-mods/<id>/. */
const PREF_ALL = "folio.mods.enabled", PREF_ON = "folio.mods.on", PREF_PAL = "folio.theme.palette";
const ID = /^[a-z0-9][a-z0-9-]{1,40}$/, HOST = /^([a-z0-9-]+\.)+[a-z]{2,}$/, HEX = /^#[0-9a-f]{6}$/i;
// Who may approve mods (2026-12-20): whoever holds the private half of one of these Ed25519 keys. Folio only ships the public
// halves, so reading or changing this file gives nobody any power over other people's Folio. Second slot = the spare key.
const KEYS = ["I3/gKEtqxx8F26VYuNWNvjON28ArHwcndPa3PrJWZKw=", "rRgxwWr2savWrnG81sDMC9xzyfSZ37lpwxlyoOu6X+I="]; // Sammy's key, and the spare he keeps offline
const PREF_SERIAL = "folio.mods.catalogSerial";
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
// What a Folio mod restyles. Two mods that restyle the same part fight (Card Tabs + Big Tabs made the open tab unreadable),
// so turning one on turns the others with that part off. Site mods that are a whole look (replaces) clash on shared sites.
const PARTS = ["tabs", "page", "sidebar", "toolbar", "urlbar", "newtab", "menus"];
const MAX = 512 * 1024;
const FALLBACK = { accent: "#d4d4d8", sidebarBg: "#16161a" };

// Parts of the window that tell people where they are and what they are allowing. Agent-level !important beats any mod.
const GUARD = `
  /* Folio's clean address view hides the input on purpose and shows #folio-url-domain instead: guard whichever one is showing. */
  #identity-box, #identity-icon-box, #notification-popup, #identity-popup, #permission-popup, .dialogBox, #urlbar:not([folio-domain]) #urlbar-input, #urlbar[folio-domain] #folio-url-domain {
    opacity: 1 !important; visibility: visible !important; filter: none !important; clip-path: none !important; pointer-events: auto !important; }
  #notification-popup, #identity-popup, #permission-popup { transform: none !important; }
  #urlbar-input, #identity-icon-label { text-indent: 0 !important; }
  #urlbar-input { font-size: max(10px, 1em) !important; }
  :is(#identity-box, #urlbar, #notification-popup, #identity-popup, #permission-popup)::before,
  :is(#identity-box, #urlbar, #notification-popup, #identity-popup, #permission-popup)::after { content: none !important; }`;

const uri = css => "data:text/css;charset=utf-8," + encodeURIComponent(css);
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join(""); };

export const FolioMods = {
  _mods: new Map(),     // id -> { meta, css }
  _wins: new Map(),     // browser window -> [uris]
  _listeners: new Set(),
  _ready: null,
  get dir() { return PathUtils.join(PathUtils.profileDir, "folio-mods"); },

  start() {
    if (this._ready) return this._ready;
    for (const p of [PREF_ALL, PREF_ON, PREF_PAL]) Services.prefs.addObserver(p, () => this._changed());
    this._ready = this._load().then(async () => {
      // Quiet Tabs became a choice in Look and Feel (0.5.2b): left on as a mod it painted over "Boxes".
      if (this._mods.has("quiet-tabs")) await this.remove("quiet-tabs");
      this._changed();
    });
    // once a day, and only for people who have a mod
    try { Cc["@mozilla.org/updates/timer-manager;1"].getService(Ci.nsIUpdateTimerManager).registerTimer("folio-mods-update", () => { if (this._mods.size) this.refresh().catch(e => console.warn("Folio Mods:", e.message)); }, 86400); } catch (e) {}
    return this._ready;
  },
  async _load() {
    if (!(await IOUtils.exists(this.dir))) return;
    for (const path of await IOUtils.getChildren(this.dir)) {
      try {
        const meta = this.checkMeta(await IOUtils.readJSON(PathUtils.join(path, "mod.json")));
        const css = await IOUtils.readUTF8(PathUtils.join(path, "mod.css"));
        const bad = this.check(css); // again: the file may have been edited since it was installed
        if (bad.length) throw new Error(bad[0]);
        if (PathUtils.filename(path) !== meta.id) throw new Error("folder name is not the id");
        this._mods.set(meta.id, { meta, css });
      } catch (e) { console.warn("Folio Mods: skipped", PathUtils.filename(path), e.message); }
    }
  },

  // ---- rules ------------------------------------------------------------------------------------------------------
  checkMeta(m) {
    if (!m || !ID.test(m.id || "")) throw new Error("bad id");
    if (typeof m.name !== "string" || !m.name.trim() || m.name.length > 60) throw new Error("bad name");
    if (!/^\d+(\.\d+){0,2}$/.test(m.version || "")) throw new Error("bad version");
    if (m.target !== "site" && m.target !== "folio") throw new Error("bad target");
    if (m.target === "site" && (!Array.isArray(m.sites) || !m.sites.length || m.sites.length > 20 || !m.sites.every(s => HOST.test(s)))) throw new Error("bad sites");
    if (m.target === "folio" && (!Array.isArray(m.changes) || !m.changes.length || !m.changes.every(c => PARTS.includes(c)))) throw new Error("bad changes (" + PARTS.join(", ") + ")");
    return { id: m.id, changes: m.target === "folio" ? [...new Set(m.changes)] : [], name: m.name.trim(), version: m.version, target: m.target, sites: m.target === "site" ? m.sites : [], replaces: m.replaces === true,
      desc: String(m.desc || "").slice(0, 120), author: String(m.author || "").slice(0, 60), does: (Array.isArray(m.does) ? m.does : []).slice(0, 5).map(x => String(x).slice(0, 90)) };
  },
  // Returns the list of problems (empty = fine). Tokens come out of the lexer with escapes resolved, so "\75rl(" is seen as url(.
  check(css) {
    const out = [];
    if (typeof css !== "string" || css.length > MAX) return ["the file is too big"];
    const Lexer = globalThis.InspectorCSSParser || Services.appShell.hiddenDOMWindow.InspectorCSSParser;
    const lx = new Lexer(css);
    const okUrl = v => /^data:image\/(png|jpeg|webp|gif|avif|svg\+xml)[;,]/i.test(v.trim()) || v.trim().startsWith("#");
    const fns = []; // open parens / functions
    for (let t = lx.nextToken(); t; t = lx.nextToken()) {
      const at = " (line " + (lx.lineNumber + 1) + ")", v = (t.value || "").toLowerCase();
      if (t.tokenType === "BadUrl" || t.tokenType === "BadString") out.push("broken text or url" + at);
      else if (t.tokenType === "UnquotedUrl") { if (!okUrl(t.value)) out.push("loads a file from outside" + at); }
      else if (t.tokenType === "AtKeyword" && ["import", "namespace", "charset", "font-face", "-moz-document"].includes(v)) out.push("@" + v + " is not allowed" + at);
      else if (t.tokenType === "Function") {
        if (["src", "image", "element", "-moz-element", "expression"].includes(v)) out.push(v + "() is not allowed" + at);
        fns.push(v);
      }
      else if (t.tokenType === "ParenthesisBlock") fns.push("");
      else if (t.tokenType === "CloseParenthesis") fns.pop();
      else if (t.tokenType === "QuotedString" && fns.some(f => f === "url" || f.endsWith("image-set")) && !okUrl(t.value)) {
        if (!(fns.at(-1) === "type")) out.push("loads a file from outside" + at);
      }
      else if (t.tokenType === "Ident" && v === "-moz-binding") out.push("-moz-binding is not allowed" + at);
      if (out.length >= 20) break;
    }
    return out;
  },

  // ---- colors -----------------------------------------------------------------------------------------------------
  palette() { try { return JSON.parse(Services.prefs.getStringPref(PREF_PAL, "")); } catch (e) { return null; } },
  colors(p = this.palette()) {
    if (!p || !HEX.test(p.accent) || !HEX.test(p.sidebarBg)) p = FALLBACK;
    const dark = lum(p.sidebarBg) < 0.4, bg = p.sidebarBg, ink = dark ? "#ffffff" : "#000000", text = dark ? "#f4f4f7" : "#1a1a1f";
    const v = { accent: p.accent, "on-accent": lum(p.accent) > 0.3 ? "#101014" : "#ffffff", bg, surface: mix(mix(bg, ink, 0.06), p.accent, 0.07), "surface-2": mix(mix(bg, ink, 0.11), p.accent, 0.11),
      text, muted: mix(text, bg, 0.28), line: mix(bg, p.accent, 0.3), invert: dark ? "invert(1) hue-rotate(180deg)" : "none" };
    return v;
  },

  vars(p = undefined, at = ":root") { return at + "{" + Object.entries(this.colors(p)).map(([k, c]) => `--mod-${k}:${c}`).join(";") + "}"; },

  // ---- state ------------------------------------------------------------------------------------------------------
  get enabled() { return Services.prefs.getBoolPref(PREF_ALL, true); },
  set enabled(v) { Services.prefs.setBoolPref(PREF_ALL, !!v); },
  _on() { try { const a = JSON.parse(Services.prefs.getStringPref(PREF_ON, "[]")); return new Set(Array.isArray(a) ? a : []); } catch (e) { return new Set(); } },
  isOn(id) { return this._on().has(id); },
  // Returns the ids that were switched off to make room.
  setOn(id, on) {
    const s = this._on(), off = [];
    if (on) {
      const me = this._mods.get(id)?.meta;
      if (me) for (const o of s) {
        const m = this._mods.get(o)?.meta; if (!m || o === id) continue;
        if (this.clash(me, m)) { s.delete(o); off.push(o); }
      }
      s.add(id);
    } else s.delete(id);
    Services.prefs.setStringPref(PREF_ON, JSON.stringify([...s]));
    return off;
  },
  clash(a, b) {
    if (a.target !== b.target) return false;
    if (a.target === "folio") return a.changes.some(c => b.changes.includes(c));
    return a.replaces && b.replaces && a.sites.some(x => b.sites.some(y => x === y || x.endsWith("." + y) || y.endsWith("." + x)));
  },
  list() { const on = this._on(); return [...this._mods.values()].map(m => ({ ...m.meta, on: on.has(m.meta.id) })); },
  active(target) { if (!this.enabled) return []; const on = this._on(); return [...this._mods.values()].filter(m => m.meta.target === target && on.has(m.meta.id)); },

  async install(metaIn, css) {
    const meta = this.checkMeta(metaIn), bad = this.check(css);
    if (bad.length) throw new Error(bad.join("; "));
    const d = PathUtils.join(this.dir, meta.id);
    await IOUtils.makeDirectory(d, { createAncestors: true });
    await IOUtils.writeUTF8(PathUtils.join(d, "mod.css"), css, { tmpPath: PathUtils.join(d, "mod.css.tmp") });
    await IOUtils.writeJSON(PathUtils.join(d, "mod.json"), meta, { tmpPath: PathUtils.join(d, "mod.json.tmp") });
    this._mods.set(meta.id, { meta, css });
    if (this.isOn(meta.id)) this._changed();
    return meta;
  },
  async remove(id) {
    if (!ID.test(id)) return;
    this.setOn(id, false); this._mods.delete(id);
    await IOUtils.remove(PathUtils.join(this.dir, id), { recursive: true, ignoreAbsent: true });
    this._changed();
  },

  // ---- the signed list --------------------------------------------------------------------------------------------
  // catalog.json: { serial, mods: [{ meta, sha256, pick, builtin }], packs, blocked: [ids] }, catalog.sig = Ed25519 over its bytes.
  // Nothing in it is used before the signature fits. An older list than the last one seen is refused (no going back to a
  // version with a mod that was blocked since).
  catalog: null,
  async verify(bytes, sigB64) {
    for (const k of KEYS) {
      try {
        const key = await crypto.subtle.importKey("raw", b64(k), { name: "Ed25519" }, false, ["verify"]);
        if (await crypto.subtle.verify({ name: "Ed25519" }, key, b64(sigB64.trim()), bytes)) return true;
      } catch (e) {}
    }
    return false;
  },
  async useCatalog(bytes, sigB64) {
    if (!(await this.verify(bytes, sigB64))) throw new Error("not signed by Folio");
    const c = JSON.parse(new TextDecoder().decode(bytes));
    if (!Number.isInteger(c.serial) || c.serial < Services.prefs.getIntPref(PREF_SERIAL, 0)) throw new Error("older than the list already seen");
    c.mods = c.mods.map(m => ({ ...m, meta: this.checkMeta(m.meta) }));
    Services.prefs.setIntPref(PREF_SERIAL, c.serial);
    this.catalog = c;
    for (const id of c.blocked || []) if (this._mods.has(id)) await this.remove(id);
    this._changed();
    return c;
  },
  // A mod from the list: its file must be exactly the one that was approved.
  async installApproved(id, css) {
    const m = this.catalog?.mods.find(x => x.meta.id === id);
    if (!m || this.catalog.blocked?.includes(id)) throw new Error("not an approved mod");
    if (hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(css))) !== m.sha256) throw new Error("the file is not the approved one");
    return this.install(m.meta, css);
  },
  // ---- getting the list (nothing is asked for until someone opens the Mods page or has a mod installed) ----
  _css: new Map(),
  get base() { return Services.prefs.getStringPref("folio.mods.url", "https://folio-browser.github.io/mods/"); },
  async _get(path) {
    const r = await fetch(this.base + path, { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-cache" });
    if (!r.ok) throw new Error("could not load " + path + " (" + r.status + ")");
    return new Uint8Array(await r.arrayBuffer());
  },
  async refresh() {
    const [list, sig] = await Promise.all([this._get("catalog.json"), this._get("catalog.sig")]);
    await this.useCatalog(list, new TextDecoder().decode(sig));
    if (this.autoUpdate) for (const id of this.updates()) { try { await this.get(id); } catch (e) { console.warn("Folio Mods update:", id, e.message); } }
    return this.catalog;
  },
  // The approved CSS of a mod, kept in memory (the preview and the install use the same copy).
  async cssOf(id) {
    const m = this.catalog?.mods.find(x => x.meta.id === id), key = id + m?.sha256;
    if (!m) { if (this._mods.has(id)) return this._mods.get(id).css; throw new Error("not an approved mod"); }
    if (!this._css.has(key)) {
      const bytes = await this._get("mods/" + id + "/mod.css");
      if (hex(await crypto.subtle.digest("SHA-256", bytes)) !== m.sha256) throw new Error("the file is not the approved one");
      this._css.set(key, new TextDecoder().decode(bytes));
    }
    return this._css.get(key);
  },
  // Pictures of a website mod, taken by the camera (tools/shoot.sh) on the real site: data: URLs, checked against the list.
  async shot(id, name) {
    const m = this.catalog?.mods.find(x => x.meta.id === id), want = m?.shots?.[name];
    if (!want) return null;
    const key = id + name + want;
    if (!this._css.has(key)) {
      const bytes = await this._get("mods/" + id + "/shots/" + name + ".webp");
      if (hex(await crypto.subtle.digest("SHA-256", bytes)) !== want) throw new Error("picture is not the approved one");
      let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      this._css.set(key, "data:image/webp;base64," + btoa(bin));
    }
    return this._css.get(key);
  },
  // The maker's thumbnail (the card's cover): data: URL, checked against the signed list.
  async thumb(id) {
    const m = this.catalog?.mods.find(x => x.meta.id === id), t = m?.thumb;
    if (!t || !/^[0-9a-f]{64}$/.test(t.sha256) || !["webp", "png", "jpg", "gif"].includes(t.type)) return null;
    const key = "thumb" + id + t.sha256;
    if (!this._css.has(key)) {
      const bytes = await this._get("mods/" + id + "/thumb." + t.type);
      if (hex(await crypto.subtle.digest("SHA-256", bytes)) !== t.sha256) throw new Error("thumbnail is not the approved one");
      let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      this._css.set(key, "data:image/" + (t.type === "jpg" ? "jpeg" : t.type) + ";base64," + btoa(bin));
    }
    return this._css.get(key);
  },
  // Which of the 5 swatch palettes is nearest to the user's own (the pictures can't be taken in every color).
  nearest(pals) {
    const me = rgb(this.colors().accent); let best = 0, d = 1e9;
    pals.forEach((p, i) => { const x = rgb(p.accent), e = (x[0] - me[0]) ** 2 + (x[1] - me[1]) ** 2 + (x[2] - me[2]) ** 2; if (e < d) { d = e; best = i; } });
    return best;
  },
  async get(id) { return this.installApproved(id, await this.cssOf(id)); },
  get autoUpdate() { return Services.prefs.getBoolPref("folio.mods.autoUpdate", true); },
  set autoUpdate(v) { Services.prefs.setBoolPref("folio.mods.autoUpdate", !!v); },
  updates() {
    const n = v => v.split(".").map(Number), newer = (a, b) => { const x = n(a), y = n(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
    return (this.catalog?.mods || []).filter(m => this._mods.has(m.meta.id) && newer(m.meta.version, this._mods.get(m.meta.id).meta.version)).map(m => m.meta.id);
  },

  // ---- websites ---------------------------------------------------------------------------------------------------
  // { css, replaces } for a page, or null. `replaces`: the mod is a whole look, so Folio's own theme for that site steps aside.
  async forPage(href) {
    if (this._ready) await this._ready;
    const mods = this.active("site"); if (!mods.length) return null;
    let u; try { u = new URL(href); } catch (e) { return null; }
    const hit = mods.filter(m => m.meta.sites.some(s => u.hostname === s || u.hostname.endsWith("." + s)));
    return hit.length ? { css: this.vars() + "\n" + hit.map(m => m.css).join("\n"), replaces: hit.some(m => m.meta.replaces) } : null;
  },

  // ---- Folio's windows --------------------------------------------------------------------------------------------
  addWindow(win) {
    if (this._wins.has(win)) return;
    this._wins.set(win, []); win.addEventListener("unload", () => this._wins.delete(win), { once: true });
    this._paint(win);
  },
  _paint(win) {
    const U = win.windowUtils, old = this._wins.get(win), mods = this.active("folio"), next = [];
    if (mods.length) {
      next.push([uri(GUARD), U.AGENT_SHEET], [uri(this.vars()), U.AUTHOR_SHEET]);
      for (const m of mods) next.push([uri(m.css), U.AUTHOR_SHEET]);
    }
    const same = (a, b) => a[0] === b[0] && a[1] === b[1];
    for (const o of old) if (!next.some(n => same(o, n))) { try { U.removeSheetUsingURIString(o[0], o[1]); } catch (e) {} }
    for (const n of next) if (!old.some(o => same(o, n))) { try { U.loadSheetUsingURIString(n[0], n[1]); } catch (e) { console.warn("Folio Mods:", e); } }
    this._wins.set(win, next);
  },
  onChange(fn) { this._listeners.add(fn); return () => this._listeners.delete(fn); },
  _changed() { for (const w of this._wins.keys()) this._paint(w); for (const f of this._listeners) { try { f(); } catch (e) {} } },
};
