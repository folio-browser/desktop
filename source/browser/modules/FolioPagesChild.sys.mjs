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
  #dr = null;         // sandbox
  #wa = null;         // { sb, listener }
  #amo = null;        // MutationObserver relabelling "Add to Firefox" on addons.mozilla.org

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
    if (res?.mode === "wa" && this.#wa) { this.#pushWa(res.theme); return; }
    this.#clear(false);
    if (!res || res.mode === "off") return;
    if (res.mode === "wa") return this.#runWa(res.theme);
    // A light page (Folio on a light look, or a light desktop) keeps its own look: these are dark styles.
    if (win.matchMedia("(prefers-color-scheme: light)").matches) return;
    if (res.mode === "css") this.#sheetFrom("data:text/css;charset=utf-8," + encodeURIComponent(res.css.replace(/@import[^;]+;/g, "")));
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

  #sheetFrom(uri) {
    try { this.contentWindow.windowUtils.loadSheetUsingURIString(uri, AUTHOR); this.#sheet = { uri }; } catch (e) { console.warn("Folio Pages sheet:", e); }
  }
  #clear(destroying) {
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
