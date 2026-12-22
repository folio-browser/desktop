/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/* Little Folio's window (see FolioLittle.sys.mjs). A normal browser window with [folio-little] set (browser-init.js): the sidebar
 * and toolbars are hidden (browser-shared.css) and this bar takes their place: the cards, Later, Keep in <space>. */
var FolioLittleWindow = {
  ready: false,
  get on() { return document.documentElement.hasAttribute("folio-little"); },
  get M() { return ChromeUtils.importESModule("resource:///modules/FolioLittle.sys.mjs").FolioLittle; },
  main() { return BrowserWindowTracker.getTopWindow({ private: PrivateBrowsingUtils.isWindowPrivate(window) }); },

  init() {
    const set = document.getElementById("mainCommandSet") || document.querySelector("commandset");
    for (const [id, run] of [["Folio:LittleKeep", () => this.keep()], ["Folio:LittleLater", () => this.later()]]) {
      if (document.getElementById(id)) continue;
      const c = document.createXULElement("command"); c.id = id;
      if (!this.on) c.setAttribute("disabled", "true");
      c.addEventListener("command", run); set.append(c);
    }
    if (!this.on) return;
    this.build();
    gBrowser.tabContainer.addEventListener("TabOpen", () => this.draw());
    gBrowser.tabContainer.addEventListener("TabClose", () => setTimeout(() => this.draw(), 0));
    gBrowser.tabContainer.addEventListener("TabSelect", () => this.draw());
    gBrowser.tabContainer.addEventListener("TabAttrModified", () => this.draw());
    // Ctrl+W closes a card, Esc too unless you have typed in it
    // A new tab or the address bar means the big window: there is no address bar here
    window.addEventListener("command", e => {
      if (!["cmd_newNavigatorTab", "cmd_newNavigatorTabNoEvent", "Browser:OpenLocation"].includes(e.target.id)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const main = this.main(); if (main) { main.focus(); main.document.getElementById(e.target.id)?.doCommand(); }
    }, true);
    window.addEventListener("command", e => { if (e.target.id === "cmd_close" || e.target.id === "cmd_closeWindow") { e.preventDefault(); e.stopImmediatePropagation(); if (e.target.id === "cmd_close") this.close(); else window.close(); } }, true);
    window.addEventListener("keydown", e => {
      const t = gBrowser.selectedTab;
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) t._littleTyped = true;
      if (e.key === "Escape" && !t._littleTyped && !document.fullscreenElement && !window.fullScreen && !document.querySelector("panel[panelopen=true], menupopup[state=open]")) { e.preventDefault(); e.stopPropagation(); this.close(); }
    }, true);
    new MutationObserver(() => FolioSidebar.applyAccent()).observe(document.documentElement, { attributes: true, attributeFilter: ["folio-light"] });
    this.ready = true;
    const more = this.M.pending; this.M.pending = [];
    for (const c of more) this.add(c);
    this.draw();
    window.focus();
  },

  el(tag, cls, text) { const n = document.createElementNS("http://www.w3.org/1999/xhtml", tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; },
  build() {
    const bar = this.bar = this.el("div"); bar.id = "folio-little-bar";
    this.cards = this.el("div", "fl-cards"); this.cards.setAttribute("role", "tablist");
    const btn = (cls, text, run) => { const b = this.el("button", cls, text); b.addEventListener("click", run); return b; };
    this.laterBtn = btn("fl-later", "Later", () => this.later());
    this.keepBtn = btn("fl-keep", "Keep", () => this.keep());
    this.pickBtn = btn("fl-pick", "", () => this.menu()); this.pickBtn.setAttribute("aria-label", "Keep in another space"); this.pickBtn.title = "Keep in another space";
    const keep = this.el("div", "fl-keepbox"); keep.append(this.keepBtn, this.pickBtn);
    const x = btn("fl-x", "", () => window.close()); x.setAttribute("aria-label", "Close"); x.title = "Close";
    const acts = this.el("div", "fl-acts"); acts.append(this.laterBtn, keep, x);
    bar.append(this.cards, acts);
    document.getElementById("browser").before(bar);
  },
  url(t = gBrowser.selectedTab) { const u = t.linkedBrowser?.currentURI?.spec || ""; return /^https?:/.test(u) ? u : t._littleUrl || ""; },

  add({ url, principal, userContextId }) {
    const same = gBrowser.tabs.find(t => this.url(t) === url);
    if (same) gBrowser.selectedTab = same;
    else {
      const t = gBrowser.addTab(url, { triggeringPrincipal: principal, userContextId });
      t._littleUrl = url; gBrowser.selectedTab = t;
    }
    window.focus();
  },
  draw() {
    if (!this.bar || window.closed) return;
    const tabs = gBrowser.tabs.filter(t => !t.closing);
    this.cards.replaceChildren(...tabs.map(t => {
      const b = this.el("button", "fl-card"); b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(t.selected));
      const img = this.el("img"); img.alt = ""; img.src = t.getAttribute("image") || "chrome://global/skin/icons/defaultFavicon.svg"; img.onerror = () => { img.onerror = null; img.src = "chrome://global/skin/icons/defaultFavicon.svg"; };
      const say = this.el("span", "fl-say"); say.append(this.el("b", "", t.label), this.el("i", "", this.M.hostOf(this.url(t))));
      b.append(img, say); b.title = t.label; b.setAttribute("aria-label", t.label);
      b.addEventListener("click", () => { gBrowser.selectedTab = t; });
      b.addEventListener("auxclick", e => { if (e.button === 1) this.close(t); });
      return b;
    }));
    const main = this.main(), sp = main && this.M.spaceFor(this.url(), main);
    this.keepBtn.textContent = sp ? "Keep in " + sp.name : "Keep";
    this.pickBtn.hidden = !main || main.FolioSidebar.spaces().length < 2;
  },

  menu() {
    document.getElementById("folio-little-spaces")?.remove();
    const m = document.createXULElement("menupopup"); m.id = "folio-little-spaces";
    for (const s of this.main()?.FolioSidebar.spaces() || []) {
      const i = document.createXULElement("menuitem"); i.setAttribute("label", s.name);
      i.addEventListener("command", () => this.keep(s.id)); m.append(i);
    }
    m.addEventListener("popuphidden", () => m.remove());
    document.getElementById("mainPopupSet").append(m);
    m.openPopup(this.pickBtn, "after_end", 0, 6);
  },
  async keep(spaceId) {
    const tab = gBrowser.selectedTab, url = this.url(tab);
    if (!url || tab._littleBusy) return;
    tab._littleBusy = true;
    let main = this.main();
    if (!main) { main = BrowserWindowTracker.openWindow({}); await main.delayedStartupPromise; }
    const FS = main.FolioSidebar, space = FS.spaces().find(s => s.id === spaceId) || this.M.spaceFor(url, main);
    const box = space.separate ? main.FolioContainers?.idFor(space) || 0 : 0;
    this.M.learn(this.M.hostOf(url), space.id);
    const last = gBrowser.tabs.length === 1;
    let kept;
    if ((tab.userContextId | 0) === box) kept = main.gBrowser.adoptTab(tab, { tabIndex: main.gBrowser.tabs.length }); // the same page, no reload
    if (!kept) { // a space with its own sign-ins: the page has to load again as that account
      kept = main.gBrowser.addTrustedTab(url, { userContextId: box });
      this.drop(tab, last);
    }
    kept.folioRouteFresh = false; // the person just chose the space
    FS.setTabSpace(kept, space.id);
    if (FS.currentSpaceId() !== space.id) { kept.folioLast = Date.now(); FS.switchSpace(space.id); }
    main.gBrowser.selectedTab = kept;
    FS.renderTabs?.();
    main.focus();
  },
  async later() {
    const tab = gBrowser.selectedTab, url = this.url(tab), main = this.main();
    if (!url || tab._littleBusy) return;
    tab._littleBusy = true;
    const A = window.FolioArchive, list = await A.load();
    await A.save([{ url, title: tab.label || url, space: main ? this.M.spaceFor(url, main).id : "", at: Date.now() }, ...list]);
    this.drop(tab, gBrowser.tabs.length === 1);
  },
  close(tab = gBrowser.selectedTab) { this.drop(tab, gBrowser.tabs.length === 1); },
  drop(tab, last) { if (last) window.close(); else gBrowser.removeTab(tab, { animate: false }); },
};
window.FolioLittleWindow = FolioLittleWindow;
{
  const go = () => { try { FolioLittleWindow.init(); } catch (e) { console.error("Little Folio:", e); } };
  if (window.gBrowserInit?.delayedStartupFinished) go();
  else {
    const o = s => { if (s === window) { Services.obs.removeObserver(o, "browser-delayed-startup-finished"); go(); } };
    Services.obs.addObserver(o, "browser-delayed-startup-finished");
    window.addEventListener("unload", () => { try { Services.obs.removeObserver(o, "browser-delayed-startup-finished"); } catch (e) {} }, { once: true });
  }
}
