/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Import from Arc (FolioArc). Split out of folio-sidebar.js 2026-11-26, no code change, same load order.

// ---- Import from Arc (2026-11-22): Arc's spaces, folders, pinned tabs and Favorites, in one click ----
// Arc keeps its whole sidebar in StorableSidebar.json (Windows: %LOCALAPPDATA%\Packages\TheBrowserCompany.Arc_*\LocalCache\
// Local\Arc\, macOS: ~/Library/Application Support/Arc/). Format, as read by the open-source converters (ivnvxd/arc-export):
// sidebar.containers[] has a {global} marker; the container after it holds `spaces` and `items`, both lists that may
// alternate id strings with objects. A space's newContainerIDs pairs {pinned}/{unpinned} markers with container ids; an
// item has id, parentID, childrenIds, title and, for a tab, data.tab.savedURL/savedTitle. Favorites (the icon grid) sit in
// a container listed in topAppsContainerIDs: imported as Essentials when present, skipped when not.
// Arc spaces become Folio spaces, Arc folders become Folio folders (nested ones flattened as "Parent / Child"), pinned tabs
// become lazy tabs (they load only when opened: no memory or data spent on import). Importing twice adds nothing twice.
const FolioArc = {
  async findFile() {
    const cands = [];
    try {
      const local = Services.env.get("LOCALAPPDATA");
      if (local) {
        const pk = PathUtils.join(local, "Packages");
        for (const d of await IOUtils.getChildren(pk).catch(() => [])) {
          if (PathUtils.filename(d).startsWith("TheBrowserCompany.Arc")) cands.push(PathUtils.join(d, "LocalCache", "Local", "Arc", "StorableSidebar.json"));
        }
      }
    } catch (e) { /* not Windows */ }
    try { cands.push(PathUtils.join(Services.dirsvc.get("Home", Ci.nsIFile).path, "Library", "Application Support", "Arc", "StorableSidebar.json")); } catch (e) {}
    for (const p of cands) if (await IOUtils.exists(p).catch(() => false)) return p;
    return null;
  },

  // Arc's lists alternate "id", {object}: keep the objects.
  objs(list) { return (list || []).filter(x => x && typeof x === "object"); },
  // [{marker}, "id", {marker}, "id"] (newer Arc) or ["marker", "id", "marker", "id"] (older Arc) -> { marker: id }
  pairs(list) {
    const out = {};
    const a = list || [];
    for (let i = 0; i + 1 < a.length; i += 2) {
      const m = a[i], id = a[i + 1];
      if (typeof id !== "string") { i--; continue; }
      if (m && typeof m === "object") for (const k of Object.keys(m)) out[k] = id;
      else if (typeof m === "string") out[m] = id;
    }
    return out;
  },
  emojiOf(space) {
    const it = space?.customInfo?.iconType || {};
    for (const k of ["emoji_v2", "emoji"]) if (typeof it[k] === "string" && it[k]) return it[k];
    return null;
  },

  // -> { spaces: [{ name, icon, folders: [{ name, tabs }], tabs }], favorites: [{ url, title }] }
  parse(json) {
    const containers = json?.sidebar?.containers;
    if (!Array.isArray(containers)) throw new Error("not an Arc sidebar file");
    // The data block normally follows the {global} marker; some Arc files have no marker, so fall back to the first block
    // that holds spaces and items.
    const gi = containers.findIndex(c => c && typeof c === "object" && "global" in c);
    const isData = c => c && typeof c === "object" && Array.isArray(c.spaces) && Array.isArray(c.items);
    // Without a marker, take the data block with the most spaces that have pinned tabs: a Little Arc window has one untitled
    // space, so the first block is not always the main sidebar.
    const pinnedSpaces = c => this.objs(c.spaces).filter(s => { const n = this.pairs(s.newContainerIDs); return n.pinned || this.pairs(s.containerIDs).pinned; }).length;
    const box = gi >= 0 && isData(containers[gi + 1]) ? containers[gi + 1]
      : containers.filter(isData).sort((x, y) => (pinnedSpaces(y) - pinnedSpaces(x)) || (y.items.length - x.items.length))[0];
    if (!box) throw new Error("no Arc data found in the file");
    // Prefer each space's newer container list; fall back to the older one.
    const idsOf = s => { const n = this.pairs(s.newContainerIDs); return n.pinned ? n : this.pairs(s.containerIDs); };
    const items = new Map(this.objs(box.items).filter(i => i.id).map(i => [i.id, i]));
    const kids = (id) => {
      const p = items.get(id);
      const order = Array.isArray(p?.childrenIds) ? p.childrenIds.filter(k => items.has(k)) : [];
      const rest = [...items.values()].filter(i => i.parentID === id && !order.includes(i.id)).map(i => i.id);
      return [...order, ...rest].map(k => items.get(k));
    };
    const asTab = (i) => {
      const t = i?.data?.tab;
      if (!t?.savedURL || !/^https?:/i.test(t.savedURL)) return null;
      // A tab renamed in Arc has its own title next to the page's savedTitle: keep that name in Folio (Rename tab).
      return { url: t.savedURL, title: i.title || t.savedTitle || t.savedURL, ...(i.title && i.title !== t.savedTitle ? { name: i.title } : {}) };
    };
    // A container's tabs and folders; nested folders flattened into "Parent / Child".
    // `seen` guards against loops (an item listed under its own child): each item is visited once per space.
    const collect = (id, path, folders, loose, seen = new Set([id])) => {
      for (const i of kids(id)) {
        if (seen.has(i.id)) continue;
        seen.add(i.id);
        const tab = asTab(i);
        if (tab) { (path ? folders.get(path) : loose).push(tab); continue; }
        // A split view is a wrapper around 2-4 tabs, not a folder: its tabs go into the parent (as Zen's importer does).
        if (i.data?.splitView) { collect(i.id, path, folders, loose, seen); continue; }
        if (!i.data?.tab && (i.title || kids(i.id).length)) {
          const name = path ? `${path} / ${i.title || "Folder"}` : (i.title || "Folder");
          if (!folders.has(name)) folders.set(name, []);
          collect(i.id, name, folders, loose, seen);
        }
      }
    };
    const spaces = [];
    let n = 1;
    for (const s of this.objs(box.spaces)) {
      const ids = idsOf(s);
      if (!ids.pinned) continue;
      const folders = new Map(), loose = [];
      collect(ids.pinned, "", folders, loose);
      spaces.push({ name: s.title || `Space ${n++}`, icon: this.emojiOf(s),
        folders: [...folders].map(([name, tabs]) => ({ name, tabs })).filter(f => f.tabs.length), tabs: loose });
    }
    const favorites = [];
    for (const fid of Object.values(this.pairs(box.topAppsContainerIDs))) {
      for (const i of kids(fid)) { const t = asTab(i); if (t) favorites.push(t); }
    }
    return { spaces, favorites };
  },

  // Creates everything in this window. Returns counts.
  apply(data) {
    const S = window.FolioSidebar;
    const res = { spaces: 0, folders: 0, tabs: 0, favorites: 0 };
    const spaces = S.spaces();
    const folders = S.folders();
    const seen = new Set(gBrowser.tabs.map(t => `${S.tabSpace(t)}|${t.linkedBrowser?.currentURI?.spec || ""}`));
    for (const s of data.spaces) {
      // A space with the same name (imported before, or the user's own "Personal") is merged into, not duplicated.
      let sp = spaces.find(x => x.importedFrom === "arc" && x.name === s.name) || spaces.find(x => x.name.toLowerCase() === s.name.toLowerCase());
      if (!sp) {
        sp = { id: "s" + Math.random().toString(36).slice(2, 10), name: s.name, color: S.SPACE_COLORS[spaces.length % S.SPACE_COLORS.length], importedFrom: "arc" };
        if (s.icon) sp.icon = s.icon;
        spaces.push(sp);
        res.spaces++;
      }
      const add = (t, folderId) => {
        const key = `${sp.id}|${t.url}`;
        if (seen.has(key)) return;
        seen.add(key);
        const tab = gBrowser.addTrustedTab(t.url, { createLazyBrowser: true, inBackground: true, lazyTabTitle: t.title });
        S.setTabSpace(tab, sp.id);
        if (folderId) S.setTabFolder(tab, folderId);
        if (t.name) S.setTabName?.(tab, t.name);
        (this._newTabs ??= []).push({ tab, url: t.url });
        res.tabs++;
      };
      for (const t of s.tabs) add(t, "");
      for (const f of s.folders) {
        let fo = folders.find(x => x.spaceId === sp.id && x.name === f.name);
        if (!fo) { fo = { id: "f" + Math.random().toString(36).slice(2, 10), name: f.name, spaceId: sp.id, open: false }; folders.push(fo); res.folders++; }
        for (const t of f.tabs) add(t, fo.id);
      }
    }
    S.setSpaces(spaces);
    S.setFolders(folders);
    const ess = S.essEntries();
    for (const f of data.favorites) {
      if (ess.some(e => S.hostOf(e.url) === S.hostOf(f.url))) continue;
      ess.push({ url: f.url, color: null, icon: null });
      res.favorites++;
    }
    S.setEssEntries(ess);
    S.applySpaces();
    S.renderTabs(); // also redraws Essentials (the folio.essentials pref observer does too)
    return res;
  },

  async importFrom(path) {
    // readUTF8 + JSON.parse, not readJSON: a byte-order mark at the start of the file (Windows tools add one) would make readJSON throw.
    const data = this.parse(JSON.parse((await IOUtils.readUTF8(path)).replace(/^\uFEFF/, "")));
    this._newTabs = [];
    const res = this.apply(data);
    this.fetchIcons(data, this._newTabs);  // in the background: the import itself is already done
    return { ...res, file: path };
  },

  // ---- Icons for what was imported (2026-12-11) ----
  // A fresh Folio has never visited these sites, so its icon store is empty: Essentials showed letters ("M", "C") and
  // imported tabs a blank square until opened. Each SITE is asked once for its own icon (the icon its home page names,
  // else /favicon.ico; no cookies sent, no third-party icon service), shrunk to 64 px and kept as a data: URL, so it
  // survives sleeping tabs and restarts. Sites that don't answer within 8 s keep the letter.
  async siteIcon(pageUrl) {
    const S = window.FolioSidebar;
    const local = await S.placesIcon?.(pageUrl).catch(() => null);
    if (local) return local;
    let origin;
    try { origin = new URL(pageUrl).origin; } catch (e) { return null; }
    const get = async (u, kind) => {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 8000);
      try {
        const r = await fetch(u, { credentials: "omit", signal: ctl.signal, redirect: "follow" });
        if (!r.ok) return null;
        if (kind === "text") {
          // Only the <head> is needed: stop reading there (YouTube's home page is ~1 MB).
          const rd = r.body.getReader(), dec = new TextDecoder(); let t = "";
          while (t.length < 300000) {
            const { value, done } = await rd.read(); if (done) break;
            t += dec.decode(value, { stream: true });
            if (/<\/head>/i.test(t)) break;
          }
          rd.cancel().catch(() => {});
          return t;
        }
        const b = await r.blob();
        return b.size && b.size < 512000 && /^image\//.test(b.type || "image/") ? b : null;
      } catch (e) { return null; } finally { clearTimeout(timer); }
    };
    const shrink = async (blob) => {
      const url = URL.createObjectURL(blob);
      try {
        const img = new Image(); img.src = url; await img.decode();
        const c = document.createElement("canvas"); c.width = c.height = 64;
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0, 64, 64);
        // A near-black logo (GitHub's) vanishes on Folio's dark tiles: put it on a white circle, like app launchers do.
        const px = g.getImageData(0, 0, 64, 64).data;
        let sum = 0, n = 0;
        for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 128) { sum += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; n++; }
        const dark = !document.documentElement.hasAttribute("folio-light");
        if (dark && n > 200 && sum / n < 45) {
          g.clearRect(0, 0, 64, 64);
          g.fillStyle = "#f4f3f8"; g.beginPath(); g.arc(32, 32, 32, 0, Math.PI * 2); g.fill();
          g.drawImage(img, 13, 13, 38, 38);
        }
        return c.toDataURL("image/png");
      } catch (e) { return null; } finally { URL.revokeObjectURL(url); }
    };
    // The tiny /favicon.ico first (a few KB, almost every site has one); the home page's <link rel=icon> only if it fails.
    const ico = await get(origin + "/favicon.ico", "blob");
    const icoUrl = ico && await shrink(ico);
    if (icoUrl) return icoUrl;
    const cands = [];
    const html = await get(origin + "/", "text");
    if (html) {
      const doc = new DOMParser().parseFromString(html, "text/html");
      // Sites offer light and dark icons (media="(prefers-color-scheme: dark)"): take the ones meant for how Folio looks now.
      const fits = (l) => { const m = l.getAttribute("media"); try { return !m || window.matchMedia(m).matches; } catch (e) { return true; } };
      const links = [...doc.querySelectorAll("link[rel][href]")].filter(l => /(^|\s)(icon|apple-touch-icon)(\s|$)/i.test(l.getAttribute("rel")) && fits(l));
      const score = (l) => {
        const sz = Math.max(0, ...(l.getAttribute("sizes") || "").split(/\s+/).map(x => parseInt(x, 10) || 0));
        return (/svg/i.test(l.getAttribute("type") || l.getAttribute("href")) ? 1000 : 0) + (sz >= 32 && sz <= 256 ? 500 - Math.abs(sz - 64) : sz) + (/apple/i.test(l.getAttribute("rel")) ? -50 : 0);
      };
      for (const l of links.sort((a, b) => score(b) - score(a))) {
        try { cands.push(new URL(l.getAttribute("href"), origin + "/").href); } catch (e) {}
      }
    }
    for (const u of cands.slice(0, 3)) {
      if (!/^https?:/.test(u)) continue;
      const b = await get(u, "blob");
      const d = b && await shrink(b);
      if (d) return d;
    }
    return null;
  },
  async fetchIcons(data, tabs) {
    const S = window.FolioSidebar;
    const originOf = (u) => { try { return new URL(u).origin; } catch (e) { return ""; } };
    const favUrls = data.favorites.map(f => f.url);
    const sites = [...new Set([...favUrls, ...tabs.map(t => t.url)].map(originOf).filter(o => /^https?:/.test(o)))];
    // Each icon is applied the moment its site answers (2026-12-11: waiting for all of them let one slow site, 8 s x 4 tries,
    // keep every Essential a letter for half a minute).
    const applyOne = (origin, icon) => {
      if (!icon) return;
      const ess = S.essEntries();
      let changed = false;
      const next = ess.map(e => (!e.icon && favUrls.includes(e.url) && originOf(e.url) === origin) ? (changed = true, { ...e, icon }) : e);
      if (changed) S.setEssEntries(next);
      // Tabs: only ones that still have no icon of their own (a tab opened meanwhile got the real one).
      for (const { tab, url } of tabs) {
        if (!tab.isConnected || tab.getAttribute("image") || originOf(url) !== origin) continue;
        // setIcon alone is lost on restart for a tab that never loaded (session data keeps no icon for it, Zen's bug
        // gh-17080): the icon is also saved with the tab, and the sidebar falls back to it (FolioSidebar.tabIcon).
        try { SessionStore.setCustomTabValue(tab, "folioIcon", icon); tab.folioIcon = icon; gBrowser.setIcon(tab, icon); } catch (e) {}
      }
      S.renderTabs?.();
    };
    const queue = [...sites];
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
      while (queue.length) { const o = queue.shift(); applyOne(o, await this.siteIcon(o + "/").catch(() => null)); }
    }));
  },
};
window.FolioArc = FolioArc;

