/* Folio Sync (desktop). Own sync, no account: pair by QR, AES-256-GCM end to end, dumb relay.
 * Wire format: /mnt/ssd/firefox-build/sync/FORMAT.md (Android must match it). */
const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
});
import { setTimeout, clearTimeout, setInterval, clearInterval } from "resource://gre/modules/Timer.sys.mjs";
import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";

const P = Services.prefs;
const PREF_KEY = "folio.sync.key", PREF_DEV = "folio.sync.device", PREF_RELAY = "folio.sync.relay";
const SPACE_PREFS = { spaces: "folio.spaces", folders: "folio.folders", essentials: "folio.essentials.urls" };
const ROOTS = ["toolbar_____", "menu________", "unfiled_____", "mobile______"];
const DAY = 86400000, TOMB = 60 * DAY, HIST = 30 * DAY;

const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = b => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const hex = b => Array.from(b, x => x.toString(16).padStart(2, "0")).join("");

export const FolioSync = {
  _timer: null, _busy: false, _again: false, _applying: false, _cryptoKey: null, status: "off", lastSync: 0,

  get paired() { return !!P.getStringPref(PREF_KEY, ""); },
  get relay() { return P.getStringPref(PREF_RELAY, "https://folio-sync.folio-browser.workers.dev").replace(/\/$/, ""); },
  get deviceId() {
    let d = P.getStringPref(PREF_DEV, "");
    if (!d) { d = hex(crypto.getRandomValues(new Uint8Array(8))); P.setStringPref(PREF_DEV, d); }
    return d;
  },

  /** New sync group on this device; returns the pairing text for the QR. */
  create() {
    P.setStringPref(PREF_KEY, b64u(crypto.getRandomValues(new Uint8Array(32))));
    this._cryptoKey = null; this._baseCache = {}; IOUtils.remove(this._basePath()).catch(() => {});
    this.start(); return this.pairingText();
  },
  /** Join with a pairing text from another device's QR. */
  join(text) {
    const m = /^folio-sync:1:([A-Za-z0-9_-]{43})$/.exec(String(text).trim());
    if (!m) throw new Error("Not a Folio Sync code");
    P.setStringPref(PREF_KEY, m[1]); this._cryptoKey = null; this._baseCache = {}; IOUtils.remove(this._basePath()).catch(() => {});
    this.start(); return true;
  },
  leave() { P.clearUserPref(PREF_KEY); this._baseCache = {}; IOUtils.remove(this._basePath()).catch(() => {}); this._cryptoKey = null; this.stop(); this.status = "off"; },
  pairingText() { return this.paired ? "folio-sync:1:" + P.getStringPref(PREF_KEY) : ""; },

  async syncId() {
    const h = await crypto.subtle.digest("SHA-256", enc.encode("folio-sync-id:" + P.getStringPref(PREF_KEY)));
    return hex(new Uint8Array(h)).slice(0, 32);
  },
  async _key() {
    if (!this._cryptoKey) this._cryptoKey = await crypto.subtle.importKey("raw", unb64u(P.getStringPref(PREF_KEY)), "AES-GCM", false, ["encrypt", "decrypt"]);
    return this._cryptoKey;
  },
  async seal(obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await this._key(), enc.encode(JSON.stringify(obj))));
    const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
    let s = ""; for (let i = 0; i < all.length; i += 0x8000) s += String.fromCharCode(...all.subarray(i, i + 0x8000));
    return btoa(s);
  },
  async open(blob) {
    const all = Uint8Array.from(atob(blob), c => c.charCodeAt(0));
    return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.subarray(0, 12) }, await this._key(), all.subarray(12))));
  },

  async _get(kind) {
    const r = await fetch(`${this.relay}/s/${await this.syncId()}/${kind}`, { cache: "no-store" });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error("relay " + r.status);
    return this.open(await r.text());
  },
  async _put(kind, items) {
    const body = await this.seal({ v: 1, kind, device: this.deviceId, updated: Date.now(), items });
    const r = await fetch(`${this.relay}/s/${await this.syncId()}/${kind}`, { method: "PUT", body });
    if (!r.ok) throw new Error("relay " + r.status);
  },
  async _index() {
    const r = await fetch(`${this.relay}/s/${await this.syncId()}`, { cache: "no-store" });
    if (!r.ok) throw new Error("relay " + r.status);
    return r.json();
  },

  /** Per item, newest mod wins; ties go to the larger device id. */
  merge(a, b, devA, devB) {
    const out = { ...a };
    for (const [id, it] of Object.entries(b || {})) {
      const mine = out[id];
      if (!mine || it.mod > mine.mod || (it.mod === mine.mod && devB > devA)) out[id] = it;
    }
    const cut = Date.now() - TOMB;
    for (const [id, it] of Object.entries(out)) if (it.deleted && it.mod < cut) delete out[id];
    return out;
  },

  _basePath() { return PathUtils.join(PathUtils.profileDir, "folio-sync-base.json"); },
  async _loadBase() { try { return await IOUtils.readJSON(this._basePath()); } catch (e) { return {}; } },
  async _saveBase(b) { await IOUtils.writeJSON(this._basePath(), b, { tmpPath: this._basePath() + ".tmp" }); },
  /** Local snapshot -> items: unchanged since the last merge keeps its mod, changed gets now, gone gets a tombstone. */
  stamp(local, base, tombstones = true) {
    const now = Date.now(), out = {};
    const body = x => { const { mod: _m, ...r } = x; return JSON.stringify(r); };
    for (const [id, it] of Object.entries(local)) {
      const b = base[id];
      out[id] = b && !b.deleted && body(b) === body({ ...it, mod: 0 }) ? b : { ...it, mod: now };
    }
    for (const [id, b] of Object.entries(base)) {
      if (id in local) continue;
      if (b.deleted) out[id] = b;
      else if (tombstones) out[id] = { deleted: true, mod: now };
    }
    return out;
  },

  // ---- local readers / writers ----
  readSpaces() {
    const o = {};
    for (const [id, pref] of Object.entries(SPACE_PREFS)) o[id] = { json: P.getStringPref(pref, id === "essentials" ? "[]" : "[]") };
    return o;
  },
  writeSpaces(items) {
    for (const [id, pref] of Object.entries(SPACE_PREFS)) {
      const it = items[id];
      if (it && !it.deleted && typeof it.json === "string" && it.json !== P.getStringPref(pref, "")) P.setStringPref(pref, it.json);
    }
  },
  async readBookmarks() {
    const o = {};
    const walk = (n, parent) => {
      if (!ROOTS.includes(n.guid) && parent) {
        const type = n.type === "text/x-moz-place" ? "url" : n.type === "text/x-moz-place-container" ? "folder" : "sep";
        o[n.guid] = { type, url: n.uri || "", title: n.title || "", parent, index: n.index };
      }
      if (n.guid === "tags________") return;
      for (const c of n.children || []) walk(c, n.guid === "root________" ? null : n.guid);
    };
    walk(await lazy.PlacesUtils.promiseBookmarksTree(lazy.PlacesUtils.bookmarks.rootGuid), null);
    // children of roots: parent must be the root guid itself
    return o;
  },
  async writeBookmarks(items) {
    const B = lazy.PlacesUtils.bookmarks;
    const TYPES = { url: B.TYPE_BOOKMARK, folder: B.TYPE_FOLDER, sep: B.TYPE_SEPARATOR };
    const live = Object.entries(items).filter(([, it]) => !it.deleted);
    // folders before their children: repeat until nothing more can be placed
    let pending = live, guard = 0;
    while (pending.length && guard++ < 20) {
      const next = [];
      for (const [guid, it] of pending) {
        const parent = await B.fetch(it.parent);
        if (!parent) { next.push([guid, it]); continue; }
        const cur = await B.fetch(guid);
        try {
          if (!cur) await B.insert({ guid, parentGuid: it.parent, type: TYPES[it.type], url: it.type === "url" ? it.url : undefined, title: it.type === "sep" ? undefined : it.title, index: B.DEFAULT_INDEX });
          else if ((it.type === "url" && cur.url?.href !== it.url) || (it.type !== "sep" && cur.title !== it.title) || cur.parentGuid !== it.parent)
            await B.update({ guid, parentGuid: it.parent, index: B.DEFAULT_INDEX, title: it.type === "sep" ? undefined : it.title, url: it.type === "url" ? it.url : undefined });
        } catch (e) { console.error("FolioSync bookmark", guid, e); }
      }
      if (next.length === pending.length) break;
      pending = next;
    }
    for (const [guid, it] of Object.entries(items)) if (it.deleted) { try { if (await B.fetch(guid)) await B.remove(guid); } catch (e) {} }
  },
  async readHistory() {
    const db = await lazy.PlacesUtils.promiseDBConnection();
    const rows = await db.execute(
      "SELECT url, title, last_visit_date FROM moz_places WHERE last_visit_date > :since AND hidden = 0 ORDER BY last_visit_date DESC LIMIT 3000",
      { since: (Date.now() - HIST) * 1000 });
    const o = {};
    for (const r of rows) {
      const url = r.getResultByName("url");
      if (!/^https?:/.test(url)) continue;
      o[url] = { title: r.getResultByName("title") || "", last: Math.floor(r.getResultByName("last_visit_date") / 1000) };
    }
    return o;
  },
  async writeHistory(items) {
    const mine = await this.readHistory(), add = [];
    for (const [url, it] of Object.entries(items)) {
      if (it.deleted || !/^https?:/.test(url) || it.last < Date.now() - HIST) continue;
      if (mine[url] && mine[url].last >= it.last) continue;
      add.push({ url, title: it.title || undefined, visits: [{ date: new Date(it.last), transition: lazy.PlacesUtils.history.TRANSITIONS.LINK }] });
    }
    if (add.length) await lazy.PlacesUtils.history.insertMany(add).catch(e => console.error("FolioSync history", e));
  },
  readTabs() {
    const list = [];
    for (const w of Services.wm.getEnumerator("navigator:browser")) {
      if (w.closed || lazy.PrivateBrowsingUtils.isWindowPrivate(w)) continue;
      for (const t of w.gBrowser?.tabs || []) {
        const u = t.linkedBrowser?.currentURI?.spec || "";
        if (/^https?:/.test(u)) list.push({ url: u, title: t.label, space: t.getAttribute("folio-space") || "" });
      }
    }
    return { tabs: { list } };
  },

  /** Other devices' open tabs: [{device, name, platform, tabs}] */
  async otherTabs() {
    const idx = await this._index(), out = [];
    for (const k of Object.keys(idx)) {
      if (!k.startsWith("tabs-") || k === "tabs-" + this.deviceId) continue;
      const d = k.slice(5), t = await this._get(k).catch(() => null), info = await this._get("devices-" + d).catch(() => null);
      out.push({ device: d, name: info?.items?.info?.name || d, platform: info?.items?.info?.platform || "", tabs: t?.items?.tabs?.list || [] });
    }
    return out;
  },

  async syncKind(kind, read, write, tombstones = true) {
    const all = this._baseCache || (this._baseCache = await this._loadBase());
    const remote = await this._get(kind);
    const remoteItems = remote?.items || {};
    let localItems = this.stamp(await read(), all[kind] || {}, tombstones);
    // First sync of this kind on this device (just joined): what the group already has wins over local defaults,
    // so a new phone never wipes your spaces. Local-only items still go up.
    if (!all[kind]) for (const id of Object.keys(localItems)) if (remoteItems[id]) localItems[id] = { ...localItems[id], mod: 0 };
    const merged = this.merge(localItems, remoteItems, this.deviceId, remote?.device || "");
    this._applying = true;
    try { await write(merged); } finally { this._applying = false; }
    if (JSON.stringify(merged) !== JSON.stringify(remoteItems)) await this._put(kind, merged);
    all[kind] = merged; await this._saveBase(all);
  },

  async syncNow() {
    if (!this.paired) return;
    if (this._busy) { this._again = true; return; }
    this._busy = true; this.status = "syncing"; Services.obs.notifyObservers(null, "folio-sync-status");
    try {
      await this.syncKind("spaces", async () => this.readSpaces(), async m => this.writeSpaces(m));
      await this.syncKind("bookmarks", () => this.readBookmarks(), m => this.writeBookmarks(m));
      await this.syncKind("history", () => this.readHistory(), m => this.writeHistory(m), false);
      await this._put("tabs-" + this.deviceId, { tabs: { ...this.readTabs().tabs, mod: Date.now() } });
      await this._put("devices-" + this.deviceId, { info: { name: this.deviceName(), platform: AppConstants.platform === "win" ? "windows" : "linux", seen: Date.now(), mod: Date.now() } });
      this.status = "ok"; this.lastSync = Date.now();
    } catch (e) {
      console.error("FolioSync", e); this.status = "error: " + e.message;
    } finally {
      this._busy = false; Services.obs.notifyObservers(null, "folio-sync-status");
      if (this._again) { this._again = false; this.soon(); }
    }
  },
  deviceName() {
    const n = P.getStringPref("folio.sync.name", "");
    if (n) return n;
    try { return Services.sysinfo.getProperty("host") || "Computer"; } catch (e) { return "Computer"; }
  },

  soon(ms = 4000) { if (!this.paired) return; clearTimeout(this._soon); this._soon = setTimeout(() => this.syncNow(), ms); },
  start() {
    if (!this.paired || this._timer) { this.soon(500); return; }
    this._timer = setInterval(() => this.syncNow(), P.getIntPref("folio.sync.interval", 120) * 1000);
    for (const pref of Object.values(SPACE_PREFS)) P.addObserver(pref, this);
    lazy.PlacesUtils.observers.addListener(["bookmark-added", "bookmark-removed", "bookmark-moved", "bookmark-title-changed", "bookmark-url-changed"], this._pl = () => { if (!this._applying) this.soon(); });
    this.soon(1500);
  },
  stop() {
    clearInterval(this._timer); this._timer = null; clearTimeout(this._soon);
    for (const pref of Object.values(SPACE_PREFS)) P.removeObserver(pref, this);
    if (this._pl) lazy.PlacesUtils.observers.removeListener(["bookmark-added", "bookmark-removed", "bookmark-moved", "bookmark-title-changed", "bookmark-url-changed"], this._pl);
  },
  observe() { if (!this._applying) this.soon(); },
  init() { if (this.paired) this.start(); },
};
