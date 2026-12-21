/* Folio Pages actor, page half (2026-12-01). On every http(s) page (and frame) it asks the browser what this page needs and
 * does only that:
 *   css  a ready-made stylesheet for a known site: applied as an author-level sheet (no script, no <style> tag, CSP-proof);
 *   dr   everything else: Dark Reader, loaded into a sandbox only now (the old add-on put it in every page);
 *   wa   the WhatsApp skin (the old Site Skins add-on's content script, run unchanged in a sandbox with a tiny chrome.* shim).
 * The browser tells every page again when the wallpaper / palette changes (Pages:Changed). */
const RES = "resource://folio-pages/";
const SKIN = "resource://folio-skins/";
const AUTHOR = Ci.nsIDOMWindowUtils.AUTHOR_SHEET;

export class FolioPagesChild extends JSWindowActorChild {
  #token = 0;
  #sheet = null;      // { uri }
  #mod = null;        // FolioMods sheet (uri), on top of whatever the page gets
  #dr = null;         // sandbox
  #wa = null;         // { sb, listener }
  #amo = null;        // MutationObserver relabelling "Add to Firefox" on addons.mozilla.org
  #guard = null;      // contrast guard for css themes: { mo, timer, fixed: [] }

  handleEvent(event) {
    if (event.type === "DOMDocElementInserted") this.#init();
  }
  receiveMessage(msg) {
    if (msg.name === "Pages:Changed") this.#init();
  }
  didDestroy() { this.#clear(true); try { this.#amo?.disconnect(); } catch (e) {} this.#amo = null; }

  async #init() {
    const win = this.contentWindow;
    if (!win || !win.document) return;
    // addons.mozilla.org says "Add to Firefox" on its install buttons. Folio is the browser installing it, so the button
    // says "Add to Folio" (Sammy, 2026-12-13). Only the button labels change; the page and the install itself are untouched.
    if (win.location.hostname === "addons.mozilla.org" && win === win.top) this.#amoLabels(win);
    const token = ++this.#token;
    let res;
    try { res = await this.sendQuery("Pages:Init", { href: win.location.href }); } catch (e) { return; }
    if (token !== this.#token || !this.contentWindow) return;
    this.#setMod(res?.mod || "");
    if (res?.mode === "wa" && this.#wa) { this.#pushWa(res.theme); return; }
    this.#clear(false);
    if (!res || res.mode === "off") return;
    if (res.mode === "wa") return this.#runWa(res.theme);
    // A light page (Folio on a light look, or a light desktop) keeps its own look: these are dark styles.
    if (win.matchMedia("(prefers-color-scheme: light)").matches) return;
    if (res.mode === "css") {
      this.#sheetFrom("data:text/css;charset=utf-8," + encodeURIComponent(res.css.replace(/@import[^;]+;/g, "")));
      if (win === win.top) this.#startGuard(win);
    }
    else if (res.mode === "dr") this.#runDr(res.roles);
  }

  #amoLabels(win) {
    if (this.#amo) return;
    const fix = (root) => {
      const it = win.document.createTreeWalker(root, win.NodeFilter.SHOW_TEXT);
      for (let n = it.nextNode(); n; n = it.nextNode()) {
        if (/\b(?:to|from) Firefox\b/.test(n.data) && n.parentElement?.closest("button, a, [role=button]")) {
          n.data = n.data.replace(/\b(to|from) Firefox\b/g, "$1 Folio");
        }
      }
    };
    const start = () => {
      if (!win.document.documentElement) return;
      fix(win.document.documentElement);
      const mo = new win.MutationObserver(list => {
        for (const m of list) {
          if (m.type === "characterData") { if (m.target.parentNode) fix(m.target.parentNode); }
          else for (const n of m.addedNodes) fix(n.nodeType === 3 ? n.parentNode || n : n);
        }
      });
      mo.observe(win.document.documentElement, { childList: true, subtree: true, characterData: true });
      this.#amo = mo;
    };
    start();
  }

  #setMod(css) {
    const next = css ? "data:text/css;charset=utf-8," + encodeURIComponent(css) : null, U = this.contentWindow.windowUtils;
    if (next === this.#mod) return;
    const old = this.#mod; this.#mod = next;
    try { if (next) U.loadSheetUsingURIString(next, AUTHOR); } catch (e) { console.warn("Folio Mods sheet:", e); }
    try { if (old) U.removeSheetUsingURIString(old, AUTHOR); } catch (e) {}
  }
  #sheetFrom(uri) {
    try { this.contentWindow.windowUtils.loadSheetUsingURIString(uri, AUTHOR); this.#sheet = { uri }; } catch (e) { console.warn("Folio Pages sheet:", e); }
  }
  // ---- contrast guard (2026-12-16, Sammy: "no styling bugs whatsoever") ------------------------------------------------
  // A hand-made site theme can only cover what its author saw: Gmail with a picture theme left a dark editor in a white
  // card, and emails with hard-coded colors keep black text on the now-dark pane. After the theme applies, text that reads
  // dark-on-dark or light-on-light gets a readable color (the theme's own text color on dark, near-black on light).
  // Cheap by design (the see-through lesson): one capped pass after load, then only nodes the page adds, debounced.
  #startGuard(win) {
    this.#stopGuard();
    const g = { mo: null, timer: 0, fixed: [], added: new Set() };
    this.#guard = g;
    const lum = c => {
      const m = /rgba?\(([^)]+)\)/.exec(c || ""); if (!m) return null;
      const v = m[1].split(",").map(parseFloat);
      if (v.length > 3 && v[3] < 0.5) return null;
      const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(v[0]) + 0.7152 * f(v[1]) + 0.0722 * f(v[2]);
    };
    const bgOf = (el, cs) => {
      for (let e = el, d = 0; e && e.nodeType === 1 && d < 25; e = e.parentElement, d++) {
        const l = lum((e === el ? cs : win.getComputedStyle(e)).backgroundColor);
        if (l !== null) return l;
      }
      return lum(win.getComputedStyle(win.document.body).backgroundColor) ?? 0;
    };
    // Fixed readable colors: the page's own text color can itself be the dark one (Gmail's body text is #202124).
    const LIGHT = "#ebe9f0", DARK = "#1f1f24";
    const check = (roots, cap) => {
      let n = 0;
      for (const root of roots) {
        const w = win.document.createTreeWalker(root, win.NodeFilter.SHOW_TEXT);
        for (let t = w.nextNode(); t && n < cap; t = w.nextNode()) {
          const el = t.parentElement;
          if (!el || !t.data.trim() || el.hasAttribute("data-folio-contrast")) continue;
          n++;
          const cs = win.getComputedStyle(el);
          const fg = lum(cs.color); if (fg === null) continue;
          const bg = bgOf(el, cs);
          if ((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) >= 3) continue;
          el.setAttribute("data-folio-contrast", "");
          const prev = [el.style.getPropertyValue("color"), el.style.getPropertyPriority("color")];
          el.style.setProperty("color", bg < 0.4 ? LIGHT : DARK, "important");
          if (g.fixed.length < 5000) g.fixed.push([el, prev]);
        }
      }
    };
    const first = () => {
      if (this.#guard !== g || !win.document?.body) return;
      try { check([win.document.body], 3000); } catch (e) {}
      g.mo = new win.MutationObserver(list => {
        for (const m of list) for (const a of m.addedNodes) {
          if (a.nodeType === 1 && g.added.size < 300) g.added.add(a);
        }
        if (g.timer || !g.added.size) return;
        g.timer = win.setTimeout(() => {
          g.timer = 0;
          const roots = [...g.added].filter(e => e.isConnected); g.added.clear();
          try { check(roots, 800); } catch (e) {}
        }, 1000);
      });
      g.mo.observe(win.document.body, { childList: true, subtree: true });
      // What is on screen after scrolling stops: big pages (Gmail) have more text than the first pass reaches.
      const onScreen = () => {
        if (this.#guard !== g) return;
        const roots = new Set(), W = win.innerWidth, H = win.innerHeight;
        for (let y = 0.1; y < 1; y += 0.2) for (let x = 0.1; x < 1; x += 0.2) {
          const e = win.document.elementFromPoint(W * x, H * y);
          const r = e?.closest?.("div,section,article,main,td,li") || e;
          if (r) roots.add(r.parentElement || r);
        }
        try { check([...roots], 600); } catch (e) {}
      };
      g.scroll = () => { win.clearTimeout(g.st); g.st = win.setTimeout(onScreen, 350); };
      win.addEventListener("scroll", g.scroll, { capture: true, passive: true });
      win.setTimeout(onScreen, 1500);
    };
    if (win.document.readyState === "complete") win.setTimeout(first, 600);
    else win.addEventListener("load", () => win.setTimeout(first, 600), { once: true });
  }
  #stopGuard() {
    const g = this.#guard; if (!g) return;
    this.#guard = null;
    try { g.mo?.disconnect(); } catch (e) {}
    try { if (g.scroll) this.contentWindow?.removeEventListener("scroll", g.scroll, { capture: true }); } catch (e) {}
    try { if (g.timer) this.contentWindow?.clearTimeout(g.timer); } catch (e) {}
    for (const [el, [v, pr]] of g.fixed) {
      try {
        if (v) el.style.setProperty("color", v, pr); else el.style.removeProperty("color");
        el.removeAttribute("data-folio-contrast");
      } catch (e) {}
    }
  }

  #clear(destroying) {
    this.#stopGuard();
    if (this.#sheet) {
      try { this.contentWindow?.windowUtils.removeSheetUsingURIString(this.#sheet.uri, AUTHOR); } catch (e) {}
      this.#sheet = null;
    }
    if (this.#dr) {
      try { if (!destroying) this.#dr.__disable?.(); Cu.nukeSandbox(this.#dr); } catch (e) {}
      this.#dr = null;
    }
    if (this.#wa && destroying) { try { Cu.nukeSandbox(this.#wa.sb); } catch (e) {} this.#wa = null; }
  }

  // A sandbox that sees the page like a web extension content script does (Xrays, the page's principal only).
  #sandbox() {
    const win = this.contentWindow;
    // An array of principals = an expanded principal: it can do what the page can do and nothing more.
    return Cu.Sandbox([win.document.nodePrincipal], {
      sandboxPrototype: win, sameZoneAs: win, wantXrays: true, wantExportHelpers: true, isWebExtensionContentScript: true,
      wantGlobalProperties: ["XMLHttpRequest"],
    });
  }

  // ---- Dark Reader, only for pages with no ready-made style ----
  #runDr(roles) {
    try {
      const sb = this.#sandbox();
      Cu.exportFunction((url, cb) => {
        this.sendQuery("Pages:Fetch", { url }).then(r => cb(Cu.cloneInto(r, sb)), e => cb(Cu.cloneInto({ ok: false, error: String(e) }, sb)));
      }, sb, { defineAs: "__fetchBytes" });
      sb.__roles = Cu.cloneInto(roles, sb);
      Services.scriptloader.loadSubScript(RES + "lib/darkreader.js", sb);
      Services.scriptloader.loadSubScript(RES + "dr-glue.js", sb);
      this.#dr = sb;
    } catch (e) { console.warn("Folio Pages Dark Reader:", e); }
  }

  // ---- WhatsApp ----
  #runWa(theme) {
    try {
      this.#sheetFrom(SKIN + "theme.css");
      const sb = this.#sandbox();
      const state = { listener: null, theme };
      Cu.exportFunction(() => Cu.cloneInto(state.theme, sb), sb, { defineAs: "__theme" });
      Cu.exportFunction(fn => { state.listener = fn; }, sb, { defineAs: "__onTheme" });
      Cu.evalInSandbox(
        "var chrome = { storage: { local: { get: (k, cb) => cb({ theme: __theme() }) }, onChanged: { addListener: fn => __onTheme(fn) } }, runtime: { sendMessage() {}, onMessage: { addListener() {} } } };",
        sb);
      Services.scriptloader.loadSubScript(SKIN + "content.js", sb);
      this.#wa = { sb, state };
    } catch (e) { console.warn("Folio Pages WhatsApp:", e); }
  }
  #pushWa(theme) {
    const { sb, state } = this.#wa;
    state.theme = theme;
    try { state.listener?.(Cu.cloneInto({ theme: { newValue: theme } }, sb)); } catch (e) {}
  }
}
