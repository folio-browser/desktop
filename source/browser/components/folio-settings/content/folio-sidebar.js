/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Folio sidebar: our own sidebar, the only one. Markup: #folio-sidebar in browser-box.inc.xhtml.
// It draws its own tab list from gBrowser; Firefox's vertical-tabs sidebar is hidden (browser-shared.css).
// Ctrl+S (command Folio:ToggleSidebar) shows or hides it; the choice is kept in folio.sidebar.hidden.
var FolioSidebar = {
  PREF: "folio.sidebar.hidden",

  WIDTH_PREF: "folio.sidebar.width",
  MIN_WIDTH: 180,
  MAX_WIDTH: 480,

  // Icons only (Brave's collapsed vertical tabs; a Reddit request): a narrow sidebar of favicons. Drag the edge
  // narrow to switch it on (or Settings > Look and Feel > Sidebar), drag it wide again to switch it off.
  ICONS_PREF: "folio.sidebar.icons",
  ICON_WIDTH: 56,
  ICON_SNAP: 130,

  apply() {
    const hidden = Services.prefs.getBoolPref(this.PREF, false);
    // The space form needs a full sidebar in this window only. Keep the user's layout prefs intact.
    const spaceForm = this.current === "create";
    const icons = !spaceForm && Services.prefs.getBoolPref(this.ICONS_PREF, false);
    const side = document.getElementById("folio-sidebar");
    if (side) side.style.width = (icons ? this.ICON_WIDTH : Services.prefs.getIntPref(this.WIDTH_PREF, 260)) + "px";
    document.documentElement.toggleAttribute("folio-sidebar-icons", icons);
    document.documentElement.toggleAttribute("folio-tabs-quiet", Services.prefs.getStringPref("folio.tabs.style", "quiet") !== "boxes");
    if (this._hidden === undefined) {
      // First call (window opening): no animation.
      this._hidden = hidden;
    } else if (!this._anim && hidden !== this._hidden) {
      this.setHidden(hidden); // changed from elsewhere (settings page, layout choice): slide too
    }
    if (!this._anim) document.documentElement.toggleAttribute("folio-sidebar-hidden", hidden && !spaceForm);
  },

  // Slide the sidebar open or closed (about 190 ms, fast start and soft landing). The state lives in memory, so a key
  // press is never lost: pressing again while it moves reverses it from wherever it is. The pref is written when the
  // move is settled (on opening: at once, so the toolbar over the sidebar slides in with it).
  setHidden(hide) {
    const side = document.getElementById("folio-sidebar");
    const root = document.documentElement;
    this._hidden = hide;
    if (!side) {
      this._commit(hide);
      return;
    }
    const snap = () => {
      const cs = getComputedStyle(side);
      return {
        w: parseFloat(cs.width) || 0, ps: parseFloat(cs.paddingInlineStart) || 0, pe: parseFloat(cs.paddingInlineEnd) || 0,
        b: parseFloat(cs.borderInlineEndWidth) || 0, o: parseFloat(cs.opacity),
      };
    };
    let from = null;
    if (this._anim) {
      from = snap(); // where it is right now
      this._anim.onfinish = null;
      this._anim.cancel();
      this._anim = null;
    }
    root.removeAttribute("folio-sidebar-hidden"); // shown (full size) from here on; the animation shrinks it
    const full = snap();
    full.o = 1;
    root.style.setProperty("--folio-sidebar-inner", Math.round(side.getBoundingClientRect().width) + "px");
    // The content keeps its exact resting width while the bar slides (padding measured, not assumed: icons-only has its
    // own padding, and the old fixed 17 px squeezed its 42 px icon column, which drifted as it shrank. 2026-11-28).
    root.style.setProperty("--folio-sidebar-pad", Math.round(full.ps + full.pe + full.b) + "px");
    root.setAttribute("folio-sidebar-animating", "");
    const zero = { w: 0, ps: 0, pe: 0, b: 0, o: 0 };
    if (!from) from = hide ? full : zero;
    const to = hide ? zero : full;
    if (!hide) this._commit(false);
    const kf = (s) => ({
      width: s.w + "px", paddingInlineStart: s.ps + "px", paddingInlineEnd: s.pe + "px",
      borderInlineEndWidth: s.b + "px", opacity: s.o,
    });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const anim = side.animate([kf(from), kf(to)], {
      duration: reduced ? 1 : 190, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards",
    });
    this._anim = anim;
    anim.onfinish = () => {
      if (this._anim !== anim) return;
      this._anim = null;
      root.toggleAttribute("folio-sidebar-hidden", hide && this.current !== "create");
      anim.cancel();
      root.removeAttribute("folio-sidebar-animating");
      if (hide) this._commit(true);
      window.dispatchEvent(new Event("resize")); // the address bar measures itself again
    };
  },

  _commit(hidden) {
    if (Services.prefs.getBoolPref(this.PREF, false) !== hidden) Services.prefs.setBoolPref(this.PREF, hidden);
  },

  // Drag the right edge to resize; the width is saved when the drag ends.
  setupResizer() {
    const handle = document.getElementById("folio-sidebar-resizer");
    const side = document.getElementById("folio-sidebar");
    if (!handle || !side) return;
    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || this.current === "create") return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      const startX = e.clientX;
      const startW = side.getBoundingClientRect().width;
      let iconZone = Services.prefs.getBoolPref(this.ICONS_PREF, false);
      const move = (ev) => {
        // Sidebar on the right (folio.sidebar.right): dragging left makes it wider.
        const dir = Services.prefs.getBoolPref("folio.sidebar.right", false) ? -1 : 1;
        const raw = Math.round(startW + dir * (ev.clientX - startX));
        // Narrower than the snap point = icons only (shown at once, so you see what you'll get).
        iconZone = raw < this.ICON_SNAP;
        document.documentElement.toggleAttribute("folio-sidebar-icons", iconZone);
        const w = iconZone ? this.ICON_WIDTH : Math.min(this.MAX_WIDTH, Math.max(this.MIN_WIDTH, raw));
        side.style.width = w + "px";
      };
      const up = () => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        if (!iconZone) Services.prefs.setIntPref(this.WIDTH_PREF, Math.round(side.getBoundingClientRect().width));
        Services.prefs.setBoolPref(this.ICONS_PREF, iconZone);
        window.dispatchEvent(new Event("resize"));
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
    });
  },

  toggle() {
    this.setHidden(!this._hidden);
  },

  // Essentials: launchers. Each entry is { url, color }, saved in folio.essentials.urls (JSON).
  // The color is taken from the site's icon when it's added, so tiles keep it with no tab open.
  // Clicking one always opens a new tab of its URL. Middle-click a tile to remove it; middle-click a tab (or "Pin to Essentials" in its menu) adds one.
  essEntries() {
    let raw = [];
    try { raw = JSON.parse(Services.prefs.getStringPref("folio.essentials.urls", "[]")); } catch (e) {}
    return raw.map(e => typeof e === "string" ? { url: e, color: null } : e).filter(e => e && e.url);
  },
  setEssEntries(entries) {
    Services.prefs.setStringPref("folio.essentials.urls", JSON.stringify(entries));
  },
  hostOf(url) {
    try { return new URL(url).host; } catch (e) { return ""; }
  },
  tabHost(tab) {
    return this.hostOf(tab.linkedBrowser?.currentURI?.spec || "");
  },
  isEssentialHost(host) {
    return this.essEntries().some(e => this.hostOf(e.url) === host);
  },
  // A short note in the sidebar, for things the user can't do (like adding a 13th essential).
  flashNote(text) {
    const list = document.getElementById("folio-sidebar-tabs");
    if (!list) return;
    list.querySelector(".folio-note")?.remove();
    const note = this.el("div", { class: "folio-note" }, text);
    list.prepend(note);
    setTimeout(() => note.remove(), 1600);
  },

  // The last tab (2026-11-27, Sammy: "forget that hidden tab thing"): a space always keeps one tab. If your only tab is a
  // new tab it can't be closed (its x is greyed out, a press gives a small shake); if it's a page, closing it leaves a fresh
  // new tab in its place. With other tabs open, it's an ordinary close. Every close path comes through here.
  isNewTabPage(tab) {
    const u = tab?.linkedBrowser?.currentURI?.spec || "about:blank";
    return /^about:(home|newtab|blank|folio-newtab)$/.test(u.split(/[?#]/)[0]);
  },
  isLockedLastTab(tab) {
    return !!tab && this.liveTabs(this.tabSpace(tab)).length <= 1 && this.isNewTabPage(tab);
  },
  closeTabSafely(tab) {
    if (!tab || tab.closing) return;
    if (this.liveTabs(this.tabSpace(tab)).length <= 1) {
      if (this.isNewTabPage(tab)) {
        const row = [...document.querySelectorAll(".folio-side-tab")].find(r => this._rowTabs?.get(r) === tab);
        row?.animate?.([{ transform: "translateX(0)" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "translateX(0)" }], { duration: 220, easing: "ease-in-out" });
        return;
      }
      const fresh = gBrowser.addTrustedTab(Services.prefs.getStringPref("browser.newtab.url", "about:folio-newtab"), { index: tab._tPos + 1 });
      this.setTabSpace(fresh, this.tabSpace(tab));
      gBrowser.selectedTab = fresh;
    }
    if (this._origRemoveTab) this._origRemoveTab.call(gBrowser, tab); else gBrowser.removeTab(tab);
  },
  // The x of a locked last tab is greyed out (and says why).
  markLastTab() {
    if (!this._rowTabs) return;
    for (const row of document.querySelectorAll(".folio-side-tab")) {
      const tab = this._rowTabs.get(row), x = row.querySelector(".folio-side-tab-close");
      if (!tab || !x) continue;
      const locked = this.isLockedLastTab(tab);
      x.toggleAttribute("folio-locked", locked);
      x.setAttribute("tooltiptext", locked ? "Your only tab stays open" : "Close tab");
    }
  },
  openMainMenu(x, y) {
    const ffMenu = document.getElementById("PanelUI-menu-button");
    {
      const I = (n) => ({ icon: "global/skin/icons/" + n });
      const B = (n) => ({ icon: "browser/skin/" + n });
      // Updates first (2026-12-14, Sammy: "let the menu show actual useful stuff like an updater section"). Firefox's
      // badge-status on its menu button says where an update is: downloading / ready to restart.
      const status = ffMenu?.getAttribute("badge-status") || "";
      const U = { icon: "global/skin/icons/update-icon.svg" };
      const upd = status.startsWith("update-restart")
        ? [["Restart to update Folio", () => Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit | Ci.nsIAppStartup.eRestart), { ...U, accent: true }]]
        : status === "update-manual" || status === "update-available" || status === "update-unsupported"
          ? [["Update available", () => openAboutDialog(), { ...U, accent: true }]]
        : status.startsWith("update-downloading") ? [["Update downloading…", () => openAboutDialog(), U]]
        : [["Check for updates", () => openAboutDialog(), U]];
      this.showMenu(x, y, [
        ...upd,
        ["What's new in Folio", () => this.showWhatsNew("menu"), I("info.svg")],
        "-",
        ["New window", () => OpenBrowserWindow(), B("window.svg")],
        ["New private window", () => OpenBrowserWindow({ private: true }), B("privateBrowsing.svg")],
        "-",
        ["Downloads", () => this.toggleView("downloads"), B("downloads/downloads.svg")],
        ["History", () => this.toggleView("history"), B("history.svg")],
        ["Archived tabs", () => this.toggleView("archive"), I("folder.svg")],
        ["Bookmarks", () => PlacesCommandHook.showPlacesOrganizer("AllBookmarks"), B("bookmark-hollow.svg")], // about:bookmarks doesn't exist (hunter B)
        ["Passwords", () => openTrustedLinkIn("about:logins", "tab"), B("login.svg")],
        ["Add-ons and themes", () => BrowserAddonUI.openAddonsMgr(), { icon: "mozapps/skin/extensions/kit-addons.svg" }],
        "-",
        ["Print", () => PrintUtils.startPrintWindow(gBrowser.selectedBrowser.browsingContext), I("print.svg")],
        ["Find in page", () => gLazyFindCommand("onFindCommand"), I("search-glass.svg")],
        ["More tools…", () => { ffMenu?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, altKey: true })); PanelUI.show(); }, I("more.svg")],
        "-",
        ["Settings", () => openTrustedLinkIn("about:folio", "tab"), I("settings.svg")],
      ]);
    }
  },
  // "Folio has been updated" (2026-12-14, Sammy: Zen shows what changed after every update). Shown once per new build,
  // never on a first run. Newest release first; keep each list short and in users' words.
  WHATS_NEW: [
    { build: "beta5.4", title: "0.5.4b" },  // the "Folio has been updated" card subtitle: RAISE THIS every release
    { build: "beta5.3", title: "0.5.3b" },
    { build: "beta5.1", title: "0.5.1b" },
    { build: "beta5", title: "0.5b" },
    { build: "beta4.2", title: "0.4.2b" },
    { build: "beta4.1", title: "0.4.1b" },
    { build: "beta4", title: "0.4b" },
    { build: "beta3", title: "0.3b" },
    { build: "20261215", title: "A night of fixes", items: [
      "Your tab folders no longer disappear when you open a second window or a private window.",
      "The ≡ menu has an Updates section: check for updates, restart to update, and this \"What's new\" page.",
      "Folio's own Settings are in the ≡ menu; Firefox's settings entry is gone from it.",
      "The update dot uses your theme's color instead of Firefox blue.",
      "The address bar's suggestions line up under the bar again in the top bar and Island layouts.",
      "Island shows one set of window buttons instead of two.",
      "Lots of spaces no longer run under the menu button: the row scrolls and + always works.",
      "Renaming a space fits any sidebar width, side or the icon rail.",
      "Deleting a space no longer leaves hidden tabs behind.",
      "The sidebar scrolls to the tab you select, even with many tabs open.",
      "Three settings links opened the wrong Firefox page; fixed.",
      "≡ > Bookmarks opens your bookmarks library (it showed an error page).",
      "The top bar's ≡ opens Folio's menu from the keyboard too.",
      "Shortcut editor: Escape cancels a \"key already used\" prompt, and your shortcuts keep working meanwhile.",
      "Searching Settings for vertical, horizontal, compact or island finds the layout picker.",
      "New: move a tab to another space, from its right-click menu or by dragging it onto a space.",
      "Folio no longer quits at startup when \"Let Claude control Folio\" is on and another app already uses its port.",
      "The sidebar width slider in Settings covers the same range as dragging the edge.",
      "Removed the \"Open Firefox View\" address bar action (Firefox View is off in Folio).",
    ] },
  ],
  // Linux (2026-12-18, two Discord users had to start Folio from its folder): the downloaded tarball has no installer, so on
  // startup Folio puts itself in the app menu: ~/.local/share/applications/folio.desktop, pointing at wherever this copy lives.
  // Only a file Folio wrote (X-Folio-Managed) is ever rewritten, e.g. after the folder moved; a user's own entry is left alone.
  // Never from tests (Marionette/headless), so a test copy can't take over the real entry. Pref folio.linux.appEntry=false = off.
  async ensureLinuxAppEntry() {
    try {
      if (AppConstants.platform !== "linux" || !Services.prefs.getBoolPref("folio.linux.appEntry", true)) return;
      if (Cu.isInAutomation || Services.prefs.getBoolPref("marionette.enabled", false) || Services.env.get("MOZ_HEADLESS") || Services.env.get("MOZ_MARIONETTE")) return;
      const exe = Services.dirsvc.get("XREExeF", Ci.nsIFile), dir = exe.parent.path;
      const bin = (await IOUtils.exists(PathUtils.join(dir, "folio"))) ? PathUtils.join(dir, "folio") : exe.path;
      const icon = PathUtils.join(dir, "browser", "chrome", "icons", "default", "default128.png");
      const data = Services.env.get("XDG_DATA_HOME") || PathUtils.join(Services.dirsvc.get("Home", Ci.nsIFile).path, ".local", "share");
      const apps = PathUtils.join(data, "applications"), file = PathUtils.join(apps, "folio.desktop");
      const q = x => '"' + x.replace(/(["`$\\])/g, "\\$1") + '"';
      const text = ["[Desktop Entry]", "Type=Application", "Name=Folio", "GenericName=Web Browser", "Comment=Browse the web",
        `Exec=${q(bin)} %u`, `Icon=${icon}`, "Terminal=false", "Categories=Network;WebBrowser;",
        "MimeType=text/html;application/xhtml+xml;x-scheme-handler/http;x-scheme-handler/https;",
        "StartupWMClass=folio", "StartupNotify=true", "Actions=new-window;new-private-window;", "X-Folio-Managed=true", "",
        "[Desktop Action new-window]", "Name=New Window", `Exec=${q(bin)} --new-window`, "",
        "[Desktop Action new-private-window]", "Name=New Private Window", `Exec=${q(bin)} --private-window`, ""].join("\n");
      if (await IOUtils.exists(file)) {
        const old = await IOUtils.readUTF8(file);
        if (!old.includes("X-Folio-Managed=true") || old === text) return;   // the user's own entry, or already right
      }
      await IOUtils.makeDirectory(apps, { ignoreExisting: true });
      await IOUtils.writeUTF8(file, text, { tmpPath: file + ".tmp" });
    } catch (e) { console.warn("Folio: app menu entry not written", e); }
  },
  showWhatsNew(force) {
    const prefs = Services.prefs, cur = Services.appinfo.appBuildID, seen = prefs.getStringPref("folio.whatsnew.seen", "");
    if (!force) {
      prefs.setStringPref("folio.whatsnew.seen", cur);
      if (!seen || seen === cur) return;              // first run, or nothing new
    }
    const notes = this.WHATS_NEW[0];
    if (!notes || document.getElementById("folio-whatsnew")) return;
    // Never on top of another prompt (the "make Folio your default browser?" dialog dims the whole window): wait it out.
    const busy = () => window.gDialogBox?.isOpen || [...document.querySelectorAll(".dialogOverlay")].some(o => o.getAttribute("topmost") === "true" || (!o.hidden && o.getBoundingClientRect().width > 0 && o.querySelector("dialog,browser")));
    if (busy() && (this._wnTries = (this._wnTries || 0) + 1) < 90) { setTimeout(() => this.showWhatsNew(true), 2000); return; }
    // 2026-12-15 (Sammy: "like Zen"): a short "updated" moment with a drawn green check, then the full changelog on the
    // site opens in a new tab (every change, big and small, plus the community link). Opened from the menu: straight to it.
    const url = "https://folio-browser.github.io/changelog#" + cur;
    if (force === "menu") { openTrustedLinkIn(url, "tab"); return; }
    const card = this.el("div", { id: "folio-whatsnew", class: "folio-updated", role: "status" },
      this.el("div", { class: "folio-updated-card" },
        this.el("div", { class: "folio-updated-check" }),
        this.el("div", { class: "folio-updated-title" }, "Folio has been updated"),
        // "Made by one person" line removed (2026-12-16, Sammy: a popup with no links that closes itself, so it said nothing).
        this.el("div", { class: "folio-updated-sub" }, notes.title)));
    // The check is an inline SVG so its stroke can draw itself.
    card.querySelector(".folio-updated-check").innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52" width="56" height="56"><circle cx="26" cy="26" r="23" fill="none"/><path fill="none" d="M15 27 l7.5 7.5 L37.5 19"/></svg>';
    let done = false;
    const finish = (open) => {
      if (done) return; done = true;
      card.classList.add("closing"); setTimeout(() => card.remove(), 320);
      if (open) openTrustedLinkIn(url, "tab");
    };
    card.addEventListener("pointerdown", () => finish(true));
    document.documentElement.append(card);
    setTimeout(() => finish(true), 2600);
  },
  // The ≡ buttons Folio draws itself (sidebar / peek) copy Firefox's update badge, so the dot shows wherever the menu is.
  mirrorUpdateBadge() {
    const src = document.getElementById("PanelUI-menu-button");
    if (!src) return;
    const sync = () => { const st = src.getAttribute("badge-status"); for (const id of ["folio-side-menu"]) document.getElementById(id)?.toggleAttribute("folio-update", !!st && st.startsWith("update-")); };
    new MutationObserver(sync).observe(src, { attributes: true, attributeFilter: ["badge-status"] });
    sync();
  },

  // Split view (Firefox's own, 2 tabs side by side): split `tab` with the current tab, or undo the split it's in.
  // Up to 4 tabs: Alt+click adds a tab to the split you're in; Alt+click a tab that's in it takes it out.
  toggleSplit(tab) {
    if (!window.FolioSplit) return;
    if (tab.splitview) FolioSplit.takeOut(tab);
    else FolioSplit.splitWith(tab, "right");
  },

  // Split layout (folio.split.layout): columns / rows / grid, shown as an attribute the CSS reads.
  watchSplitLayout() {
    const apply = () => {
      const [l, big] = Services.prefs.getStringPref("folio.split.layout", "columns").split("-"), p = document.getElementById("tabbrowser-tabpanels");
      p?.setAttribute("folio-split", l);
      if (big) p?.setAttribute("folio-split-big", big); else p?.removeAttribute("folio-split-big");   // where the big pane of three sits
    };
    Services.prefs.addObserver("folio.split.layout", apply);
    window.addEventListener("unload", () => Services.prefs.removeObserver("folio.split.layout", apply), { once: true });
    apply();
  },
  realTabs() {
    return gBrowser.tabs.filter(t => !t.folioPlaceholder);
  },
  // Keeps the placeholder in step: removed once a real tab exists, and the empty state shown while it's selected.
  syncEmpty() {
    if (typeof gBrowser == "undefined" || !gBrowser.tabContainer) return;
    // Removed a moment later: a tab that is still opening can't be removed yet.
    // Armed ONLY while a placeholder exists. Arming it on every call made it re-arm itself forever
    // (20 wakeups a second at idle: the main cause of Folio's idle CPU; fixed 2026-11-24).
    const hasPlaceholder = gBrowser.tabs.some(t => t.folioPlaceholder);
    if (hasPlaceholder && !this._phTimer && this.liveTabs(this.currentSpaceId()).length) {
      this._phTimer = setTimeout(() => {
        this._phTimer = null;
        if (!this.liveTabs(this.currentSpaceId()).length) return;
        let left = false;
        for (const t of gBrowser.tabs.filter(t => t.folioPlaceholder)) {
          if (t.parentNode && t.linkedBrowser?.webProgress) gBrowser.removeTab(t);
          else left = true;
        }
        if (!left) Services.prefs.setBoolPref("folio.emptyState", false);
        this.syncEmpty();
      }, 50);
    }
    document.documentElement.toggleAttribute("folio-empty", !!gBrowser.selectedTab?.folioPlaceholder);
  },
  buildEmptyState() {
    // In the tab box, over the page card: inside <tabpanels> it was never painted (tabpanels only draws its
    // selected panel). No instruction line (Folio's rule: no guide text in the UI).
    const panels = document.getElementById("tabbrowser-tabbox");
    if (!panels || document.getElementById("folio-empty")) return;
    const box = this.el("div", { id: "folio-empty", class: "folio-empty" },
      this.el("div", { class: "folio-empty-mark" }),
      this.el("div", { class: "folio-empty-title" }, "No tabs open"),
      this.el("button", { class: "folio-dl-btn", onclick: () => { gBrowser.selectedTab = gBrowser.addTrustedTab(Services.prefs.getStringPref("browser.newtab.url", "about:folio-newtab")); } }, "New tab"));
    panels.append(box);
  },
  MAX_ESSENTIALS: 12,
  // Adds the page (with its color), or removes the essential for that site if it's already there.
  toggleEssentialFor(url, color, icon) {
    const entries = this.essEntries();
    const host = this.hostOf(url);
    if (!host) return;
    const idx = entries.findIndex(e => this.hostOf(e.url) === host);
    if (idx >= 0) { entries.splice(idx, 1); this.setEssEntries(entries); return; }
    if (entries.length >= this.MAX_ESSENTIALS) { this.flashNote("Essentials are full (12)"); return; }
    this.setEssEntries([...entries, { url, color: color || null, icon: icon || null }]);
  },

  // Dominant color of a favicon. Fetched by chrome code (no CORS), drawn at 32px and bucketed.
  // Colorful buckets beat white/gray; if nothing is colorful (X's black icon) the main color wins.
  colorCache: new Map(),
  // Reads the dominant color of an image element that's already loaded. Throws if the image isn't readable.
  dominantColor(img) {
    const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    c.width = c.height = 32;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 32, 32);
    const data = ctx.getImageData(0, 0, 32, 32).data;
    const px = [];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue;
      px.push([data[i], data[i + 1], data[i + 2]]);
    }
    // Colorful pixels decide the brand color. Hue is averaged on a circle, so reds stay reds.
    const colorful = px.filter(([r, g, b]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx > 40 && (mx - mn) / mx > 0.3; });
    if (colorful.length >= 8) {
      const hue = ([r, g, b]) => {
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
        let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return (h * 60 + 360) % 360;
      };
      let sx = 0, sy = 0;
      for (const p of colorful) { const rad = hue(p) * Math.PI / 180; sx += Math.cos(rad); sy += Math.sin(rad); }
      const mean = (Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360;
      const group = colorful.filter(p => { const d = Math.abs(hue(p) - mean); return Math.min(d, 360 - d) < 30; });
      if (group.length) {
        const avg = [0, 1, 2].map(k => Math.round(group.reduce((s, p) => s + p[k], 0) / group.length));
        return avg;
      }
    }
    // Nothing colorful: the icon's own mark decides, black or white (Sammy, 2026-11-27: GitHub's black circle = black,
    // ChatGPT's white outlines = white). Averaging the two gave a flat grey.
    const dark = px.filter(([r, g, b]) => Math.max(r, g, b) < 128).length;
    return dark >= px.length - dark ? [0, 0, 0] : [255, 255, 255];
  },

  // Dominant color of a favicon URL. Fetched by chrome code (no CORS), drawn through an <img>.
  brandColor(iconUrl) {
    if (!iconUrl) return Promise.resolve(null);
    if (this.colorCache.has(iconUrl)) return this.colorCache.get(iconUrl);
    const p = (async () => {
      const blob = await (await fetch(iconUrl)).blob();
      const objUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.src = objUrl;
      await img.decode();
      const rgb = this.dominantColor(img);
      URL.revokeObjectURL(objUrl);
      return rgb;
    })().catch(() => null);
    this.colorCache.set(iconUrl, p);
    return p;
  },

  // A favicon as a data: URL, so the essential can show it later with no network request.
  iconDataUrl(iconUrl) {
    if (!iconUrl) return Promise.resolve(null);
    if (iconUrl.startsWith("data:")) return Promise.resolve(iconUrl);
    return (async () => {
      const blob = await (await fetch(iconUrl)).blob();
      return await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = reject;
        fr.readAsDataURL(blob);
      });
    })().catch(() => null);
  },

  // The site's icon from Firefox's own icon store, as a data: URL (2026-11-27, Sammy: "GitHub's Essential turns into a G
  // after a while"). Some icons (GitHub's SVG) can't be fetched from the tab's image address, so the Essential was saved
  // with no icon and borrowed the open tab's; once that tab slept or the browser restarted, only the letter was left.
  async placesIcon(pageUrl) {
    const tryUrl = async (u) => {
      try { const f = await PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(u), 64); return f?.dataURI?.spec || null; } catch (e) { return null; }
    };
    let icon = await tryUrl(pageUrl);
    if (!icon) { try { icon = await tryUrl(new URL(pageUrl).origin + "/"); } catch (e) {} }
    return icon && icon.startsWith("data:") ? icon : null;
  },
  // An Essential saved without its own icon gets one from the icon store, once, and keeps it.
  healEssIcon(url) {
    this._healing ??= new Set();
    if (this._healing.has(url)) return;
    this._healing.add(url);
    this.placesIcon(url).then((icon) => {
      if (!icon) return;
      const list = this.essEntries();
      if (!list.some(x => x.url === url && !x.icon)) return;
      this.setEssEntries(list.map(x => x.url === url ? { ...x, icon } : x));
    }).finally(() => this._healing.delete(url));
  },

  // Unread badges on Essentials (Arc-style, night shift 2026-11-24): an open tab of the same site whose title carries a
  // count, "(3) WhatsApp" / "Inbox (12) - Gmail", puts that number on the tile. Runs on every tab update (titles change
  // there); the tiles themselves are only rebuilt when the saved list changes.
  unreadCount(title) {
    const m = /\((\d{1,4})\+?\)/.exec(title || "");
    return m ? parseInt(m[1], 10) : 0;
  },
  updateEssBadges(list, entries) {
    const tiles = list.querySelectorAll(".folio-ess-grid > .folio-ess-tile");
    if (!tiles.length) return;
    entries.forEach((entry, i) => {
      const tile = tiles[i];
      if (!tile) return;
      const host = this.hostOf(entry.url);
      let n = 0;
      for (const t of gBrowser.tabs) if (!t.folioPlaceholder && this.tabHost(t) === host) n = Math.max(n, this.unreadCount(t.label));
      const text = n > 99 ? "99+" : n ? String(n) : "";
      let badge = tile.querySelector(".folio-ess-badge");
      if (!text) { badge?.remove(); return; }
      if (!badge) { badge = this.el("span", { class: "folio-ess-badge" }); tile.append(badge); }
      if (badge.textContent !== text) badge.textContent = text;
    });
  },

  essentialTile(entry, tab) {
    const url = entry.url;
    const host = this.hostOf(url);
    const tile = document.createElementNS(this.HTML_NS, "div");
    tile.className = "folio-ess-tile";
    tile.title = url;
    if (entry.color) tile.style.setProperty("--folio-ess-color", `rgb(${entry.color.join(",")})`);
    const letter = this.el("span", { class: "folio-ess-letter" }, host.replace(/^www\./, "").charAt(0).toUpperCase());
    const src = entry.icon || tab?.getAttribute("image") || "";
    if (!entry.icon) this.healEssIcon(url);
    if (src) {
      const img = this.el("img", { class: "folio-ess-icon", src, alt: "" });
      img.addEventListener("error", () => { img.replaceWith(letter); this.healEssIcon(url); });
      // Older essentials were saved without a color: read it from the icon once, and keep it.
      // Also re-read tiles saved grey by the old rule (a black-and-white icon averaged to grey, 2026-11-27).
      // Colorless tiles (black / white / grey) are re-read from the icon on every load: cheap (32 px) and keeps them right.
      const savedGrey = entry.color && Math.max(...entry.color) - Math.min(...entry.color) < 12;
      img.addEventListener("load", () => {
        if (entry.color && !savedGrey) return;
        try {
          const rgb = this.dominantColor(img);
          if (!rgb) return;
          this.setEssEntries(this.essEntries().map(x => x.url === url ? { ...x, color: rgb } : x));
        } catch (e) { /* not readable: the color stays unset */ }
      });
      tile.append(img);
    } else {
      tile.append(letter);
    }
    // Always a new tab of this URL (the user knows what an essential does).
    tile.addEventListener("click", (e) => {
      if (e.target.closest(".folio-ess-remove") || e.button !== 0) return;
      openTrustedLinkIn(url, "tab");
    });
    // Middle-click removes it.
    tile.addEventListener("auxclick", (e) => {
      if (e.button !== 1) return;
      e.preventDefault();
      this.toggleEssentialFor(url);
    });
    tile.append(this.el("button", {
      class: "folio-ess-remove", title: "Remove from Essentials",
      onclick: (e) => { e.stopPropagation(); this.setEssEntries(this.essEntries().filter(x => x.url !== url)); },
    }));
    return tile;
  },

  // Rows are kept and updated in place. Rebuilding them on every tab change replaced the rows under the
  // mouse between press and release, so clicks on × landed on the wrong row.
  makeRow(tab) {
    const row = document.createXULElement("hbox");
    row.className = "folio-side-tab folio-enter";
    row.addEventListener("animationend", () => row.classList.remove("folio-enter"), { once: true });
    this._rowTabs.set(row, tab);
    const icon = document.createXULElement("image");
    icon.className = "folio-side-tab-icon";
    const title = document.createXULElement("label");
    title.className = "folio-side-tab-title";
    title.setAttribute("crop", "end");
    title.setAttribute("flex", "1");
    row.setAttribute("role", "tab");
    const close = document.createXULElement("toolbarbutton");
    close.className = "folio-side-tab-close";
    close.setAttribute("tooltiptext", "Close tab");
    close.setAttribute("aria-label", "Close tab");
    close.setAttribute("tabindex", "-1"); // the row's Delete key closes it; the × stays out of the Tab order
    // A × closes only when this same × got the press and then the click. Keyboard activation (detail 0)
    // still closes.
    close.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      this._pressedClose = close;
    });
    close.addEventListener("click", (e) => {
      e.stopPropagation();
      const pressed = this._pressedClose === close;
      this._pressedClose = null;
      if (e.detail !== 0 && !pressed) return;
      this._closedAt = e.timeStamp;
      this.closeTabSafely(tab);
    });
    const closeIcon = this._makeIcon?.("x", { size: 13, strokeWidth: 2.4, trigger: close });
    if (closeIcon) { close.append(closeIcon); close.setAttribute("folio-pulso", ""); }
    // Loading: a spinner takes the favicon's place (Firefox's own tab throbber lives in the hidden tab strip).
    const spinner = document.createXULElement("box");
    spinner.className = "folio-side-tab-spinner";
    // Sound: a speaker shows while the tab plays audio (click = mute/unmute); a play icon when Folio held back
    // autoplay (click = let it play). Hidden otherwise.
    const audio = document.createXULElement("toolbarbutton");
    audio.className = "folio-side-tab-audio";
    audio.setAttribute("tabindex", "-1");
    audio.addEventListener("mousedown", (e) => e.stopPropagation());
    audio.addEventListener("click", (e) => {
      e.stopPropagation();
      this._closedAt = e.timeStamp; // the row's own click must not also select the tab
      if (tab.activeMediaBlocked) tab.resumeDelayedMedia?.(); else tab.toggleMuteAudio();
    });
    row.append(icon, spinner, title, audio, close);
    row.addEventListener("click", (e) => {
      if (this._justDragged) return; // a drag ends with a click: not a select
      if (e.timeStamp - (this._closedAt || -1000) < 500) return; // ignore clicks right after a close
      // Alt+click: split view with the current tab (Zen's shortcut), or unsplit if it's already in one.
      if (e.altKey && !e.ctrlKey && !e.shiftKey) { this.toggleSplit(tab); return; }
      gBrowser.selectedTab = tab;
    });
    // Middle-click pins the page to Essentials (Sammy's choice, 2026-11-26; a middle-click on a pinned site's tab
    // unpins it). The tab stays open. Closing is the x, Ctrl+W or the menu.
    row.addEventListener("mousedown", (e) => { if (e.button === 1) e.preventDefault(); }); // no autoscroll from a row
    row.addEventListener("auxclick", (e) => {
      if (e.button !== 1) return;
      e.preventDefault();
      e.stopPropagation();
      this.toggleEssentialFromTab(tab);
    });
    row.addEventListener("contextmenu", (e) => { e.preventDefault(); this.tabMenu(tab, row, e.clientX, e.clientY); });
    this.attachDrag(row, tab);
    window.FolioTabs?.attachTip(row, tab);  // memory / CPU card on hover
    return row;
  },

  updateRow(row, tab) {
    if (tab.selected) row.setAttribute("selected", "true"); else row.removeAttribute("selected");
    // Split view pair: joined rows (first/second) so you can see which two tabs are side by side.
    const sv = tab.splitview;
    const pos = sv ? [...(sv.tabs || [])].indexOf(tab) : -1;
    row.toggleAttribute("split-first", pos === 0);
    row.toggleAttribute("split-second", pos > 0);
    if (tab.pinned) row.setAttribute("pinned", "true"); else row.removeAttribute("pinned");
    // A hibernated tab is dimmed (its page is not loaded and costs no memory).
    if (window.FolioTabs?.isHibernated(tab)) row.setAttribute("hibernated", "true"); else row.removeAttribute("hibernated");
    // busy = the tab is loading; progress = bytes are arriving (before that it is still connecting).
    row.toggleAttribute("busy", tab.hasAttribute("busy"));
    row.toggleAttribute("progress", tab.hasAttribute("progress"));
    row.toggleAttribute("soundplaying", tab.hasAttribute("soundplaying"));
    row.toggleAttribute("muted", tab.hasAttribute("muted"));
    row.toggleAttribute("activemedia-blocked", tab.hasAttribute("activemedia-blocked"));
    const audioBtn = row.querySelector(".folio-side-tab-audio");
    if (audioBtn) {
      const tip = tab.hasAttribute("activemedia-blocked") ? "Play tab" : tab.hasAttribute("muted") ? "Unmute tab" : "Mute tab";
      if (audioBtn.getAttribute("tooltiptext") !== tip) { audioBtn.setAttribute("tooltiptext", tip); audioBtn.setAttribute("aria-label", tip); }
    }

    const icon = row.querySelector(".folio-side-tab-icon");
    const favicon = tab.getAttribute("image") || this.tabIcon(tab);
    if (favicon) { if (icon.getAttribute("src") !== favicon) icon.setAttribute("src", favicon); }
    // A page without a favicon gets Firefox's generic globe (an empty gap looked like a missing row icon).
    else if (/^(https?|file|data)$/.test(tab.linkedBrowser?.currentURI?.scheme)) {
      icon.setAttribute("src", "chrome://global/skin/icons/defaultFavicon.svg");
    } else icon.removeAttribute("src");
    icon.toggleAttribute("default-favicon", !favicon && icon.hasAttribute("src"));

    // Folio's own F (new tab page) is drawn in the accent color instead of white.
    if (/folio-mark\.svg$/.test(favicon)) icon.setAttribute("folio-mark", ""); else icon.removeAttribute("folio-mark");
    const title = row.querySelector(".folio-side-tab-title");
    const label = this.tabName(tab) || tab.label || "New Tab";
    if (title.getAttribute("value") !== label) title.setAttribute("value", label);
    row.toggleAttribute("renamed", !!this.tabName(tab));
    // Keyboard + screen readers: a tab in a vertical tablist; only the selected row is in the Tab order (roving focus).
    if (row.getAttribute("aria-label") !== label) row.setAttribute("aria-label", label);
    row.setAttribute("aria-selected", String(!!tab.selected));
    row.tabIndex = tab.selected ? 0 : -1;
  },

  // ---- Spaces and folders ----
  // A space is a set of tabs with its own folders; the switcher is at the bottom. Folders are groups of
  // tabs in one space. Both live in prefs (folio.spaces, folio.folders, folio.space.current). Each tab's
  // space and folder are also saved with its session (SessionStore custom values), so they survive a restart.
  spaces() {
    let a = [];
    try { a = JSON.parse(Services.prefs.getStringPref("folio.spaces", "[]")); } catch (e) {}
    // The built-in first space: a house, with NO fixed color: it follows the wallpaper / see-through palette (2026-12-01, Sammy:
    // "they shouldn't be purple or blue"). The old default purple that got saved along with an edited default space also means "auto".
    const list = a.length ? a : [{ id: "s0", name: "Personal", icon: "svg:home.svg" }];
    return list.map(s => s.color === "#9d8cff" ? { ...s, color: undefined } : s);
  },
  setSpaces(list) {
    Services.prefs.setStringPref("folio.spaces", JSON.stringify(list));
  },
  folders() {
    try { return JSON.parse(Services.prefs.getStringPref("folio.folders", "[]")); } catch (e) { return []; }
  },
  setFolders(list) {
    Services.prefs.setStringPref("folio.folders", JSON.stringify(list));
  },
  // New spaces start with an icon, never a bare dot; the user can change or clear it.
  DEFAULT_SPACE_ICONS: ["svg:briefcase.svg", "svg:book.svg", "svg:heart.svg", "svg:star.svg", "svg:rocket.svg", "svg:leaf.svg", "svg:music.svg", "svg:cafe.svg"],
  SPACE_COLORS: ["#7aa2f7", "#f7a27a", "#7af7b2", "#f77ab8", "#f7e27a", "#b07af7", "#7af7ef", "#f77a7a"],
  currentSpaceId() {
    const list = this.spaces();
    const id = Services.prefs.getStringPref("folio.space.current", list[0].id);
    return list.some(s => s.id === id) ? id : list[0].id;
  },
  tabSpace(tab) {
    // The saved value wins over the cached one: session restore creates tabs (TabOpen stamps the current space on them)
    // and only then hands them their saved space (2026-11-26: relaunching moved every tab into the current space).
    let v = "";
    try { v = SessionStore.getCustomTabValue(tab, "folioSpace"); } catch (e) {}
    if (v) tab.folioSpace = v;
    // A new tab's first attribute events come before its open event: it joins the current space.
    if (!tab.folioSpace) tab.folioSpace = this.currentSpaceId();
    return tab.folioSpace;
  },
  setTabSpace(tab, id) {
    tab.folioSpace = id;
    try { SessionStore.setCustomTabValue(tab, "folioSpace", id); } catch (e) {}
  },
  // Move a tab to another space (2026-12-15, hunter A: Zen has it, Folio didn't). It leaves its folder; if it was the tab you
  // were on, you go with it.
  moveTabToSpace(tab, id) {
    const space = this.spaces().find(s => s.id === id);
    if (!tab || !space || this.tabSpace(tab) === id) return;
    const follow = tab.selected;
    if (this.tabFolder(tab)) this.setTabFolder(tab, "");
    this.setTabSpace(tab, id);
    if (follow) { this.switchSpace(id); gBrowser.selectedTab = tab; }
    this._spaceSig = null; this.renderSpaces(); this.renderTabs();
    window.FolioToast?.show("Moved to " + (space.name || "space"));
  },
  // A shared tab (one WhatsApp for all spaces, see folio-containers.js) belongs to every space at once.
  SHARED: "*",
  inSpace(tab, id) {
    const sp = this.tabSpace(tab);
    return sp === id || sp === this.SHARED;
  },
  tabFolder(tab) {
    let v;
    try { v = SessionStore.getCustomTabValue(tab, "folioFolder"); } catch (e) {}
    if (v !== undefined && v !== null && (v !== "" || tab.folioFolder === undefined)) tab.folioFolder = v || "";
    if (tab.folioFolder === undefined) tab.folioFolder = "";
    return tab.folioFolder;
  },
  setTabFolder(tab, id) {
    tab.folioFolder = id || "";
    try { SessionStore.setCustomTabValue(tab, "folioFolder", id || ""); } catch (e) {}
  },
  // An icon saved with the tab (imported tabs, 2026-12-11): used only while the tab has no icon of its own.
  tabIcon(tab) {
    if (tab.folioIcon === undefined) { let v; try { v = SessionStore.getCustomTabValue(tab, "folioIcon"); } catch (e) {} tab.folioIcon = typeof v === "string" && v.startsWith("data:image/") ? v : ""; }
    return tab.folioIcon;
  },
  // Renamed tabs (2026-12-11): a custom name shown instead of the page title, kept across restarts (session data),
  // page loads and title changes. Empty = the page's own title. Arc imports carry over names renamed in Arc.
  tabName(tab) {
    let v;
    try { v = SessionStore.getCustomTabValue(tab, "folioName"); } catch (e) {}
    if (typeof v === "string") tab.folioName = v;
    return tab.folioName || "";
  },
  setTabName(tab, name) {
    name = (name || "").trim().slice(0, 200);
    tab.folioName = name;
    try {
      if (name) SessionStore.setCustomTabValue(tab, "folioName", name);
      else SessionStore.deleteCustomTabValue(tab, "folioName");
    } catch (e) {}
  },
  tabKey(tab) {
    if (!this._keys) this._keys = new WeakMap();
    if (!this._keys.has(tab)) this._keys.set(tab, Math.random().toString(36).slice(2, 9));
    return this._keys.get(tab);
  },
  liveTabs(spaceId) {
    return gBrowser.tabs.filter(t => !t.folioPlaceholder && !t.closing && (spaceId === undefined || this.inSpace(t, spaceId)));
  },

  // Hidden tabs (other spaces) can't be selected, so the selected tab is always one of this space's.
  applySpaces() {
    if (typeof gBrowser == "undefined" || !gBrowser.tabContainer) return;
    if (document.documentElement.hasAttribute("folio-little")) return; // Little Folio's cards belong to no space
    // Opening a tab fires events that come back here before the selection has moved: never re-enter.
    if (this._applying || this._switching) return;
    this._applying = true;
    try { this._applySpacesNow(); } finally { this._applying = false; }
  },
  _applySpacesNow() {
    const cur = this.currentSpaceId();
    const sel = gBrowser.selectedTab;
    if (sel && !sel.folioPlaceholder && !this.inSpace(sel, cur)) {
      const inCur = this.liveTabs(cur);
      if (inCur.length) gBrowser.selectedTab = inCur[inCur.length - 1];
      else { const fresh = gBrowser.addTrustedTab(Services.prefs.getStringPref("browser.newtab.url", "about:folio-newtab")); this.setTabSpace(fresh, cur); gBrowser.selectedTab = fresh; }
    }
    for (const t of gBrowser.tabs) {
      const want = t.folioPlaceholder || this.inSpace(t, cur);
      if (want && t.hidden) gBrowser.showTab(t);
      if (!want && !t.hidden && !t.selected) gBrowser.hideTab(t);
    }
  },

  // Each space has its own accent: its color drives --folio-accent while the space is active.
  applyAccent() {
    // With a wallpaper theme (or the desktop's, in see-through) the accent comes from the image, not from the space.
    if (document.documentElement.hasAttribute("folio-wallpaper") || document.documentElement.hasAttribute("folio-desktop-palette")) return;
    // A cached wallpaper palette is showing while the image loads (FolioTheme.applyCached): keep its accent.
    if (window.FolioTheme?._holdAccent) return;
    const s = this.spaces().find(x => x.id === this.currentSpaceId());
    // A space with no color of its own (the default, new ones) follows the palette; with no palette at all: a neutral silver.
    let color = s?.color || "#d4d4d8";
    // Light look: deep enough to read on white, like a wallpaper's accent (the silver was invisible, 2026-12-22)
    if (document.documentElement.hasAttribute("folio-light") && /^#[0-9a-f]{6}$/i.test(color) && window.FolioTheme) color = FolioTheme.lightVersion({ accent: color, sidebarBg: "#f4f3f8" }).accent;
    document.documentElement.style.setProperty("--folio-accent", color);
    document.getElementById("folio-sidebar")?.style.setProperty("--folio-tint", color + "26");
  },

  setSpaceColor(id, color) {
    this.setSpaces(this.spaces().map(s => s.id === id ? { ...s, color } : s));
    if (id === this.currentSpaceId()) this.applyAccent();
    this._spaceSig = null;
    this.renderSpaces();
  },

  // ---- Each space has its own wallpaper and see-through setting ----
  // The prefs folio.theme.wallpaper.path and folio.seethrough always hold the CURRENT space's values, so everything
  // else (new tab page, site themes, the settings page) keeps reading them; switching spaces swaps the values in.
  applySpaceTheme(space) {
    this._themeSyncing = true;
    try {
      const w = space?.wallpaper || "";
      if (Services.prefs.getStringPref(FolioTheme.PREF, "") !== w) {
        if (w) Services.prefs.setStringPref(FolioTheme.PREF, w); else Services.prefs.clearUserPref(FolioTheme.PREF);
      }
      const st = !!space?.seethrough;
      if (Services.prefs.getBoolPref("folio.seethrough", false) !== st) Services.prefs.setBoolPref("folio.seethrough", st);
    } finally { this._themeSyncing = false; }
  },
  // The settings page changed the wallpaper / see-through: remember it on the current space.
  syncCurrentSpaceFromPrefs() {
    if (this._themeSyncing || this._switching) return;
    const id = this.currentSpaceId();
    const wp = Services.prefs.getStringPref(FolioTheme.PREF, "") || undefined;
    const st = Services.prefs.getBoolPref("folio.seethrough.active", false) || undefined;
    const list = this.spaces();
    const cur = list.find(x => x.id === id);
    if (!cur || ((cur.wallpaper || undefined) === wp && (cur.seethrough || undefined) === st)) return;
    this.setSpaces(list.map(x => x.id === id ? { ...x, wallpaper: wp, seethrough: st } : x));
  },
  // Delete wallpaper files that no space uses any more (copying a wallpaper shares the file).
  gcWallpapers(paths) {
    const used = new Set(this.spaces().map(s => s.wallpaper).filter(Boolean));
    used.add(Services.prefs.getStringPref(FolioTheme.PREF, ""));
    for (const p of new Set(paths)) if (p && !used.has(p)) IOUtils.remove(p, { ignoreAbsent: true }).catch(() => {});
  },
  // Once: spaces made before this existed all get the wallpaper / see-through that was global then.
  migrateSpaceThemes() {
    if (Services.prefs.getBoolPref("folio.spaces.themed", false)) return;
    Services.prefs.setBoolPref("folio.spaces.themed", true);
    const wp = Services.prefs.getStringPref(FolioTheme.PREF, "") || undefined;
    const st = Services.prefs.getBoolPref("folio.seethrough.active", false) || undefined;
    if (!wp && !st) return;
    this.setSpaces(this.spaces().map(s => ({ ...s, wallpaper: s.wallpaper || wp, seethrough: s.seethrough ?? st })));
  },

  // Entering a space: the old wallpaper dissolves and drifts away over the new one, the page card slides in from the
  // side it came from, and the space's icon and name appear for a moment. All of it is cosmetic (nothing waits for it).
  enterSpaceEffect(space, dir, oldWall) {
    this._enterFx?.forEach(a => { try { a.cancel(); } catch (e) {} });
    document.getElementById("folio-space-veil")?.remove();
    document.getElementById("folio-space-badge")?.remove();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;
    const fx = [];
    const ease = "cubic-bezier(0.16, 1, 0.3, 1)";
    if (oldWall) {
      const veil = this.el("div", { id: "folio-space-veil" });
      veil.style.backgroundImage = oldWall;
      root.setAttribute("folio-entering", "");
      document.getElementById("browser")?.prepend(veil);
      const a = veil.animate([
        { opacity: 1, transform: "translateX(0) scale(1)" },
        { opacity: 0, transform: `translateX(${-dir * 2.5}%) scale(1.09)` },
      ], { duration: 640, easing: ease, fill: "forwards" });
      a.onfinish = a.oncancel = () => { veil.remove(); root.removeAttribute("folio-entering"); };
      fx.push(a);
    }
    const card = document.getElementById("tabbrowser-tabbox");
    if (card) {
      fx.push(card.animate([
        { opacity: 0.35, transform: `translateX(${dir * 34}px) scale(0.985)` },
        { opacity: 1, transform: "none" },
      ], { duration: 520, easing: ease }));
    }
    const badge = this.el("div", { id: "folio-space-badge" }, this.spaceIconNode(space.icon, "folio-badge-icon"), this.el("span", {}, space.name));
    root.append(badge);
    const b = badge.animate([
      { opacity: 0, transform: "translate(-50%, -50%) scale(0.86)" },
      { opacity: 1, transform: "translate(-50%, -50%) scale(1)", offset: 0.22 },
      { opacity: 1, transform: "translate(-50%, -50%) scale(1)", offset: 0.68 },
      { opacity: 0, transform: "translate(-50%, -50%) scale(1.05)" },
    ], { duration: 950, easing: "ease-out" });
    b.onfinish = b.oncancel = () => badge.remove();
    fx.push(b);
    this._enterFx = fx;
  },

  // A row of color swatches in a small popover (uses the menu's look and placement).
  colorPopover(space, x, y) {
    document.querySelector(".folio-menu")?.remove();
    const row = this.el("div", { class: "folio-swatch-row" },
      this.el("button", { class: "folio-swatch folio-swatch-auto" + (!space.color ? " selected" : ""), title: "Automatic: follows your wallpaper",
        onclick: () => { this.setSpaceColor(space.id, undefined); this.closeMenu(pop); } }),
      ...this.SPACE_COLORS.map(c => this.el("button", {
        class: "folio-swatch" + (c === space.color ? " selected" : ""), style: `--sw: ${c}`, title: c,
        onclick: () => { this.setSpaceColor(space.id, c); this.closeMenu(pop); },
      })));
    const pop = this.el("div", { class: "folio-menu folio-color-pop", style: `left:${x}px; top:${y}px` }, row);
    document.documentElement.append(pop);
    const r = pop.getBoundingClientRect();
    if (y + r.height > window.innerHeight - 8) pop.style.top = Math.max(8, y - r.height) + "px";
    if (x + r.width > window.innerWidth - 8) pop.style.left = Math.max(8, x - r.width) + "px";
    const off = (e) => { if (!pop.contains(e.target)) { this.closeMenu(pop); window.removeEventListener("pointerdown", off, true); } };
    setTimeout(() => window.addEventListener("pointerdown", off, true), 0);
  },

  switchSpace(id) {
    if (document.documentElement.hasAttribute("folio-little")) return;
    if (id === this.currentSpaceId() || this._switching) return;
    this._prevSpace = this.currentSpaceId();
    window.FolioTabs?.spaceLeft(this._prevSpace);
    window.FolioTabs?.spaceEntered(id);
    this._switching = true;
    try { this._switchSpaceNow(id); } finally { this._switching = false; }
    // Only now, after the switch, fix hidden tabs and the list (the space check skips itself while switching).
    this.applySpaces();
    this.renderTabs();
  },
  _switchSpaceNow(id) {
    Services.prefs.setStringPref("folio.space.current", id);
    const inSpace = this.liveTabs(id);
    for (const t of inSpace) if (t.hidden) gBrowser.showTab(t);
    let target = inSpace.slice().sort((a, b) => (b.folioLast || 0) - (a.folioLast || 0))[0];
    if (!target) { target = gBrowser.addTrustedTab(Services.prefs.getStringPref("browser.newtab.url", "about:folio-newtab")); this.setTabSpace(target, id); }
    gBrowser.selectedTab = target;
    // Direction: forward (+1) or back (-1), going the shorter way round when wrapping (Zen does the same).
    const order = this.spaces();
    const from = order.findIndex(s => s.id === this._prevSpace);
    const to = order.findIndex(s => s.id === id);
    let diff = to - from;
    if (from >= 0) {
      if (diff > order.length / 2) diff -= order.length;
      else if (diff < -order.length / 2) diff += order.length;
    }
    const dir = diff < 0 ? -1 : 1;
    const list = document.getElementById("folio-sidebar-tabs");
    const side = document.getElementById("folio-sidebar");
    const space = order.find(s => s.id === id);
    this.applyAccent();
    const root = document.documentElement;
    const oldWall = root.hasAttribute("folio-wallpaper") ? root.style.getPropertyValue("--folio-wallpaper") : "";
    this.applySpaceTheme(space);
    this.enterSpaceEffect(space, dir, oldWall);
    if (list) {
      list.style.setProperty("--folio-slide-dir", String(dir));
      list.classList.remove("folio-switching"); void list.offsetWidth; list.classList.add("folio-switching");
    }
  },

  // Animated icons (Pulsoicon's, played by folio-icons.mjs): the bottom buttons, the space "+" and the tab close ×.
  // They move only when you hover them or when something happens (a download starts). Without the module, the old static icons stay.
  setupIcons() {
    let mod;
    try { mod = ChromeUtils.importESModule("chrome://browser/content/folio-settings/folio-icons.mjs"); } catch (e) { console.warn("Folio icons:", e); return; }
    this._makeIcon = (name, opts) => { try { return mod.makeIcon(document, name, opts); } catch (e) { return null; } };
    const names = { gear: "settings", download: "download", clock: "clock" };
    for (const b of document.querySelectorAll(".folio-side-button[data-folio-icon]")) {
      const n = names[b.getAttribute("data-folio-icon")];
      if (!n || b.querySelector(".folio-pulso")) continue;
      const svg = this._makeIcon(n, { size: 18, trigger: b });
      if (!svg) continue;
      b.append(svg);
      b.setAttribute("folio-pulso", "");
      if (n === "download") {
        // The arrow plays when a download starts.
        try {
          const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
          Downloads.getList(Downloads.ALL) // ALL is a key string, not 0 (getList(0) returned nothing: the arrow never played)
            .then((list) => FolioSidebar.watchDownloads(list, b, svg)).catch((e) => console.warn("Folio downloads:", e));

        } catch (e) { /* no downloads module: hover still works */ }
      }
    }
  },

  // Download feedback (night shift 2026-11-24). Before, a download only wiggled the sidebar arrow once: no progress,
  // no sign it finished. Now the Downloads button carries a progress ring while anything downloads (a spinning arc
  // when the size is unknown), and a notice says when a file is done (with "Show in folder") or failed.
  // Downloads that were already finished when the window opened are ignored.
  // "Into the cart" for downloads (Sammy, 2026-11-28): the file's own icon pops up over the page, flies in an arc
  // into the Downloads button and shrinks into it; the button then bounces once and its arrow plays.
  flyToDownloads(button, d, done) {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const to = button.getBoundingClientRect();
    if (reduce || !to.width) { done?.(); return; }
    const page = gBrowser.selectedBrowser.getBoundingClientRect();
    const sx = page.left + page.width / 2, sy = page.top + page.height / 2;
    const ex = to.left + to.width / 2, ey = to.top + to.height / 2;
    const ext = (PathUtils.filename(d.target?.path || "").match(/\.([A-Za-z0-9]{1,8})$/) || [, "bin"])[1].toLowerCase();
    const fly = document.createElementNS(this.HTML_NS, "div");
    fly.className = "folio-dl-fly";
    const img = document.createElementNS(this.HTML_NS, "img");
    img.src = `moz-icon://.${ext}?size=48`; // the system's icon for this file type
    fly.append(img);
    fly.style.left = sx - 28 + "px"; fly.style.top = sy - 28 + "px";
    document.documentElement.append(fly);
    const dx = ex - sx, dy = ey - sy;
    const arc = -Math.min(160, Math.abs(dx) * 0.5 + 60); // rises, then drops into the button
    const anim = fly.animate([
      { transform: "translate(0, 0) scale(0.4)", opacity: 0 },
      { transform: "translate(0, -18px) scale(1.12)", opacity: 1, offset: 0.16 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 + arc}px) scale(0.85)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.22)`, opacity: 0.4 },
    ], { duration: 820, easing: "cubic-bezier(0.45, 0, 0.25, 1)", fill: "forwards" });
    anim.onfinish = () => {
      fly.remove();
      button.animate([{ transform: "scale(1)" }, { transform: "scale(1.28)" }, { transform: "scale(0.94)" }, { transform: "scale(1)" }],
        { duration: 380, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      done?.();
    };
  },

  watchDownloads(list, button, svg) {
    const active = new Set();
    const announced = new WeakSet();
    const update = () => {
      let cur = 0, total = 0, unknown = false;
      for (const d of active) {
        if (d.hasProgress && d.totalBytes > 0) { cur += d.currentBytes; total += d.totalBytes; } else unknown = true;
      }
      button.toggleAttribute("folio-dl-active", active.size > 0);
      button.toggleAttribute("folio-dl-unknown", active.size > 0 && !total);
      button.style.setProperty("--folio-dl-progress", total ? Math.round((cur / total) * 100) + "%" : "25%");
      const n = active.size;
      button.setAttribute("tooltiptext", n ? `Downloads (${n} in progress${total ? ", " + Math.round((cur / total) * 100) + "%" : ""})` : "Downloads");
    };
    const isMine = () => Services.wm.getMostRecentWindow("navigator:browser") === window;
    const name = (d) => PathUtils.filename(d.target?.path || "") || "file";
    const settle = (d) => {
      if (!active.has(d) || !d.stopped) return;
      active.delete(d);
      if (announced.has(d)) return;
      announced.add(d);
      if (!isMine()) return;
      if (d.succeeded) {
        window.FolioToast?.show(["Downloaded ", name(d)], {
          timeout: 5000,
          action: { label: "Show in folder", run: () => { try { const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile); f.initWithPath(d.target.path); f.reveal(); } catch (e) { this.toggleView?.("downloads"); } } },
        });
      } else if (d.error) {
        window.FolioToast?.show(["Download failed: ", name(d)], { timeout: 5000, action: { label: "Downloads", run: () => this.toggleView?.("downloads") } });
      }
    };
    list.addView({
      onDownloadAdded: (d) => {
        if (d.stopped) return; // old entries from history
        active.add(d);
        if (isMine()) this.flyToDownloads(button, d, () => svg?.folioPlay?.()); else svg?.folioPlay?.();
        update();
      },
      onDownloadChanged: (d) => {
        if (!d.stopped && !active.has(d) && !announced.has(d)) active.add(d); // a retried/resumed download
        settle(d);
        update();
      },
      onDownloadRemoved: (d) => { active.delete(d); update(); },
    });
  },

  // Space shortcuts: next / previous wrap around; "go to space N" does nothing when there is no space N.

  switchSpaceBy(delta) {
    const list = this.spaces();
    if (list.length < 2) return;
    const i = list.findIndex(s => s.id === this.currentSpaceId());
    this.switchSpace(list[(i + delta + list.length) % list.length].id);
  },
  switchSpaceNumber(n) {
    const s = this.spaces()[n - 1];
    if (s) this.switchSpace(s.id);
  },

  newSpace() {
    const list = this.spaces();
    const id = "s" + Date.now().toString(36);
    const icon = this.DEFAULT_SPACE_ICONS[(list.length - 1) % this.DEFAULT_SPACE_ICONS.length];
    // A new space keeps the look you have now (same wallpaper, same see-through), so it follows the same palette instead of
    // starting bare and switching your wallpaper / see-through off (2026-12-01, Sammy: "what about new spaces?!").
    const wallpaper = Services.prefs.getStringPref(FolioTheme.PREF, "") || undefined;
    const seethrough = Services.prefs.getBoolPref("folio.seethrough", false) || undefined;
    this.setSpaces([...list, { id, name: "Space " + (list.length + 1), icon, wallpaper, seethrough }]); // no color: follows the wallpaper
    this.switchSpace(id);
  },

  renameSpace(id, name) {
    const clean = (name || "").trim();
    if (!clean) return;
    this.setSpaces(this.spaces().map(s => s.id === id ? { ...s, name: clean } : s));
    this._spaceSig = null;
    this.renderSpaces();
  },

  // ---- Space switcher, Create a Space form, icon picker: built to match Zen's (studied from its source) ----
  // Icon set and emoji data are Zen's (MPL-2.0), in folio-settings/content/space-icons and folio-emojis.js.
  SPACE_ICONS: [
    "airplane.svg", "american-football.svg", "baseball.svg", "basket.svg",
    "bed.svg", "bell.svg", "bookmark.svg", "book.svg",
    "briefcase.svg", "brush.svg", "bug.svg", "build.svg",
    "cafe.svg", "call.svg", "card.svg", "chat.svg",
    "checkbox.svg", "circle.svg", "cloud.svg", "code.svg",
    "coins.svg", "construct.svg", "cutlery.svg", "egg.svg",
    "extension-puzzle.svg", "eye.svg", "fast-food.svg", "fish.svg",
    "flag.svg", "flame.svg", "flask.svg", "folder.svg",
    "game-controller.svg", "globe-1.svg", "globe.svg", "grid-2x2.svg",
    "grid-3x3.svg", "heart.svg", "home.svg", "ice-cream.svg", "image.svg",
    "inbox.svg", "key.svg", "layers.svg", "leaf.svg",
    "lightning.svg", "location.svg", "lock-closed.svg", "logo-rss.svg",
    "logo-usd.svg", "mail.svg", "map.svg", "megaphone.svg",
    "moon.svg", "music.svg", "navigate.svg", "nuclear.svg",
    "page.svg", "palette.svg", "paw.svg", "people.svg",
    "pizza.svg", "planet.svg", "present.svg", "rocket.svg",
    "school.svg", "shapes.svg", "shirt.svg", "skull.svg",
    "squares.svg", "square.svg", "star-1.svg", "star.svg",
    "stats-chart.svg", "sun.svg", "tada.svg", "terminal.svg",
    "ticket.svg", "time.svg", "trash.svg", "triangle.svg",
    "video.svg", "volume-high.svg", "wallet.svg", "warning.svg",
    "water.svg", "weight.svg",
  ],
  iconURL(name) {
    return "chrome://browser/content/folio-settings/space-icons/" + name;
  },
  // A space icon is an emoji (text) or "svg:<file>" from the set above. Nothing set = a small dot.
  spaceIconNode(icon, cls) {
    if (icon && icon.startsWith("svg:")) {
      return this.el("img", { class: cls + " folio-icon-svg", src: this.iconURL(icon.slice(4)), alt: "" });
    }
    if (icon) return this.el("span", { class: cls + " folio-icon-emoji" }, icon);
    return this.el("span", { class: cls + " folio-icon-none" });
  },

  // Bottom bar: one small button per space (dot, emoji or icon), centered; "+" on the right.
  // Inactive spaces are grayscale at 70% opacity; the active one, or a hovered one, is full color.
  _addButton() {
    const add = this.el("button", { class: "folio-space-add", title: "Create a Space", onclick: () => this.openSpaceCreation() }, "+");
    const ic = this._makeIcon?.("plus", { size: 14, strokeWidth: 2.4, trigger: add });
    if (ic) add.replaceChildren(ic);
    return add;
  },
  renderSpaces() {
    const bar = document.getElementById("folio-spaces");
    if (!bar || typeof gBrowser == "undefined") return;
    const list = this.spaces();
    const cur = this.currentSpaceId();
    const sig = JSON.stringify(list) + "|" + cur;
    if (this._spaceSig === sig) return;
    this._spaceSig = sig;
    this.applyAccent(); // the space list or the active space changed: keep the accent in step
    const buttons = list.map(s => {
      const btn = this.el("button", {
        class: "folio-space" + (s.id === cur ? " active" : ""), title: s.name, "folio-space-id": s.id,
        onclick: () => this.switchSpace(s.id),
        oncontextmenu: (e) => { e.preventDefault(); this.spaceMenu(s, e.clientX, e.clientY, btn); },
      }, this.spaceIconNode(s.icon, "folio-space-icon"));
      return btn;
    });
    const strip = this.el("div", { class: "folio-spaces-list" }, ...buttons);
    // Many spaces: the strip scrolls sideways; a vertical wheel scrolls it too, and the active space stays in view.
    strip.addEventListener("wheel", (e) => {
      if (strip.scrollWidth <= strip.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      strip.scrollLeft += e.deltaY; e.preventDefault();
    }, { passive: false });
    bar.replaceChildren(
      this.el("span", { class: "folio-spaces-balance" }),
      strip,
      this._addButton());
    requestAnimationFrame(() => strip.querySelector(".folio-space.active")?.scrollIntoView({ block: "nearest", inline: "nearest" }));
    // The current space's name above the tabs (Zen's sidebar shows it): slides in from the side you moved toward.
    // Zen layout (2026-11-26, Sammy): the space switcher lives in the bottom bar, right side; the current space's
    // name stays above the tabs.
    const bottom = document.getElementById("folio-sidebar-bottom");
    if (bottom && bar.parentNode !== bottom) bottom.append(bar);
    let label = document.getElementById("folio-space-name");
    if (!label) {
      label = this.el("div", { id: "folio-space-name", title: "Edit this space" });
      bar.after(label);
      // Click (or right-click) the current space's name: the same menu as its button's, with "Edit space…" first.
      const open = (e) => { e.preventDefault(); const cs = this.spaces().find(s => s.id === this.currentSpaceId()); const r = label.getBoundingClientRect(); if (cs) this.spaceMenu(cs, r.left + 8, r.bottom + 2, label); };
      label.addEventListener("click", open);
      label.addEventListener("contextmenu", open);
    }
    // Right under the Essentials (they share the tab list's container), above folders and tabs.
    const tabsList = document.getElementById("folio-sidebar-tabs");
    let ess = tabsList?.querySelector(".folio-ess-grid");
    while (ess && ess.parentNode && ess.parentNode !== tabsList && ess.parentNode !== tabsList.parentNode) ess = ess.parentNode;
    if (ess && ess.nextElementSibling !== label) ess.after(label);
    else if (!ess && tabsList && label.nextElementSibling !== tabsList) tabsList.before(label);
    const space = list.find(s => s.id === cur);
    const name = space?.name || "";
    if (label.textContent !== name) {
      const from = list.findIndex(s => s.name === label.textContent), to = list.findIndex(s => s.id === cur);
      label.replaceChildren(this.spaceIconNode(space?.icon, "folio-space-name-icon") || "", this.el("span", {}, name));
      label.hidden = !name; // shown with one space too: it is how you reach "Edit space" (click it)
      if (from >= 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const dx = to > from ? 14 : -14;
        label.animate([{ opacity: 0, transform: `translateX(${dx}px)` }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(.2,0,0,1)" });
      }
    }
  },

  spaceIconPicker(space, anchor) {
    this.openIconPicker(anchor, { closeOnSelect: true, allowNone: true, onSelect: (icon) => {
      this.setSpaces(this.spaces().map(s => s.id === space.id ? { ...s, icon: icon || undefined } : s));
      this._spaceSig = null; this.renderSpaces();
    } });
  },

  spaceMenu(space, x, y, anchor) {
    const items = [["Edit space…", () => this.openSpaceForm(space)], ["Rename", () => this.renameSpacePrompt(space)], ["Change icon", () => {
      this.openIconPicker(anchor, { closeOnSelect: true, allowNone: true, onSelect: (icon) => {
        this.setSpaces(this.spaces().map(s => s.id === space.id ? { ...s, icon: icon || undefined } : s));
        this._spaceSig = null; this.renderSpaces();
      } });
    }]];
    items.push(["Change color", () => this.colorPopover(space, x, y)]);
    if (this.spaces().length > 1) items.push(["Delete space", () => this.deleteSpace(space.id), { danger: true }]);
    this.showMenu(x, y, items);
  },

  // Rename in place: the space's button turns into a small text field.
  renameSpacePrompt(space) {
    const btn = [...document.querySelectorAll(".folio-space")][this.spaces().findIndex(s => s.id === space.id)];
    if (!btn) return;
    const input = this.el("input", { class: "folio-space-input", type: "text", value: space.name });
    const done = (save) => { if (save) this.renameSpace(space.id, input.value); else { this._spaceSig = null; this.renderSpaces(); } };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") done(true); if (e.key === "Escape") done(false); });
    input.addEventListener("blur", () => done(true));
    const anchor = btn.getBoundingClientRect();
    btn.replaceWith(input);
    // Placed by measurement (2026-12-14): a fixed CSS size poked out of narrow sidebars and covered the icon rail.
    // Normal sidebar: just above the spaces row, as wide as fits (max 160), kept inside the sidebar.
    // Icon rail: beside the rail, towards the page, level with the space's icon.
    const sb = document.getElementById("folio-sidebar")?.getBoundingClientRect();
    if (sb && sb.width) {
      const icons = document.documentElement.hasAttribute("folio-sidebar-icons");
      const right = Services.prefs.getBoolPref("folio.sidebar.right", false);
      const W = icons ? 180 : Math.max(60, Math.min(160, sb.width - 20));
      let left, top;
      if (icons) {
        left = right ? sb.left - W - 8 : sb.right + 8;
        top = anchor.top + anchor.height / 2 - 15;
      } else {
        const row = document.getElementById("folio-spaces")?.getBoundingClientRect() || anchor;
        left = Math.min(Math.max(anchor.left + anchor.width / 2 - W / 2, sb.left + 10), sb.right - 10 - W);
        top = row.top - 30 - 8;
      }
      Object.assign(input.style, { position: "fixed", left: left + "px", top: top + "px", width: W + "px", bottom: "auto", transform: "none" });
    }
    input.focus(); input.select();
  },

  // ---- Create / edit a Space: fills the sidebar, like Zen's. Entrance: each part rises 20px, fades in and
  // un-blurs (2px) over 0.3s, 30ms apart (Zen's values); leaving plays it back in reverse. Editing shows the
  // same form with the space's values, plus its look: copy a wallpaper from another space, a new wallpaper, see-through. ----
  openSpaceCreation() { this.openSpaceForm(null); },
  openSpaceForm(space) {
    const editing = !!space;
    this.closeView();
    this.current = "create";
    this.apply();
    document.getElementById("folio-sidebar-tabs").hidden = true;
    const view = document.getElementById("folio-sidebar-view");
    view.hidden = false;
    const order = this.spaces();
    const draft = {
      icon: space ? (space.icon || null) : this.DEFAULT_SPACE_ICONS[(order.length - 1) % this.DEFAULT_SPACE_ICONS.length],
      color: space?.color, // undefined = automatic (follows the wallpaper)
      wallpaper: space ? space.wallpaper : (Services.prefs.getStringPref(FolioTheme.PREF, "") || undefined),
      seethrough: space ? !!space.seethrough : Services.prefs.getBoolPref("folio.seethrough", false),
      separate: !!space?.separate,
    };
    const made = []; // wallpaper files made in this form: deleted again if it is cancelled

    const iconSlot = this.el("button", { class: "folio-create-icon", title: "Choose an icon" });
    const setIcon = (v) => { draft.icon = v; iconSlot.replaceChildren(...(v ? [this.spaceIconNode(v, "folio-create-icon-inner")] : [])); iconSlot.toggleAttribute("has-icon", !!v); };
    setIcon(draft.icon);
    iconSlot.addEventListener("click", () => this.openIconPicker(iconSlot, { closeOnSelect: false, allowNone: true, onSelect: setIcon }));
    const name = this.el("input", { class: "folio-create-name", type: "text", placeholder: "Space name", value: space?.name || "" });
    const create = this.el("button", { class: "folio-create-primary", disabled: editing ? undefined : "true" }, editing ? "Save" : "Create Space");
    if (editing) create.removeAttribute("disabled");
    name.addEventListener("input", () => { if (name.value.trim()) create.removeAttribute("disabled"); else create.setAttribute("disabled", "true"); });
    const swatches = this.el("div", { class: "folio-create-swatches", hidden: "true" },
      (() => {
        const sw = this.el("button", { class: "folio-swatch folio-swatch-auto" + (!draft.color ? " selected" : ""), title: "Automatic: follows your wallpaper",
          onclick: () => { draft.color = undefined; for (const o of swatches.children) o.classList.toggle("selected", o === sw); } });
        return sw;
      })(),
      ...this.SPACE_COLORS.map(c => {
        const sw = this.el("button", { class: "folio-swatch" + (c === draft.color ? " selected" : ""), style: `--sw: ${c}`, title: c,
          onclick: () => { draft.color = c; for (const o of swatches.children) o.classList.toggle("selected", o === sw); } });
        return sw;
      }));
    const theme = this.el("button", { class: "folio-create-theme", onclick: () => swatches.toggleAttribute("hidden") }, "Color…");
    const look = this.spaceLookSection(draft, space?.id, made);
    const cancel = this.el("button", { class: "folio-create-secondary" }, "Cancel");

    const title = this.el("h1", { class: "folio-create-title" }, editing ? "Edit Space" : "Create a Space");
    const sub = this.el("p", { class: "folio-create-sub" }, editing ? "Name, icon, color and look of this space." : "Spaces are used to organize your tabs and sessions.");
    const nameRow = this.el("div", { class: "folio-create-name-row" }, iconSlot, name);
    const createWrap = this.el("div", {}, create);
    const parts = [title, sub, nameRow, theme, swatches, look.node, createWrap, cancel];
    const form = this.el("div", { class: "folio-create" },
      this.el("div", { class: "folio-create-head" }, title, sub),
      this.el("div", { class: "folio-create-form" }, nameRow, theme, swatches, look.node),
      this.el("div", { class: "folio-create-buttons" }, createWrap, cancel));
    view.replaceChildren(form);
    parts.forEach((p, i) => { p.style.animationDelay = (i * 30) + "ms"; p.classList.add("folio-rise-in"); });
    name.focus();

    const leave = (then) => {
      [...parts].reverse().forEach((p, i) => { p.classList.remove("folio-rise-in"); p.style.animationDelay = (i * 30) + "ms"; p.classList.add("folio-rise-out"); });
      setTimeout(() => {
        look.dispose();
        // A different view may have replaced this form during its exit animation.
        if (form.parentNode === view) this.closeView();
        then?.();
      }, 300 + parts.length * 30);
    };
    cancel.addEventListener("click", () => { leave(); this.gcWallpapers(made); });
    const submit = () => {
      const label = name.value.trim();
      if (!label) return;
      if (editing) {
        const next = { ...space, name: label, color: draft.color, icon: draft.icon || undefined, wallpaper: draft.wallpaper || undefined, seethrough: draft.seethrough || undefined, separate: draft.separate || undefined };
        this.setSpaces(this.spaces().map(s => s.id === space.id ? next : s));
        if (space.id === this.currentSpaceId()) this.applySpaceTheme(next);
        this.gcWallpapers([space.wallpaper, ...made]);
        this._spaceSig = null;
        this.renderSpaces();
        leave();
      } else {
        const id = "s" + Date.now().toString(36);
        this.setSpaces([...this.spaces(), { id, name: label, color: draft.color, icon: draft.icon || undefined, wallpaper: draft.wallpaper || undefined, seethrough: draft.seethrough || undefined, separate: draft.separate || undefined }]);
        leave(() => this.switchSpace(id));
      }
    };
    create.addEventListener("click", submit);
    name.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); if (e.key === "Escape") { leave(); this.gcWallpapers(made); } });
  },

  // The look of one space: its wallpaper (copy from another space, or a new image) and see-through.
  spaceLookSection(draft, selfId, made) {
    const urls = new Map();
    const urlOf = async (path) => {
      if (!path) return "";
      if (!urls.has(path)) urls.set(path, await FolioTheme.urlFor(path));
      return urls.get(path);
    };
    const preview = this.el("div", { class: "folio-look-preview" });
    const others = this.spaces().filter(s => s.id !== selfId);
    const cards = [];
    const paint = async () => {
      const url = await urlOf(draft.wallpaper);
      preview.style.backgroundImage = url ? `url("${url}")` : "none";
      preview.toggleAttribute("empty", !url);
      preview.textContent = url ? "" : "No wallpaper";
      for (const [s, card] of cards) card.toggleAttribute("selected", !!draft.wallpaper && s.wallpaper === draft.wallpaper);
      removeBtn.hidden = !draft.wallpaper;
    };
    const removeBtn = this.el("button", { class: "folio-look-btn", onclick: () => { draft.wallpaper = undefined; paint(); } }, "No wallpaper");
    const newBtn = this.el("button", { class: "folio-look-btn primary", onclick: async () => {
      const fp = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
      fp.init(window.browsingContext, "Choose a wallpaper", Ci.nsIFilePicker.modeOpen);
      fp.appendFilters(Ci.nsIFilePicker.filterImages);
      const res = await new Promise(r => fp.open(r));
      if (res !== Ci.nsIFilePicker.returnOK) return;
      try {
        const path = await FolioTheme.newWallpaperFile(new Blob([await IOUtils.read(fp.file.path)]));
        made.push(path);
        draft.wallpaper = path;
        paint();
      } catch (e) { console.warn("Folio: wallpaper could not be read", e); }
    } }, "New wallpaper…");
    const kids = [this.el("div", { class: "folio-look-label" }, "Wallpaper"), preview, this.el("div", { class: "folio-look-actions" }, newBtn, removeBtn)];
    if (others.length) {
      const strip = this.el("div", { class: "folio-look-strip" });
      for (const s of others) {
        const thumb = this.el("div", { class: "folio-look-thumb" });
        const card = this.el("button", {
          class: "folio-look-card", title: s.wallpaper ? `Copy the wallpaper from ${s.name}` : `${s.name} has no wallpaper`,
          onclick: () => { if (s.wallpaper) { draft.wallpaper = s.wallpaper; paint(); } },
        }, thumb, this.el("span", { class: "folio-look-name" }, s.name));
        card.toggleAttribute("nowall", !s.wallpaper);
        cards.push([s, card]);
        strip.append(card);
        urlOf(s.wallpaper).then(u => { thumb.style.backgroundImage = u ? `url("${u}")` : "none"; });
      }
      kids.push(this.el("div", { class: "folio-look-label" }, "Copy wallpaper from"), strip);
    }
    const sw = this.el("button", { class: "folio-look-switch", role: "switch", "aria-checked": String(draft.seethrough), onclick: () => {
      draft.seethrough = !draft.seethrough;
      sw.setAttribute("aria-checked", String(draft.seethrough));
    } }, this.el("span", { class: "folio-look-knob" }));
    kids.push(this.el("div", { class: "folio-look-row" }, this.el("span", {}, "See-through"), sw));
    const sep = this.el("button", { class: "folio-look-switch", role: "switch", "aria-checked": String(draft.separate), onclick: () => {
      draft.separate = !draft.separate;
      sep.setAttribute("aria-checked", String(draft.separate));
    } }, this.el("span", { class: "folio-look-knob" }));
    kids.push(this.el("div", { class: "folio-look-row", title: "New tabs in this space get their own logins and site data, so the same site can be signed in differently here." }, this.el("span", {}, "Separate logins"), sep));
    paint();
    return { node: this.el("div", { class: "folio-look" }, ...kids), dispose: () => { for (const u of urls.values()) if (u) URL.revokeObjectURL(u); } };
  },

  // ---- Icon picker: Zen's layout. Header: [Emojis | Icons] tabs and a trash ("no icon") button.
  // Two pages side by side that slide; emojis have a tag search. 250px wide. ----
  openIconPicker(anchor, { onSelect, closeOnSelect = true, allowNone = true } = {}) {
    let panel = document.getElementById("folio-icon-picker");
    if (!panel) {
      panel = document.createXULElement("panel");
      panel.id = "folio-icon-picker";
      panel.setAttribute("type", "arrow");
      panel.className = "folio-picker";
      (document.getElementById("mainPopupSet") || document.documentElement).append(panel);
      panel.addEventListener("popuphidden", () => { panel.replaceChildren(); });
    }
    if (!this._emojis) {
      const scope = {};
      Services.scriptloader.loadSubScript("chrome://browser/content/folio-settings/folio-emojis.js", scope);
      this._emojis = scope.ZenEmojisData || [];
    }
    const pick = (value) => { onSelect?.(value); if (closeOnSelect) panel.hidePopup(); };
    const tabEmoji = this.el("button", { class: "folio-picker-tab selected" }, "Emojis");
    const tabIcons = this.el("button", { class: "folio-picker-tab" }, "Icons");
    const none = this.el("button", { class: "folio-picker-none", title: "No icon", onclick: () => pick(null) },
      this.el("img", { class: "folio-icon-svg", src: this.iconURL("trash.svg"), alt: "" }));
    if (!allowNone) none.style.visibility = "hidden";
    const header = this.el("div", { class: "folio-picker-header" }, this.el("span", { class: "folio-picker-balance" }),
      this.el("div", { class: "folio-picker-tabs" }, tabEmoji, tabIcons), none);
    const search = this.el("input", { class: "folio-picker-search", type: "search", placeholder: "Search emojis" });
    const emojiGrid = this.el("div", { class: "folio-picker-grid" });
    const frag = document.createDocumentFragment();
    for (const e of this._emojis) frag.append(this.el("button", { class: "folio-picker-emoji", onclick: () => pick(e.emoji) }, e.emoji));
    emojiGrid.append(frag);
    search.addEventListener("input", () => {
      const v = search.value.trim().toLowerCase();
      const kids = emojiGrid.children;
      for (let i = 0; i < kids.length; i++) kids[i].hidden = !!v && !this._emojis[i].tags.some(t => t.toLowerCase().includes(v));
    });
    const iconGrid = this.el("div", { class: "folio-picker-grid" },
      ...this.SPACE_ICONS.map(n => this.el("button", { class: "folio-picker-svg", onclick: () => pick("svg:" + n) },
        this.el("img", { class: "folio-icon-svg", src: this.iconURL(n), alt: "" }))));
    const pageEmoji = this.el("div", { class: "folio-picker-page" }, search, emojiGrid);
    const pageIcons = this.el("div", { class: "folio-picker-page" }, iconGrid);
    const pages = this.el("div", { class: "folio-picker-pages" }, pageEmoji, pageIcons);
    const show = (icons) => {
      pages.scrollTo({ left: icons ? pageIcons.offsetLeft : 0, behavior: "smooth" });
      tabEmoji.classList.toggle("selected", !icons);
      tabIcons.classList.toggle("selected", icons);
    };
    tabEmoji.addEventListener("click", () => show(false));
    tabIcons.addEventListener("click", () => show(true));
    panel.replaceChildren(this.el("div", { class: "folio-picker-body" }, header, pages));
    panel.openPopup(anchor, "after_start", 0, 4, false, false);
    setTimeout(() => search.focus({ preventScroll: true }), 50);
  },

  // ---- Folders ----
  folderEl(f) {
    let e = this._folderEls.get(f.id);
    if (!e) {
      const el = document.createXULElement("vbox");
      el.className = "folio-folder";
      const head = document.createXULElement("hbox");
      head.className = "folio-folder-head";
      head.setAttribute("folio-folder-id", f.id);
      const name = document.createXULElement("label");
      name.className = "folio-folder-name";
      name.setAttribute("crop", "end");
      name.setAttribute("flex", "1");
      const iconClosed = document.createXULElement("hbox");
      iconClosed.className = "folio-folder-icon folio-folder-icon-closed";
      const iconOpen = document.createXULElement("hbox");
      iconOpen.className = "folio-folder-icon folio-folder-icon-open";
      const count = document.createXULElement("label");
      count.className = "folio-folder-count";
      head.append(iconClosed, iconOpen, name, count);
      // Primary button toggles. Right-click opens the folder menu (Gecko also sends `click` for it).
      head.addEventListener("click", (e) => { if (e.button === 0) this.toggleFolder(f.id); });
      head.addEventListener("contextmenu", (e) => { e.preventDefault(); this.folderMenu(f.id, e.clientX, e.clientY); });
      const body = document.createXULElement("vbox");
      body.className = "folio-folder-body";
      const inner = document.createXULElement("vbox");
      inner.className = "folio-folder-inner";
      body.append(inner);
      el.append(head, body);
      e = { el, head, name, count, inner, body, open: !!f.open, anim: null };
      el.classList.toggle("collapsed", !f.open);
      body.style.height = f.open ? "" : "0px";
      this._folderEls.set(f.id, e);
    } else if (e.open !== !!f.open) {
      e.open = !!f.open;
      this.animateFolder(e, e.open);
    }
    if (e.name.getAttribute("value") !== f.name) e.name.setAttribute("value", f.name);
    if (f.island) this.dressIsland(e, f);
    return e;
  },

  // ---- Tab Islands (2026-11-27 redesign, Sammy: "they should be colored, the tab's side or something"): not a folder.
  // The island's tabs sit in a frame tinted in the island's color, with a color bar down their side. Click the bar to
  // collapse the island to one compact row (its color, its sites' icons, how many tabs); click that row to open it.
  // Right-click: color, new tab in island, ungroup, close island. Stored as a folder with island:true (+ color).
  ISLAND_COLORS: ["#ff3b5c", "#ff8a2a", "#f5cf2a", "#e4e0ff", "#a35cff", "#5d6bff", "#3fd6ff", "#2fe3b4", "#5fe05a"],
  islandColor(f) {
    if (f.color) return f.color;
    // Older islands without a color: a stable one from the id.
    let h = 0;
    for (const c of f.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return this.ISLAND_COLORS[h % this.ISLAND_COLORS.length];
  },
  nextIslandColor(spaceId) {
    // Random (Sammy, 2026-11-27: "color them randomly, not just red"): any color not already used in this space.
    const used = this.folders().filter(f => f.island && f.spaceId === spaceId).map(f => this.islandColor(f));
    const free = this.ISLAND_COLORS.filter(c => !used.includes(c));
    const pool = free.length ? free : this.ISLAND_COLORS;
    return pool[Math.floor(Math.random() * pool.length)];
  },
  dressIsland(e, f) {
    if (!e.bar) {
      e.el.classList.add("folio-island");
      const bar = document.createXULElement("box");
      bar.className = "folio-island-bar";
      bar.setAttribute("tooltiptext", "Click to collapse or open this island");
      bar.addEventListener("click", (ev) => { if (ev.button === 0) { ev.stopPropagation(); this.toggleFolder(f.id); } });
      bar.addEventListener("contextmenu", (ev) => { ev.preventDefault(); ev.stopPropagation(); this.islandMenu(f.id, ev.clientX, ev.clientY); });
      const faces = document.createXULElement("hbox");
      faces.className = "folio-island-faces";
      e.head.insertBefore(faces, e.head.firstChild);
      e.el.append(bar);
      e.bar = bar; e.faces = faces;
      // The head is the collapsed row: right-click there is the island menu too (not the folder one).
      e.head.addEventListener("contextmenu", (ev) => { ev.stopImmediatePropagation(); ev.preventDefault(); this.islandMenu(f.id, ev.clientX, ev.clientY); }, true);
    }
    e.el.style.setProperty("--island", this.islandColor(f));
  },
  fillIsland(e, members) {
    if (!e.faces) return;
    // The site's own icon: the tab's favicon, or (tab not loaded yet) the local favicon store. Never the generic
    // globe (Sammy, 2026-11-27): a site with no icon at all is left out of the row.
    const iconOf = (t) => {
      const img = t.getAttribute("image");
      if (img) return img;
      const url = t.linkedBrowser?.currentURI?.spec || "";
      return /^https?:/.test(url) ? "page-icon:" + url : "";
    };
    const want = [...new Set(members.map(iconOf).filter(Boolean))].slice(0, 4);
    const have = [...e.faces.children].map(i => i.getAttribute("src"));
    if (want.join("|") !== have.join("|")) {
      e.faces.replaceChildren(...want.map(src => {
        const i = document.createElementNS("http://www.w3.org/1999/xhtml", "img");
        i.addEventListener("error", () => i.remove(), { once: true });
        i.setAttribute("src", src);
        return i;
      }));
    }
    e.count.setAttribute("value", members.length === 1 ? "1 tab" : members.length + " tabs");
  },
  islandMenu(id, x, y) {
    const f = this.folders().find(z => z.id === id);
    if (!f) return;
    const members = [...gBrowser.tabs].filter(t => this.tabFolder(t) === id);
    this.showMenu(x, y, [
      [f.open ? "Collapse island" : "Open island", () => this.toggleFolder(id)],
      ["New tab in island", () => {
        const tab = gBrowser.addTrustedTab(Services.prefs.getStringPref("browser.newtab.url", "about:newtab") || "about:newtab");
        const last = members.at(-1);
        if (last) gBrowser.moveTabAfter(tab, last);
        this.setTabSpace?.(tab, f.spaceId);
        this.setTabFolder(tab, id);
        if (!f.open) this.setFolders(this.folders().map(z => z.id === id ? { ...z, open: true } : z));
        gBrowser.selectedTab = tab;
        this.renderTabs();
      }],
      ["Ungroup island", () => this.deleteFolder(id, false)],
      "-",
      [members.length > 1 ? `Close island (${members.length} tabs)` : "Close island", () => this.deleteFolder(id, true), { danger: true }],
    ]);
    // Color swatches on top (Opera's 9 marker colors, our shades).
    const menu = document.querySelector(".folio-menu");
    if (!menu) return;
    const cur = this.islandColor(f);
    const row = this.el("div", { class: "folio-island-swatches" }, ...this.ISLAND_COLORS.map(c => this.el("button", {
      class: "folio-island-swatch" + (c === cur ? " selected" : ""), style: `--c:${c}`, title: "Island color",
      onclick: () => {
        this.setFolders(this.folders().map(z => z.id === id ? { ...z, color: c } : z));
        this.closeMenu(menu);
        this.renderTabs();
      },
    })));
    menu.prepend(row, this.el("div", { class: "folio-menu-sep" }));
  },

  // Zen's timing: open ~200 ms ease-out, close ~170 ms. XUL boxes can't animate grid rows, so the
  // body's height is animated directly with the Web Animations API.
  animateFolder(e, open) {
    e.el.classList.toggle("collapsed", !open);
    e.anim?.cancel();
    e.anim = null;
    const body = e.body;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!body.animate || reduce) { body.style.height = open ? "" : "0px"; return; }
    const from = body.getBoundingClientRect().height;
    // Measure after renderTabs has put the folder's rows back in (it runs right after this, synchronously): measured
    // here, an opening folder was still empty, so it animated 0 -> 0 px and then popped open at the end (2026-11-27).
    const token = e.animToken = (e.animToken || 0) + 1;
    queueMicrotask(() => {
      if (e.animToken !== token) return;
      // scrollHeight, not the box: inside a 0 px body the inner box is squeezed to 0 too, so its rect said 0 and
      // the folder animated 0 -> 0 px, then popped open at the end.
      const to = open ? Math.max(e.inner.getBoundingClientRect().height, e.inner.scrollHeight) : 0;
      // Opening: same curve and length as the header shrinking (browser-shared.css), so the two finish together.
      // The fade is done by the middle, so the rows are already visible while the height grows.
      const anim = open
        ? body.animate(
            [{ height: from + "px", opacity: 0 }, { opacity: 1, offset: 0.5 }, { height: to + "px", opacity: 1 }],
            { duration: 240, easing: "cubic-bezier(.22, 1, .36, 1)" }
          )
        : body.animate(
            [{ height: from + "px", opacity: 1 }, { height: to + "px", opacity: 0 }],
            { duration: 170, easing: "cubic-bezier(0.4, 0, 1, 1)" }
          );
      e.anim = anim;
      anim.onfinish = () => {
        if (e.anim !== anim) return;
        e.anim = null;
        body.style.height = open ? "" : "0px";
      };
    });
  },

  toggleFolder(id) {
    this.setFolders(this.folders().map(f => f.id === id ? { ...f, open: !f.open } : f));
    this.renderTabs();
  },

  folderMenu(id, x, y) {
    const f = this.folders().find(x2 => x2.id === id);
    if (!f) return;
    this.showMenu(x, y, [
      ["Rename", () => this.renameFolderPrompt(id)],
      [f.open ? "Collapse" : "Expand", () => this.toggleFolder(id)],
      ["Delete folder, keep tabs", () => this.deleteFolder(id, false)],
      ["Delete folder and close its tabs", () => this.deleteFolder(id, true), { danger: true }],
    ]);
  },

  // Inline rename in the folder header, like the space rename.
  renameFolderPrompt(id) {
    const e = this._folderEls.get(id);
    const f = this.folders().find(x => x.id === id);
    if (!e || !f) return;
    const input = this.el("input", { class: "folio-folder-input", type: "text", value: f.name });
    let closed = false;
    const done = (save) => {
      if (closed) return;
      closed = true;
      const v = input.value.trim();
      input.remove();
      e.name.hidden = false;
      if (save && v) this.setFolders(this.folders().map(x => x.id === id ? { ...x, name: v } : x));
      this.renderTabs();
    };
    input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") done(true); if (ev.key === "Escape") done(false); });
    input.addEventListener("blur", () => done(true));
    e.name.hidden = true;
    e.head.insertBefore(input, e.name);
    // Icon rail: no room in the header, so the field sits beside the rail, like the space rename (it was invisible there).
    if (document.documentElement.hasAttribute("folio-sidebar-icons")) {
      const sb = document.getElementById("folio-sidebar").getBoundingClientRect(), h = e.head.getBoundingClientRect(), W = 180;
      const left = Services.prefs.getBoolPref("folio.sidebar.right", false) ? sb.left - W - 8 : sb.right + 8;
      Object.assign(input.style, { position: "fixed", left: left + "px", top: h.top + h.height / 2 - 15 + "px", width: W + "px", height: "30px", zIndex: "10", boxSizing: "border-box", background: "var(--folio-panel-bg, #1c1c22)", color: "var(--folio-text, #f1f1f4)" });
    }
    input.focus(); input.select();
  },

  // Delete a folder. Its tabs either stay in the space (loose) or close with it.
  deleteFolder(id, closeTabs) {
    const members = gBrowser.tabs.filter(t => !t.folioPlaceholder && !t.closing && this.tabFolder(t) === id);
    for (const t of members) {
      if (closeTabs) this.closeTabSafely(t);
      else this.setTabFolder(t, "");
    }
    this.setFolders(this.folders().filter(f => f.id !== id));
    // The folder's element animates out in renderTabs (closeFolderEl), like a closing tab.
    this.renderTabs();
  },

  // A folder that goes away collapses and fades out in place, like a closing tab row. The element is
  // removed after the animation, then the layout is re-rendered.
  closeFolderEl(id) {
    const fe = this._folderEls.get(id);
    this._folderEls.delete(id);
    if (!fe || !fe.el.parentNode || fe.el.classList.contains("folio-closing")) { fe?.el.remove(); return; }
    const el = fe.el;
    el.classList.add("folio-closing");
    el.style.overflow = "hidden";
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Same timing as the closing row inside it (0.18 s ease), so the two shrink together.
    if (el.animate && !reduce) {
      const h = this._foldH?.get(id) || el.getBoundingClientRect().height;
      el.animate(
        [{ height: h + "px", opacity: 1 }, { height: "0px", opacity: 0 }],
        { duration: 180, easing: "ease", fill: "forwards" }  // hold the final frame until it's removed
      );
    }
    setTimeout(() => { el.remove(); this.renderTabs(); }, reduce ? 0 : 190);
  },

  // Tab Islands (2026-11-27, Sammy: "let's do it"; Settings > Tab Management, folio.tabs.islands).
  // A link opened in a new tab joins the page it came from in a folder named after that site: the page's folder if it
  // has one, or a new one with both. It is a normal Folio folder: rename it, collapse it, delete it.
  islandFor(tab) {
    if (!Services.prefs.getBoolPref("folio.tabs.islands", false)) return;
    const op = tab.openerTab;
    if (!op || op === tab || op.closing || op.folioPlaceholder || op.pinned || !op.parentNode) return;
    if (this.tabSpace(op) !== this.tabSpace(tab)) return;
    const uri = op.linkedBrowser?.currentURI;
    if (!uri || !/^https?$/.test(uri.scheme)) return;
    const have = this.tabFolder(op);
    if (have && this.folders().some(f => f.id === have)) { this.setTabFolder(tab, have); return; }
    const id = "f" + Date.now().toString(36);
    const name = (this.hostOf(uri.spec) || "Island").replace(/^www\./, "");
    this.setFolders([...this.folders(), { id, name, spaceId: this.tabSpace(op), open: true, island: true, color: this.nextIslandColor(this.tabSpace(op)) }]);
    this.setTabFolder(op, id);
    this.setTabFolder(tab, id);
  },

  newFolderFrom(a, b) {
    const cur = this.currentSpaceId();
    const folders = this.folders();
    const id = "f" + Date.now().toString(36);
    const count = folders.filter(f => f.spaceId === cur).length + 1;
    this.setFolders([...folders, { id, name: "Folder " + count, spaceId: cur, open: true }]);
    this.setTabFolder(a, id);
    this.setTabFolder(b, id);
    this.pruneFolders();
  },

  moveToFolder(tab, folderId) {
    if (this.tabFolder(tab) === folderId) return;
    this.setTabFolder(tab, folderId);
    if (folderId) {
      this.setFolders(this.folders().map(f => f.id === folderId ? { ...f, open: true } : f));
    }
    this.pruneFolders();
  },

  // A folder with no tabs left goes away.
  pruneFolders() {
    // Folders are shared by every window, so a folder counts as alive if a tab in ANY browser window holds it (2026-12-15,
    // hunter C: a new or private window had none of them and wiped every folder). While any window is still loading or
    // restoring its tabs, nothing is pruned: its tabs aren't known yet.
    const wins = [...Services.wm.getEnumerator("navigator:browser")];
    if (wins.some(w => !w.gBrowser?.tabs || !w.gBrowserInit?.delayedStartupFinished)) return;
    const tabs = wins.flatMap(w => w.gBrowser.tabs);
    const all = this.folders();
    const live = all.filter(f => tabs.some(t => !t.folioPlaceholder && !t.closing && this.tabFolder(t) === f.id));
    if (live.length !== all.length) this.setFolders(live);
  },

  // A small menu at the pointer. Clicking anywhere else closes it.
  // A small menu at the pointer. It flips up (or left) when it wouldn't fit in the window.
  // Items: [label, action, { danger }]. Clicking anywhere else closes it.
  // Menus leave the way they came in: a quick fade and shrink toward where they opened (130 ms), then removed.
  // A closing menu takes no clicks and doesn't count as open (FolioPeek checks for open menus).
  closeMenu(menu) {
    if (!menu?.isConnected || menu.classList.contains("folio-menu-closing")) return;
    menu.classList.add("folio-menu-closing");
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { menu.remove(); return; }
    menu.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.95) translateY(-4px)" }],
      { duration: 130, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" }).finished.then(() => menu.remove(), () => menu.remove());
  },

  showMenu(x, y, items) {
    document.querySelector(".folio-menu")?.remove();
    // "-" between items draws a separator (leading, trailing and doubled ones are dropped).
    items = items.filter((it, i, a) => it !== "-" || (i > 0 && i < a.length - 1 && a[i - 1] !== "-"));
    const menu = this.el("div", { class: "folio-menu", style: `left:${x}px; top:${y}px` },
      ...items.map((it) => it === "-" ? this.el("div", { class: "folio-menu-sep" }) : this.el("button", {
        class: "folio-menu-item" + (it[2]?.danger ? " folio-menu-danger" : "") + (it[2]?.accent ? " folio-menu-accent" : ""),
        // Through the menu's own close(): closeMenu alone left its Escape/pointer listeners behind, which ate the next
        // Escape (2026-12-15, hunter C).
        onclick: () => { (menu._close || (() => this.closeMenu(menu)))(); it[1](); },
      }, ...(it[2]?.icon ? [this.el("span", { class: "folio-menu-icon", style: `--icon:url("chrome://${it[2].icon}")` })] : []), it[0])));
    document.documentElement.append(menu);
    // Unscaled size (the open animation starts at ~0.95 scale: measuring the rect flipped too little, 2026-12-15, hunter C).
    const r = { width: menu.offsetWidth, height: menu.offsetHeight };
    const pad = 8;
    let top = y, left = x, originY = "top", originX = "left";
    if (y + r.height > window.innerHeight - pad) { top = Math.max(pad, y - r.height); originY = "bottom"; }
    if (x + r.width > window.innerWidth - pad) { left = Math.max(pad, x - r.width); originX = "right"; }
    menu.style.top = top + "px";
    menu.style.left = left + "px";
    menu.style.transformOrigin = originY + " " + originX;
    const close = () => { this.closeMenu(menu); window.removeEventListener("pointerdown", off, true); window.removeEventListener("keydown", esc, true); };
    menu._close = close;
    const off = (e) => { if (!menu.contains(e.target)) close(); };
    const back = document.activeElement;
    const esc = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); if (back?.isConnected) back.focus(); return; }
      // Arrow keys walk the items (keyboard use: the menu opens with its first item focused).
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const items = [...menu.querySelectorAll(".folio-menu-item")];
        const i = items.indexOf(document.activeElement);
        const n = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
        items[n]?.focus();
        e.preventDefault(); e.stopPropagation();
      }
    };
    menu.querySelector(".folio-menu-item")?.focus({ focusVisible: false });
    setTimeout(() => { window.addEventListener("pointerdown", off, true); window.addEventListener("keydown", esc, true); }, 0);
  },

  // Adds the tab's page to Essentials (its color and icon read now; the tab stays open), or removes its site.
  async toggleEssentialFromTab(tab) {
    const url = tab.linkedBrowser?.currentURI?.spec;
    if (!url) return;
    const host = this.hostOf(url);
    if (this.isEssentialHost(host)) { this.toggleEssentialFor(url); return; }
    const color = await this.brandColor(tab.getAttribute("image"));
    const icon = (await this.iconDataUrl(tab.getAttribute("image"))) || (await this.placesIcon(url));
    if (this.isEssentialHost(host) || !tab.parentNode) return;
    this.toggleEssentialFor(url, color, icon);
  },

  tabMenu(tab, row, x, y) {
    const url = tab.linkedBrowser?.currentURI?.spec || "";
    const ess = this.isEssentialHost(this.hostOf(url));
    const inFolder = !!this.tabFolder(tab) && this.folders().some(f => f.id === this.tabFolder(tab));
    const items = [];
    // The basics Firefox's tab menu had (Folio's menu replaced it).
    items.push(["Reload", () => gBrowser.reloadTab(tab)]);
    items.push(["Duplicate", () => { gBrowser.selectedTab = gBrowser.duplicateTab(tab); }]);
    if (/^https?:/.test(url)) items.push(["Copy link", () => {
      Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(url);
      window.FolioToast?.show("Copied link!");
    }]);
    if (tab.soundPlaying || tab.muted) items.push([tab.muted ? "Unmute tab" : "Mute tab", () => tab.toggleMuteAudio()]);
    items.push(["Rename tab", () => this.renameTabPrompt(tab, row)]);
    if (this.tabName(tab)) items.push(["Use page title", () => { this.setTabName(tab, ""); this.renderTabs(); }]);
    items.push("-");
    items.push([tab.pinned ? "Unpin tab" : "Pin tab", () => { tab.pinned ? gBrowser.unpinTab(tab) : gBrowser.pinTab(tab); this.renderTabs(); }]);
    items.push([ess ? "Remove from Essentials" : "Pin to Essentials", () => this.toggleEssentialFromTab(tab)]);
    if (inFolder) items.push(["Take out of folder", () => { this.moveToFolder(tab, ""); this.renderTabs(); }]);
    else items.push(["Move to new folder", () => { this.newFolderFrom(tab, tab); this.renderTabs(); }]);
    for (const sp of this.spaces().filter(sp => sp.id !== this.tabSpace(tab) && this.tabSpace(tab) !== this.SHARED))
      items.push(["Move to " + (sp.name || "space"), () => this.moveTabToSpace(tab, sp.id)]);
    // Space routing (folio-routing.js): this site always opens in a chosen space.
    if (window.FolioRouting && /^https?:/.test(url)) {
      const r = window.FolioRouting.routeFor(url);
      items.push([r ? "Edit route..." : "Add route...", () => window.FolioRouting.editor(tab, r)]);
      if (r) items.push(["Remove route", () => window.FolioRouting.setRoutes(window.FolioRouting.routes().filter(x => x !== r && !(x.value === r.value && x.match === r.match && x.space === r.space)))]);
      items.push(["Zen this page", () => { gBrowser.selectedTab = tab; window.FolioZen?.start(tab.linkedBrowser); }]);
    }
    // Split view (FolioSplit): layouts, swap, take out, close; or split this tab with the current one.
    const splitItems = window.FolioSplit?.menuItems(tab) || [];
    if (splitItems.length) { items.push("-"); items.push(...splitItems); items.push("-"); }
    if (/^https?:/.test(url)) {
      items.push(["Share...", () => window.FolioShare?.open(tab)]);
      items.push(["Copy link as Markdown", () => { gBrowser.selectedTab = tab; window.FolioActions?.copyURL(true); }]);
    }
    items.push("-");
    if (window.FolioTabs) items.push([window.FolioTabs.keepsAwake(tab) ? "Let this tab sleep" : "Keep this tab awake", () => window.FolioTabs.setKeepAwake(tab, !window.FolioTabs.keepsAwake(tab))]);
    if (window.FolioTabs && !window.FolioTabs.isHibernated(tab) && !tab.selected) items.push(["Hibernate tab", () => { window.FolioTabs.hibernate(tab, true); this.renderTabs(); }]);
    if (window.FolioTabs && gBrowser.tabs.length > 1) items.push(["Hibernate other tabs", () => { window.FolioTabs.hibernateOthers(tab); this.renderTabs(); }]);
    items.push("-");
    // Close other tabs: the other unpinned tabs of this space (shared tabs and Essentials stay), with Undo.
    const others = this.realTabs().filter(t => t !== tab && !t.pinned && !t.closing && this.tabSpace(t) === this.tabSpace(tab));
    if (others.length) items.push(["Close other tabs", () => {
      gBrowser.removeTabs(others, { animate: true });
      const n = others.length;
      window.FolioToast?.show(n === 1 ? "Tab closed!" : `${n} tabs closed!`, {
        timeout: 5000,
        action: { label: "Undo", run: () => { for (let i = 0; i < n; i++) { try { SessionStore.undoCloseTab(window, 0); } catch (e) { break; } } } },
      });
    }]);
    items.push(["Close tab", () => this.closeTabSafely(tab)]);
    this.showMenu(x, y, items);
  },

  // Inline rename: the row's title turns into a text field. Enter or clicking away saves, Escape cancels,
  // an empty name goes back to the page title.
  renameTabPrompt(tab, row) {
    row = row && row.isConnected ? row : [...document.querySelectorAll(".folio-side-tab")].find(r => this._rowTabs?.get(r) === tab);
    const title = row?.querySelector(".folio-side-tab-title");
    if (!title) return;
    const input = this.el("input", { class: "folio-tab-input", type: "text", value: this.tabName(tab) || tab.label || "" });
    input.setAttribute("placeholder", tab.label || "");
    let finished = false;
    const done = (save) => {
      if (finished) return;
      finished = true;
      if (save) this.setTabName(tab, input.value === tab.label ? "" : input.value);
      input.replaceWith(title);
      this.updateRow(row, tab);
    };
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") done(true);
      if (e.key === "Escape") done(false);
    });
    for (const ev of ["click", "mousedown", "dblclick", "auxclick"]) input.addEventListener(ev, (e) => e.stopPropagation());
    input.addEventListener("blur", () => done(true));
    title.replaceWith(input);
    input.focus(); input.select();
  },

  startRename() {
    const s = this.spaces().find(x => x.id === this.currentSpaceId());
    if (s) this.renameSpacePrompt(s);
  },

  // Deletes a space and the tabs in it. Its folders go too; Essentials stay.
  deleteSpace(id) {
    const list = this.spaces();
    if (list.length <= 1) return;
    const others = list.filter(s => s.id !== id);
    const gone = list.find(s => s.id === id);
    if (this.currentSpaceId() === id) this.switchSpace(others[0].id);
    // The space goes FIRST, then its tabs close through Firefox's own removeTab (2026-12-15, hunter A): Folio's removeTab
    // keeps a space's last tab alive ("your only tab stays open"), which left one hidden ghost tab per deleted space.
    this.setSpaces(others);
    for (const t of gBrowser.tabs.filter(t => !t.closing && this.tabSpace(t) === id)) {
      if (this._origRemoveTab) this._origRemoveTab.call(gBrowser, t, { animate: false }); else gBrowser.removeTab(t);
    }
    this.gcWallpapers([gone?.wallpaper]);
    window.FolioContainers?.release(id);
    this.setFolders(this.folders().filter(f => f.spaceId !== id));
    this._spaceSig = null;
    this.renderSpaces();
    this.renderTabs();
  },

  // A tab whose space no longer exists is open but in no list, so nobody can see it (2026-12-22, found by the robots: a crash
  // between deleting a space and the next session save; a space removed by sync does the same). It moves to the first space.
  rescueTabs() {
    if (typeof gBrowser == "undefined" || document.documentElement.hasAttribute("folio-little")) return 0;
    const ids = new Set(this.spaces().map(s => s.id)), home = this.spaces()[0].id;
    let n = 0;
    for (const t of gBrowser.tabs) {
      if (t.folioPlaceholder || t.closing) continue;
      const sp = this.tabSpace(t);
      if (sp === this.SHARED || ids.has(sp)) continue;
      this.setTabSpace(t, home); n++;
    }
    if (n) { this._spaceSig = null; this.renderSpaces(); this.renderTabs(); }
    return n;
  },

  // Drag a tab: see FolioTabDrag.
  attachDrag(row, tab) {
    row.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest(".folio-side-tab-close, .folio-side-tab-audio, input")) return;
      FolioTabDrag.arm(row, tab, e);
    });
  },

  rowFor(tab) {
    let row = this._rows.get(tab);
    if (!row) { row = this.makeRow(tab); this._rows.set(tab, row); }
    return row;
  },

  renderTabs() {
    const list = document.getElementById("folio-sidebar-tabs");
    if (!list || typeof gBrowser == "undefined") return;
    if (this._drag) { this._pendingRender = true; return; }
    if (this._holdRender) return; // a split is being put together (FolioSplit.tween renders once, at the end)
    // Restoring the last session: Firefox creates the tabs first and hands them their saved space only afterwards, so for a
    // moment every restored tab looked like it was in the current space (Sammy, 2026-11-27: "I see that space's old tabs for
    // a split second, then my tabs"). Draw nothing until the window is restored, then draw once and fade the list in.
    if (this._holdRestore) { this._pendingRestoreRender = true; return; }
    this._rows = this._rows || new Map();
    this._folderEls = this._folderEls || new Map();
    this.applySpaces();
    this.renderSpaces();
    this.pruneFolders();
    // Heights before this render changes anything: a folder that closes starts from its real height,
    // not from the already-shrinking row.
    this._foldH = new Map([...(this._folderEls || new Map()).entries()].map(([id, fe]) => [id, fe.el.getBoundingClientRect().height]));

    // Essentials grid: rebuilt only when the saved list changes.
    const entries = this.essEntries();
    const key = JSON.stringify(entries);
    if (this._essKey !== key) {
      this._essKey = key;
      list.querySelector(".folio-ess-grid")?.remove();
      if (entries.length) {
        const grid = document.createElementNS(this.HTML_NS, "div");
        grid.className = "folio-ess-grid" + (entries.length > 6 ? " folio-ess-compact" : "");
        for (const entry of entries) {
          const tab = gBrowser.tabs.find(t => this.tabHost(t) === this.hostOf(entry.url));
          grid.append(this.essentialTile(entry, tab));
        }
        list.prepend(grid);
      }
    }
    // The space's name sits right under the Essentials (Zen's layout).
    const spaceName = document.getElementById("folio-space-name");
    if (spaceName) {
      const grid = list.querySelector(":scope > .folio-ess-grid");
      if (grid ? grid.nextElementSibling !== spaceName : list.firstElementChild !== spaceName) { if (grid) grid.after(spaceName); else list.prepend(spaceName); }
    }
    this.updateEssBadges(list, entries);

    // Rows of tabs that closed animate out, in place.
    for (const [tab, row] of [...this._rows]) {
      if (!gBrowser.tabs.includes(tab) || tab.closing) {
        this._rows.delete(tab);
        if (!row.classList.contains("folio-closing")) {
          row.classList.add("folio-closing");
          setTimeout(() => row.remove(), 220);
        }
      }
    }

    // The layout (rows, folders, order) changes only when its structure changes. Titles and icons
    // update in place, so rows never move under the pointer for a title change.
    const cur = this.currentSpaceId();
    const tabs = this.liveTabs(cur);
    const folders = this.folders().filter(f => f.spaceId === cur);
    const items = [];
    const seen = new Set();
    for (const tab of tabs) {
      const fid = this.tabFolder(tab);
      const f = folders.find(x => x.id === fid);
      if (f) { if (!seen.has(f.id)) { seen.add(f.id); items.push({ type: "folder", folder: f }); } }
      else if (tab.splitview && tab.splitview.tabs?.length > 1) {
        // Split view, Zen-style (2026-11-26): the split's tabs share ONE row, a segment each.
        const sv = tab.splitview;
        if (!seen.has(sv)) { seen.add(sv); items.push({ type: "split", sv, tabs: [...sv.tabs].filter(t => tabs.includes(t)) }); }
      }
      else items.push({ type: "row", tab });
    }
    for (const f of folders) if (!seen.has(f.id)) items.push({ type: "folder", folder: f });
    const sig = cur + "|" + items.map(i => i.type === "row"
      ? "r" + this.tabKey(i.tab)
      : i.type === "split" ? "s" + i.tabs.map(t => this.tabKey(t)).join(",")
      : "f" + i.folder.id + i.folder.name + tabs.filter(t => this.tabFolder(t) === i.folder.id).map(t => this.tabKey(t) + (t.splitview?.tabs?.length > 1 ? "s" + t.splitview.splitViewId : "")).join(",")
    ).join("|");
    // Folders that are gone animate out first (they stay in place until then).
    const liveIds = new Set(items.filter(i => i.type === "folder").map(i => i.folder.id));
    for (const id of [...this._folderEls.keys()]) if (!liveIds.has(id)) this.closeFolderEl(id);
    // While a closing row or folder is still animating, keep the layout as it is: rebuilding a folder
    // would pull the row out of it mid-animation. The re-render after the close applies the new layout.
    if (sig !== this._layoutSig && !list.querySelector(".folio-closing")) {
      this._flipWas = this._layoutSpace === cur ? FolioRowMotion.before(list) : null;
      this._layoutSig = sig; this._layoutSpace = cur;
      for (const row of this._rows.values()) if (!row.classList.contains("folio-closing")) row.remove();
      for (const fe of this._folderEls.values()) fe.el.remove();
      for (const b of list.querySelectorAll(".folio-split-row")) b.remove();
      const splitBox = (sv, svTabs) => {
        this._splitRows ??= new WeakMap();
        let box = this._splitRows.get(sv);
        if (!box) { box = document.createXULElement("hbox"); box.className = "folio-split-row"; this._splitRows.set(sv, box); }
        box.replaceChildren(...svTabs.map(t => this.rowFor(t)));
        return box;
      };
      for (const item of items) {
        if (item.type === "row") {
          list.append(this.rowFor(item.tab));
        } else if (item.type === "split") {
          list.append(splitBox(item.sv, item.tabs));
        } else {
          const fe = this.folderEl(item.folder);
          const members = tabs.filter(t => this.tabFolder(t) === item.folder.id);
          fe.count.setAttribute("value", String(members.length));
          if (item.folder.island) this.fillIsland(fe, members);
          // A split inside a folder shares one row there too.
          const done = new Set();
          fe.inner.replaceChildren(...members.flatMap(t => {
            const sv = t.splitview, mates = sv?.tabs?.length > 1 ? [...sv.tabs].filter(x => members.includes(x)) : [];
            if (mates.length < 2) return [this.rowFor(t)];
            if (done.has(sv)) return [];
            done.add(sv);
            return [splitBox(sv, mates)];
          }));
          list.append(fe.el);
        }
      }
    }
    // Open/closed state is synced on every render (it animates; it doesn't rebuild the folder).
    for (const item of items) if (item.type === "folder") this.folderEl(item.folder);
    FolioTabDrag.land();
    if (this._flipWas) { FolioRowMotion.after(list, this._flipWas, this._flyFrom); this._flipWas = null; this._flyFrom = null; }
    for (const tab of tabs) this.updateRow(this.rowFor(tab), tab);
  },
  // Engines Folio adds by policy (policies.json) get no icon from Firefox: Brave, the No AI variants, Mojeek, Kagi, and
  // Startpage/Ecosia/Qwant where Firefox doesn't ship them for the region. Each gets the icon the welcome tour ships.
  ENGINE_ICONS: {
    "Brave Search": "chrome://browser/content/folio-welcome/brave.png",
    "DuckDuckGo No AI": "chrome://browser/content/folio-welcome/engines/duckduckgo.svg",
    "Google No AI": "chrome://browser/content/folio-welcome/engines/google.png",
    "Mojeek": "chrome://browser/content/folio-welcome/engines/mojeek.png",
    "Kagi": "chrome://browser/content/folio-welcome/engines/kagi.png",
    "Startpage": "chrome://browser/content/folio-welcome/engines/startpage.svg",
    "Ecosia": "chrome://browser/content/folio-welcome/engines/ecosia.svg",
    "Qwant": "chrome://browser/content/folio-welcome/engines/qwant.svg",
  },
  async ensureStartEngine() {
    const P = Services.prefs;
    if (P.getBoolPref("folio.search.startSet", false)) return;
    // Old profiles: the policy already applied Brave once and stored it (or the user has since picked another).
    if (P.prefHasUserValue("browser.policies.runOncePerModification.setDefaultSearchEngine")) {
      P.setBoolPref("folio.search.startSet", true);
      return;
    }
    try {
      const S = ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService;
      await S.init();
      if (P.getBoolPref("folio.search.startSet", false)) return; // the tour picked while we waited
      const brave = S.getEngineByName("Brave Search");
      if (brave) { await S.setDefault(brave, S.CHANGE_REASON.USER); try { await S.moveEngine(brave, 0); } catch (e) {} }
      P.setBoolPref("folio.search.startSet", true);
    } catch (e) {}
  },

  async ensureBraveIcon() {
    // The engine store caches each engine's icon (including "no icon") until the engine changes, and the
    // idle switcher reads it once at startup. So after the icons are in place, drop the cache and refresh the
    // switcher, on every start (a profile that already has the icon also needs the refresh).
    const names = Object.keys(this.ENGINE_ICONS);
    const refresh = () => {
      try {
        for (const n of names) gURLBar?.controller?.engineStore?.getEngineByName?.(n)?.invalidateIcon?.();
        gURLBar?.searchModeSwitcher?.updateSearchIcon();
      } catch (e) {}
    };
    try {
      const S = ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService;
      for (const engine of await S.getVisibleEngines()) {
        const src = this.ENGINE_ICONS[engine.name];
        // Only our policy engines: a built-in Startpage/Ecosia/Qwant keeps Firefox's own icon.
        if (!src || !String(engine._loadPath || "").startsWith("[policy]")) continue;
        try {
          // Google No AI wears the exact icon of Firefox's own Google engine, so the two match in the address bar
          // (Sammy, 2026-11-26). Done once per profile (folio.engines.googleMatch).
          if (engine.name === "Google No AI" && !Services.prefs.getBoolPref("folio.engines.googleMatch", false)) {
            const g = await S.getEngineByName("Google");
            const gu = g && await g.getIconURL(32);
            if (gu) {
              const gb = await (await fetch(gu)).blob();
              if (/^image\//.test(gb.type)) {
                const gd = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(gb); });
                await engine._setIcon(gd, { override: true });
                Services.prefs.setBoolPref("folio.engines.googleMatch", true);
                continue;
              }
            }
          }
          // Keep a local icon (data: or chrome:). A remote icon can fail offline and leave a blank.
          const cur = await engine.getIconURL(16);
          if (cur && /^(data|chrome):/.test(cur)) continue;
          // The search service refuses chrome: icon URLs ("URL scheme chrome is not allowed"), so hand it the
          // shipped file as a data: URL.
          const blob = await (await fetch(src)).blob();
          const dataUrl = await new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(r.result);
            r.onerror = rej;
            r.readAsDataURL(blob);
          });
          await engine._setIcon(dataUrl);
        } catch (e) { console.warn("Folio: icon not set for " + engine.name + ":", e); }
      }
    } catch (e) { console.warn("Folio: engine icons not set:", e); }
    refresh();
    setTimeout(refresh, 1500);
  },


  // This script loads before browser.js creates gBrowser, so wait for it.
  init() {
    if (typeof gBrowser == "undefined" || !gBrowser?.tabContainer) {
      setTimeout(() => this.init(), 100);
      return;
    }
    const set = document.getElementById("mainCommandSet") || document.documentElement;
    if (!document.getElementById("Folio:ToggleSidebar")) {
      const cmd = document.createXULElement("command");
      cmd.id = "Folio:ToggleSidebar";
      cmd.addEventListener("command", () => FolioSidebar.toggle());
      set.append(cmd);
    }
    // Space shortcuts (Zen's): next / previous (wrapping), go to space N, create a space.
    const mkCmd = (id, fn) => {
      if (document.getElementById(id)) return;
      const c = document.createXULElement("command");
      c.id = id;
      c.addEventListener("command", fn);
      set.append(c);
    };
    mkCmd("Folio:SpaceNext", () => FolioSidebar.switchSpaceBy(1));
    mkCmd("Folio:SpacePrev", () => FolioSidebar.switchSpaceBy(-1));
    for (let n = 1; n <= 10; n++) mkCmd("Folio:Space" + n, () => FolioSidebar.switchSpaceNumber(n));
    mkCmd("Folio:NewSpace", () => FolioSidebar.openSpaceCreation());
    // Current space from the keyboard (2026-12-16): rename, icon, color, delete (second press within 3 s confirms).
    const curSpace = () => FolioSidebar.spaces().find(x => x.id === FolioSidebar.currentSpaceId());
    const curBtn = () => document.querySelector(`.folio-space[folio-space-id="${FolioSidebar.currentSpaceId()}"]`) || document.getElementById("folio-spaces");
    mkCmd("Folio:RenameSpace", () => FolioSidebar.startRename());
    mkCmd("Folio:SpaceIcon", () => { const s = curSpace(); if (s) FolioSidebar.spaceIconPicker(s, curBtn()); });
    mkCmd("Folio:SpaceColor", () => { const s = curSpace(), r = curBtn()?.getBoundingClientRect(); if (s && r) FolioSidebar.colorPopover(s, r.left, r.top); });
    mkCmd("Folio:DeleteSpace", () => {
      const s = curSpace(); if (!s) return;
      if (FolioSidebar.spaces().length <= 1) { window.FolioToast?.show("You can't delete your only space."); return; }
      const now = Date.now();
      if (FolioSidebar._delArm?.id === s.id && now - FolioSidebar._delArm.at < 3000) { FolioSidebar._delArm = null; FolioSidebar.deleteSpace(s.id); window.FolioToast?.show(`Space "${s.name}" deleted.`); return; }
      FolioSidebar._delArm = { id: s.id, at: now };
      let k = "Ctrl+Alt+Shift+D";
      try {
        const el = document.getElementById("key_folioDeleteSpace");
        const { ShortcutUtils } = ChromeUtils.importESModule("resource://gre/modules/ShortcutUtils.sys.mjs");
        if (el) k = ShortcutUtils.prettifyShortcut(el) || k;
      } catch (e) {}
      window.FolioToast?.show(["Press ", { key: k }, ` again to delete "${s.name}" and its tabs`], { timeout: 3000 });
    });
    mkCmd("Folio:CommandBar", () => window.FolioCommand?.open());
    // Publish the current colors (wallpaper palette or space color) for the settings page; one debounced watcher.
    const publishUi = () => {
      const r = document.documentElement;
      const accent = r.style.getPropertyValue("--folio-accent").trim();
      const base = r.hasAttribute("folio-wallpaper") ? r.style.getPropertyValue("--folio-sidebar-bg").trim() : "";
      const json = JSON.stringify({ accent, base });
      if (Services.prefs.getStringPref("folio.ui.palette", "") !== json) Services.prefs.setStringPref("folio.ui.palette", json);
    };
    let uiTimer = null;
    new MutationObserver(() => { clearTimeout(uiTimer); uiTimer = setTimeout(publishUi, 120); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ["style", "folio-wallpaper"] });
    publishUi();
    this.setupIcons();
    this.migrateSpaceThemes();
    this.apply();
    this.setupResizer();
    // The sidebar key is "reserved": the browser handles it first, so it never waits for a busy web page to answer
    // (that wait was the pause you felt) and no site can swallow it. Kept true even if the key is changed later.
    const keepReserved = () => {
      for (const k of document.querySelectorAll('key[command="Folio:ToggleSidebar"], key[id^="key_folio"]')) {
        if (k.getAttribute("reserved") !== "true") k.setAttribute("reserved", "true");
      }
    };
    this.keepKeysReserved = keepReserved;
    keepReserved();
    new MutationObserver(keepReserved).observe(document.getElementById("mainKeyset") || document.documentElement, {
      subtree: true, childList: true, attributes: true, attributeFilter: ["command", "key", "modifiers", "keycode"],
    });
    // Bottom buttons. Inline oncommand attributes don't run in browser chrome (CSP blocks them),
    // so the handlers are attached here, by id.
    // Settings opens a small menu above the button: Folio's own settings, or Firefox's.
    // The gear opens Folio's settings, straight away (2026-11-27, Sammy: "no Firefox"). Every click opens a new
    // settings tab: reusing an existing one selected a tab in another space, which the sidebar doesn't show (2026-11-27).
    document.getElementById("folio-side-settings")?.addEventListener("command", () => {
      openTrustedLinkIn("about:folio", "tab");
    });
    // The ≡ button: Folio's own menu with icons (Zen's second bottom icon). Firefox's full menu stays one click away.
    const ffMenu = document.getElementById("PanelUI-menu-button");
    ffMenu?.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || e.altKey) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const r = ffMenu.getBoundingClientRect();
      // Top bar button: open below it; sidebar-bottom button: above it (showMenu flips/clamps the rest). 2026-12-15, hunter C.
      this.openMainMenu(r.left, r.top < window.innerHeight / 2 ? r.bottom + 4 : r.top - 4);
    }, true);
    // Keyboard too (Enter / Space on the focused button opened Firefox's own menu, hunter B 2026-12-15).
    ffMenu?.addEventListener("keypress", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault(); e.stopImmediatePropagation();
      const r = ffMenu.getBoundingClientRect();
      this.openMainMenu(r.left, r.top < window.innerHeight / 2 ? r.bottom + 4 : r.top - 4);
      requestAnimationFrame(() => document.querySelector(".folio-menu .folio-menu-item")?.focus());
    }, true);
    // The floating sidebar (peek) gets its own ≡ at the end of its bottom row (2026-11-26): there the real one stays in
    // the top bar, so the row looked like it was missing a button.
    const bottomRow = document.getElementById("folio-sidebar-bottom");
    if (bottomRow && !document.getElementById("folio-side-menu")) {
      const proxy = document.createXULElement("toolbarbutton");
      proxy.id = "folio-side-menu";
      proxy.className = "folio-side-button";
      proxy.setAttribute("tooltiptext", "Menu");
      proxy.addEventListener("command", () => { const rr = proxy.getBoundingClientRect(); this.openMainMenu(rr.left, rr.top - 4); });
      bottomRow.append(proxy);
    }
    // 2026-12-02 (Sammy): with the sidebar hidden or collapsed, the button opened the downloads list inside the
    // invisible sidebar and looked dead. Then it opens Firefox's downloads popup, anchored under this button.
    document.getElementById("folio-side-downloads")?.addEventListener("command", (e) => {
      if (this.sidebarShowsViews()) { this.toggleView("downloads"); return; }
      this.downloadsPopup(e.currentTarget);
    });
    // Downloads is a real toolbar widget (Sammy, 2026-11-28: "every UI can be moved"): drag it anywhere, Folio keeps
    // the spot (browser.uiCustomization.state). Its default place is right after the Sound button.
    try {
      const { CustomizableUI } = ChromeUtils.importESModule("moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs");
      const ID = "folio-side-downloads";
      if (!CustomizableUI.getWidget(ID)?.provider || CustomizableUI.getWidget(ID).provider === CustomizableUI.PROVIDER_XUL) {
        CustomizableUI.createWidget({
          id: ID, type: "custom", defaultArea: CustomizableUI.AREA_NAVBAR, removable: true,
          label: "Downloads", tooltiptext: "Downloads",
          onBuild: (doc) => {
            let el = doc.getElementById(ID);
            if (!el) { el = doc.createXULElement("toolbarbutton"); el.id = ID; el.setAttribute("data-folio-icon", "download"); }
            el.classList.add("folio-side-button", "toolbarbutton-1", "chromeclass-toolbar-additional");
            el.setAttribute("label", "Downloads");
            return el;
          },
        });
      }
      // Folio's own top-row buttons go FIRST in the saved layout, before any extension button (2026-11-28): extension
      // buttons are built late, and Firefox's toolbar builder lost the Sound button placed after them (and after the
      // Extensions button, which lives in the address bar). On-screen order is CSS, so this never changes the look.
      // Runs once per window after startup; nothing moves while the toolbar builds or when the user pins.
      setTimeout(() => {
        try {
          const core = ["folio-side-downloads", "sidebar-button", "back-button", "forward-button", "stop-reload-button"];
          const ids = CustomizableUI.getWidgetIdsInArea(CustomizableUI.AREA_NAVBAR);
          const ok = core.filter(c => ids.includes(c)).every((c, i) => ids.indexOf(c) === i);
          if (!ok) for (const c of core.slice().reverse()) {
            const p = CustomizableUI.getPlacementOfWidget(c);
            if (p && p.area === CustomizableUI.AREA_NAVBAR) CustomizableUI.moveWidgetWithinArea(c, 0);
          }
          // A button that is in the layout but was never built (the Sound button, at every start in Sammy's profile):
          // re-add it at the same place, which builds it.
          for (const c of core) {
            const p = CustomizableUI.getPlacementOfWidget(c);
            if (p && p.area === CustomizableUI.AREA_NAVBAR && !document.getElementById(c)) {
              CustomizableUI.removeWidgetFromArea(c);
              CustomizableUI.addWidgetToArea(c, CustomizableUI.AREA_NAVBAR, p.position);
            }
          }
          // Pinned extensions (Firefox appends them after the Extensions button): just before the address bar.
          const now = CustomizableUI.getWidgetIdsInArea(CustomizableUI.AREA_NAVBAR), u = now.indexOf("urlbar-container");
          for (const wid of now.slice(u + 1)) {
            if (wid !== "unified-extensions-button") CustomizableUI.moveWidgetWithinArea(wid, CustomizableUI.getPlacementOfWidget("urlbar-container").position);
          }
        } catch (e) { console.warn("Folio toolbar order:", e); }
      }, 0);
      // PINNED extensions are built even later (when each extension starts) and were lost the same way: any extension
      // button placed in the toolbar but missing on screen is re-added at its place. Checked as extensions finish loading.
      const healPins = () => {
        try {
          for (const wid of CustomizableUI.getWidgetIdsInArea(CustomizableUI.AREA_NAVBAR)) {
            if (!/-browser-action$/.test(wid) || document.getElementById(wid)) continue;
            const w = CustomizableUI.getWidget(wid);
            if (!w || w.provider !== CustomizableUI.PROVIDER_API) continue; // its extension isn't running (yet)
            const p = CustomizableUI.getPlacementOfWidget(wid);
            CustomizableUI.removeWidgetFromArea(wid);
            CustomizableUI.addWidgetToArea(wid, CustomizableUI.AREA_NAVBAR, p.position);
          }
          // At most 2 pinned (Sammy, 2026-11-28): extra ones go back to the Extensions panel, still one click away.
          const pins = CustomizableUI.getWidgetIdsInArea(CustomizableUI.AREA_NAVBAR).filter(w => /-browser-action$/.test(w));
          for (const wid of pins.slice(2)) CustomizableUI.addWidgetToArea(wid, "unified-extensions-area");
        } catch (e) { console.warn("Folio pinned extensions:", e); }
      };
      for (const ms of [3000, 8000, 15000]) setTimeout(healPins, ms);
      if (!CustomizableUI.getPlacementOfWidget(ID)) {
        const snd = CustomizableUI.getPlacementOfWidget("sidebar-button");
        CustomizableUI.addWidgetToArea(ID, CustomizableUI.AREA_NAVBAR, snd ? snd.position + 1 : 0);
      }
    } catch (e) { console.warn("Folio downloads widget:", e); }
    document.getElementById("folio-side-history")?.addEventListener("command", () => this.toggleView("history"));
    this._rowTabs = new WeakMap();
    this._rows = new Map();
    this._folderEls = new Map();
    // A new tab joins the current space; a selected tab remembers when it was last used.
    gBrowser.tabContainer.addEventListener("TabOpen", (e) => { if (!e.target.folioSpace) this.setTabSpace(e.target, this.currentSpaceId()); });
    // Ctrl+T / the + button follow where you are (2026-12-17, Discord suzumio + Sammy): on a tab inside a folder, the new
    // tab opens in that folder; on a tab outside any folder, it opens outside. Links and other tab openings are untouched.
    if (window.BrowserCommands?.openTab && !BrowserCommands.openTab.folioWrapped) {
      const orig = BrowserCommands.openTab;
      BrowserCommands.openTab = function (...args) {
        const sel = gBrowser.selectedTab;
        const fid = sel && FolioSidebar.tabFolder(sel);
        FolioSidebar._newTabFolder = fid && FolioSidebar.folders().some(f => f.id === fid) ? fid : "";
        try { return orig.apply(this, args); } finally { FolioSidebar._newTabFolder = ""; }
      };
      BrowserCommands.openTab.folioWrapped = true;
    }
    gBrowser.tabContainer.addEventListener("TabOpen", (e) => {
      if (this._newTabFolder) { this.moveToFolder(e.target, this._newTabFolder); this.renderTabs?.(); }
    });
    // Tab Islands (before the redraw listeners below, so the new row is drawn in its island straight away).
    gBrowser.tabContainer.addEventListener("TabOpen", (e) => this.islandFor(e.target));
    gBrowser.tabContainer.addEventListener("TabSelect", (e) => {
      const id = this.tabFolder(e.target);
      const f = id && this.folders().find(z => z.id === id && z.island && !z.open);
      if (f) { this.setFolders(this.folders().map(z => z.id === id ? { ...z, open: true } : z)); this.renderTabs(); }
    });
    gBrowser.tabContainer.addEventListener("TabSelect", (e) => { e.target.folioLast = Date.now(); });
    // Session restore (2026-11-26 bug: relaunching moved every tab into the current space): restored tabs are created
    // first (TabOpen above stamps the current space on them), and their saved values arrive just before SSTabRestoring.
    // Take the saved space and folder back then, so tabs come back where they were.
    gBrowser.tabContainer.addEventListener("SSTabRestoring", (e) => {
      const tab = e.target;
      let sp = "", fo = "";
      try { sp = SessionStore.getCustomTabValue(tab, "folioSpace"); } catch (err) {}
      try { fo = SessionStore.getCustomTabValue(tab, "folioFolder"); } catch (err) {}
      if (sp && (sp === this.SHARED || this.spaces().some(s => s.id === sp)) && sp !== tab.folioSpace) tab.folioSpace = sp;
      if (fo !== undefined) tab.folioFolder = fo || "";
      clearTimeout(this._restoreRender);
      this._restoreRender = setTimeout(() => this.renderTabs(), 50);
    });
    // 1.5 s: deleting a space closes its own tabs right after the list changes, and a restored tab gets its saved space late.
    const rescue = () => { clearTimeout(this._rescue); this._rescue = setTimeout(() => this.rescueTabs(), 1500); };
    Services.prefs.addObserver("folio.spaces", rescue);
    window.addEventListener("unload", () => { clearTimeout(this._rescue); Services.prefs.removeObserver("folio.spaces", rescue); }, { once: true });
    // Lazy restored tabs never fire SSTabRestoring until opened: redraw once the whole window is restored.
    window.addEventListener("SSWindowRestored", () => { clearTimeout(this._restoreRender); this._restoreRender = setTimeout(() => this.renderTabs(), 50); rescue(); });
    // The first window of a start that restores a session waits for it (with a 2.5 s safety limit), then shows the list once.
    {
      let firstWindow = true;
      for (const w of Services.wm.getEnumerator("navigator:browser")) if (w !== window) { firstWindow = false; break; }
      const startingUp = (Date.now() - Services.startup.getStartupInfo().process.getTime()) < 30000;
      const restoring = Services.prefs.getIntPref("browser.startup.page", 1) === 3 || Services.prefs.getBoolPref("browser.sessionstore.resume_session_once", false);
      if (firstWindow && startingUp && restoring) {
        this._holdRestore = true;
        const list = document.getElementById("folio-sidebar-tabs");
        list?.style.setProperty("opacity", "0");
        const release = () => {
          if (!this._holdRestore) return;
          this._holdRestore = false;
          clearTimeout(safety);
          this.renderTabs();
          if (list) {
            list.style.removeProperty("opacity");
            if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) list.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
          }
        };
        const safety = setTimeout(release, 2500);
        window.addEventListener("SSWindowRestored", () => setTimeout(release, 30), { once: true });
      }
    }
    // Tab list follows the browser's tabs.
    for (const ev of ["TabOpen", "TabClose", "TabSelect", "TabAttrModified", "TabMove"]) {
      gBrowser.tabContainer.addEventListener(ev, () => { FolioSidebar.syncEmpty(); FolioSidebar.renderTabs(); });
    }
    // Keep the selected tab visible in the list (2026-12-15, hunter A: with many tabs Ctrl+T / Ctrl+Tab landed off-screen).
    // After the redraw, and only when it's actually out of view ("nearest"), so clicking a visible row never jumps the list.
    for (const ev of ["TabSelect", "TabOpen"]) gBrowser.tabContainer.addEventListener(ev, () => requestAnimationFrame(() => {
      const row = FolioSidebar._rows?.get(gBrowser.selectedTab);
      if (row?.isConnected) row.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }));
    // A closing tab is still listed for its close animation: redraw once it's gone.
    gBrowser.tabContainer.addEventListener("TabClose", () => setTimeout(() => FolioSidebar.renderTabs(), 300));
    // Typing a URL while no tabs are open loads it into the hidden placeholder. When it leaves
    // about:blank it turns into a normal tab: it gets a row and the empty state goes away.
    // The address bar's zoom badge ("100%", Reset zoom level) never shows on Folio's new tab: CSS hides it while
    // the root carries folio-on-newtab.
    const syncNewtab = () => {
      const spec = gBrowser.selectedBrowser?.currentURI?.spec || "";
      document.documentElement.toggleAttribute("folio-on-newtab", /^about:(folio-newtab|newtab|home)([?#]|$)/.test(spec));
    };
    gBrowser.tabContainer.addEventListener("TabSelect", syncNewtab);
    syncNewtab();
    gBrowser.addTabsProgressListener({
      onLocationChange: (browser, webProgress, request, location) => {
        if (!webProgress.isTopLevel) return;
        if (browser === gBrowser.selectedBrowser) syncNewtab();
        // Firefox's own new tab / home (restored tabs, old links) is replaced by ours. In a private window
        // Firefox's private start page too: Folio's new tab shows a "Private" badge there, so every tab of
        // the window looks the same.
        if (/^about:(newtab|home)([?#]|$)/.test(location.spec) ||
            (/^about:privatebrowsing([?#]|$)/.test(location.spec) && PrivateBrowsingUtils.isWindowPrivate(window))) {

          try {
            browser.loadURI(Services.io.newURI("about:folio-newtab"), {
              triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
              loadFlags: Ci.nsIWebNavigation.LOAD_FLAGS_REPLACE_HISTORY,
            });
          } catch (e) { console.warn("Folio new tab redirect:", e); }
          return;
        }
        const tab = gBrowser.getTabForBrowser(browser);
        // Firefox's own blank pages don't count (the start tab finishes loading about:home after we
        // turn it into the placeholder at startup).
        if (tab?.folioPlaceholder && !/^about:(blank|home|newtab|folio-newtab)$/.test(location.spec)) {
          tab.folioPlaceholder = false;
          Services.prefs.setBoolPref("folio.emptyState", false);
          FolioSidebar.syncEmpty();
          FolioSidebar.renderTabs();
        }
      },
    });
    // Pref watchers of THIS window, removed when it closes (2026-12-04: they were never removed; a closed window could stay in memory through them).
    const watched = [];
    const watchPref = (p, f) => { Services.prefs.addObserver(p, f); watched.push([p, f]); };
    window.addEventListener("unload", () => { for (const [p, f] of watched) Services.prefs.removeObserver(p, f); }, { once: true });
    watchPref("folio.essentials", () => FolioSidebar.renderTabs());
    // The settings page changes these: apply them at once.
    watchPref("folio.sidebar.hidden", () => FolioSidebar.apply());
    watchPref("folio.tabs.style", () => FolioSidebar.apply());
    // Wallpaper theme: apply at startup and whenever the wallpaper changes.
    watchPref(FolioTheme.PREF, () => { FolioTheme.apply(); FolioSidebar.syncCurrentSpaceFromPrefs(); });
    watchPref(FolioTheme.OVERRIDES, () => FolioTheme.apply());
    watchPref("folio.wallpaper.", () => FolioTheme.applyGlass());
    watchPref("folio.seethrough.active", () => { FolioTheme.apply(); FolioSidebar.syncCurrentSpaceFromPrefs(); });
    FolioTheme.apply();
    window.FolioZoom?.ensureDefault();
    // (site theming is native now: FolioPages.sys.mjs starts from folio-window.js; the old FolioSkins bridge is gone)
    // Built-in ad blocker (native, in Firefox's network layer; off unless folio.blocker.enabled). Once per app.
    try { ChromeUtils.importESModule("resource:///modules/FolioBlocker.sys.mjs").FolioBlocker.init(); } catch (e) { console.warn("Folio blocker:", e); }
    watchPref("folio.sidebar.width", () => FolioSidebar.apply());
    watchPref("folio.sidebar.icons", () => { FolioSidebar.apply(); window.dispatchEvent(new Event("resize")); });
    watchPref("folio.sidebar.right", () => requestAnimationFrame(() => window.dispatchEvent(new Event("resize"))));
    // Search suggestions in the address bar start ON (the urlbar's own default is an opt-in). They go only to the
    // engine the user picked in the tour. Once: after that the user's choice in settings is respected.
    if (!Services.prefs.getBoolPref("folio.defaults.suggestionsOn", false)) {
      Services.prefs.setBoolPref("folio.defaults.suggestionsOn", true);
      Services.prefs.setBoolPref("browser.urlbar.suggest.searches", true);
    }
    // First keystroke in the address bar: warm the connection to the engine's suggestion server (see FolioBangs.prewarmSuggestions).
    // Not on focus: focusing is not typing, and nothing may reach the engine before the user types.
    gURLBar.inputField.addEventListener("input", () => ChromeUtils.importESModule("resource:///modules/FolioBangs.sys.mjs").prewarmSuggestions());
    this.buildEmptyState();
    this.applyAccent();
    this.mirrorUpdateBadge();
    if (!window.opener) this.ensureLinuxAppEntry();
    if (!window.opener) ChromeUtils.importESModule("resource:///modules/FolioSync.sys.mjs").FolioSync.init(); // Folio Sync (2026-12-18): starts once, idempotent
    // Only the first window shows the "updated" card, a moment after startup so it doesn't fight the session restore.
    // Waits for the session restore (drawing earlier lost the card while the window was still being rebuilt).
    const wn = { observe: () => { Services.obs.removeObserver(wn, "sessionstore-windows-restored");
      // Drawn into whichever window is in front THEN: the startup window can be replaced during the restore.
      setTimeout(() => Services.wm.getMostRecentWindow("navigator:browser")?.FolioSidebar?.showWhatsNew(false), 900); } };
    if (!window.opener) Services.obs.addObserver(wn, "sessionstore-windows-restored");
    // Double-click empty space in the sidebar: a new tab (rows and tiles keep their own clicks).
    // Fast clicks are counted by time, not by target: a run of clicks that starts on empty space opens
    // a tab on every second click, even when the new rows appear under the pointer. A run that starts
    // on a tab or tile doesn't open anything.
    const body = document.getElementById("folio-sidebar-body");
    const run = { n: 0, last: -1000, startsEmpty: false };
    body?.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      const onItem = !!e.target.closest(".folio-side-tab, .folio-ess-tile, .folio-view-head, .folio-dl-detail, .folio-folder");
      if (e.timeStamp - run.last > 450) { run.n = 0; run.startsEmpty = !onItem; }
      run.last = e.timeStamp;
      run.n++;
      if (run.startsEmpty && run.n % 2 === 0) gBrowser.selectedTab = gBrowser.addTrustedTab(Services.prefs.getStringPref("browser.newtab.url", "about:folio-newtab"));
    }, true);
    // Profiles that quit in the old "empty state" (a hidden blank tab): open a real new tab instead.
    if (Services.prefs.getBoolPref("folio.emptyState", false)) {
      Services.prefs.clearUserPref("folio.emptyState");
      for (const t2 of gBrowser.tabs) if (t2.folioPlaceholder) t2.folioPlaceholder = false;
      if (this.realTabs().length <= 1 && /^about:(home|newtab|blank)$/.test(gBrowser.selectedTab?.linkedBrowser?.currentURI?.spec || "about:blank")) {
        gBrowser.selectedTab.linkedBrowser.loadURI(Services.io.newURI(Services.prefs.getStringPref("browser.newtab.url", "about:folio-newtab")), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
      }
    }
    // The welcome tour's Brave Search choice: the policy's icon never reaches the search service, so the
    // address bar showed a generic magnifier. Give the engine the icon we ship, once it has none.
    this.ensureBraveIcon();
    // Brave Search as the starting default (2026-12-13). It used to be policies.json "Default", which the search
    // service treats as the app default and which raced the welcome tour on first start: on Windows the tour's
    // pick was lost and searches still went to Brave. Now Folio sets Brave ONCE for a brand-new profile, as a normal
    // choice, and never again. Profiles that got Brave from the old policy are left alone (their choice is stored).
    this.ensureStartEngine();
    // Firefox's own close paths (Ctrl+W, the File menu, tabs closed by removeTab) would close the window
    // when the last real tab goes. Route that case through the placeholder, so Folio stays open with its
    // Essentials and the empty state, whatever the close came from.
    const origClose = BrowserCommands.closeTabOrWindow;
    BrowserCommands.closeTabOrWindow = function (event) {
      const t = gBrowser.selectedTab;
      if (t && FolioSidebar.liveTabs(FolioSidebar.tabSpace(t)).length <= 1) { FolioSidebar.closeTabSafely(t); return; }
      return origClose.call(this, event);
    };
    const origRemove = gBrowser.removeTab;
    this._origRemoveTab = origRemove;
    gBrowser.removeTab = function (tab, opts) {
      if (tab && !tab.closing && FolioSidebar.liveTabs(FolioSidebar.tabSpace(tab)).length <= 1 && !window.closed) {
        return FolioSidebar.closeTabSafely(tab);
      }
      return origRemove.call(this, tab, opts);
    };
    for (const ev of ["TabOpen", "TabClose", "TabSelect", "TabAttrModified", "TabMove"]) {
      gBrowser.tabContainer.addEventListener(ev, () => setTimeout(() => FolioSidebar.markLastTab(), 0));
    }
    watchPref("folio.space.current", () => setTimeout(() => FolioSidebar.markLastTab(), 50));
    setTimeout(() => FolioSidebar.markLastTab(), 500);
    this.syncEmpty();
    this.renderTabs();
  },
};


// ---- Our own History and Downloads, shown INSIDE the sidebar (they replace the tab list) ----
// Real data: the Places database (history) and the Downloads list (downloads).
// Colors come from the --folio-* tokens (browser-shared.css), so the theme editor can change them.
FolioSidebar.HTML_NS = "http://www.w3.org/1999/xhtml";
FolioSidebar.SVG_NS = "http://www.w3.org/2000/svg";
FolioSidebar.current = null;
FolioSidebar.timer = null;

FolioSidebar.el = function (tag, props = {}, ...kids) {
  const node = document.createElementNS(this.HTML_NS, tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null) continue;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return node;
};

FolioSidebar.svgEl = function (tag, attrs = {}) {
  const node = document.createElementNS(this.SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};

// History / Downloads replace the tab list in the sidebar. Opening slides the view in from the right; closing slides it
// back out and eases the tab list in from the left (Folio's space-switch motion). Switching History <-> Downloads
// swaps straight across with the same slide-in. Anything else that closes a view (Create a Space) stays instant.
FolioSidebar._viewMotion = function (node, frames, ms, easing) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  return node.animate(frames, { duration: ms, easing, fill: "backwards" });
};

// The sidebar can show the History/Downloads lists only when it is on screen at full width (not hidden, not the
// collapsed compact strip).
FolioSidebar.sidebarShowsViews = function () {
  if (document.documentElement.hasAttribute("folio-sidebar-hidden")) return false;
  const sb = document.getElementById("folio-sidebar");
  const r = sb?.getBoundingClientRect();
  return !!r && r.width >= 150 && sb.checkVisibility?.() !== false;
};

// Folio's own Downloads view (list, speed graph, Pause/Resume, Show in folder) in a popup under `button`, for when the
// sidebar is hidden or collapsed (2026-12-02, Sammy: "folio should use its own download but as a popup").
FolioSidebar.downloadsPopup = function (button) {
  let panel = document.getElementById("folio-downloads-popup");
  if (panel?.state === "open" || panel?.state === "showing") { panel.hidePopup(); return; }
  if (!panel) {
    panel = document.createXULElement("panel");
    panel.id = "folio-downloads-popup";
    panel.setAttribute("type", "arrow"); // like Folio's other popups (icon picker): a real popup surface
    panel.setAttribute("noautofocus", "true");
    const body = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
    body.id = "folio-downloads-popup-view";
    panel.append(body);
    document.getElementById("mainPopupSet").append(panel);
    panel.addEventListener("popuphidden", (e) => {
      if (e.target !== panel) return;
      if (this._dlPopupOpen) { this._dlPopupOpen = false; clearInterval(this.timer); this.timer = null; this.current = null; }
      document.getElementById("folio-side-downloads")?.removeAttribute("open");
      body.replaceChildren();
    });
  }
  if (this.current) this.closeView();
  this.current = "downloads";
  this._dlPopupOpen = true;
  const body = panel.firstElementChild;
  body.replaceChildren(this.el("div", { class: "folio-view-empty" }, "Loading…"));
  this.buildDownloads(body).catch(err => {
    console.error("Folio downloads:", err);
    body.replaceChildren(this.el("div", { class: "folio-view-empty" }, "Could not load downloads."));
  });
  button?.setAttribute("open", "true");
  panel.openPopup(button, { position: "bottomright topright", y: 6 });
};

FolioSidebar.toggleView = function (kind) {
  if (this.current === kind) { this.closeView(true); return; }
  this.closeView();
  this.current = kind;
  document.getElementById("folio-sidebar-tabs").hidden = true;
  const view = document.getElementById("folio-sidebar-view");
  view.hidden = false;
  view.replaceChildren(this.el("div", { class: "folio-view-empty" }, "Loading…"));
  this._viewMotion(view, [{ opacity: 0, transform: "translateX(28px)" }, { opacity: 1, transform: "none" }],
    260, "cubic-bezier(0.16, 1, 0.3, 1)");
  for (const b of document.querySelectorAll(".folio-side-button[data-view]")) {
    b.toggleAttribute("active", b.dataset.view === kind);
  }
  const build = kind === "history" ? this.buildHistory(view) : kind === "archive" ? this.buildArchive(view) : this.buildDownloads(view);
  build.catch(err => {
    console.error("Folio " + kind + ":", err);
    view.replaceChildren(this.el("div", { class: "folio-view-empty" }, "Could not load this list."));
  });
};

FolioSidebar.closeView = function (animate = false) {
  if (this._dlPopupOpen) { document.getElementById("folio-downloads-popup")?.hidePopup(); return; }
  clearInterval(this.timer);
  this.timer = null;
  const view = document.getElementById("folio-sidebar-view");
  const tabs = document.getElementById("folio-sidebar-tabs");
  // A close already sliding out finishes at once (a new view, or a second close, must not wait for it).
  if (this._viewOut) { const a = this._viewOut; this._viewOut = null; a.cancel(); }
  const wasOpen = this.current && !view.hidden;
  const wasSpaceForm = this.current === "create";
  this.current = null;
  if (wasSpaceForm) this.apply();
  for (const b of document.querySelectorAll(".folio-side-button[data-view]")) b.removeAttribute("active");
  const finish = () => {
    view.hidden = true;
    view.replaceChildren();
    tabs.hidden = false;
  };
  if (!animate || !wasOpen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { finish(); return; }
  const out = view.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(28px)" }],
    { duration: 170, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" });
  this._viewOut = out;
  out.onfinish = () => {
    if (this._viewOut !== out) return;
    this._viewOut = null;
    finish();
    out.cancel();
    this._viewMotion(tabs, [{ opacity: 0, transform: "translateX(-22px)" }, { opacity: 1, transform: "none" }],
      260, "cubic-bezier(0.16, 1, 0.3, 1)");
  };
  out.oncancel = () => { if (!this.current) finish(); };
};

// Header row shared by both views: title and a back/close button.
FolioSidebar.viewHeader = function (title) {
  return this.el("div", { class: "folio-view-head" },
    this.el("span", { class: "folio-view-title" }, title),
    this.el("button", { class: "folio-view-close", title: "Back to tabs", onclick: () => this.closeView(true) }, "×"));
};

FolioSidebar.formatRate = function (bps) {
  if (bps < 1024) return Math.round(bps) + " bytes/s";
  if (bps < 1048576) return (bps / 1024).toFixed(0) + " KB/s";
  return (bps / 1048576).toFixed(2) + " MB/s";
};

FolioSidebar.formatSize = function (n) {
  if (!n) return "0 bytes";
  if (n < 1024) return n + " bytes";
  if (n < 1048576) return (n / 1024).toFixed(0) + " KB";
  if (n < 1073741824) return (n / 1048576).toFixed(2) + " MB";
  return (n / 1073741824).toFixed(2) + " GB";
};

FolioSidebar.dayTitle = function (ms) {
  const d = new Date(ms);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const day = new Date(d); day.setHours(0, 0, 0, 0);
  const days = Math.round((today - day) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(d);
};

FolioSidebar.dayIndex = function (ms) {
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 6);
  const diff = Math.floor((ms - start.getTime()) / 86400000);
  return diff >= 0 && diff < 7 ? diff : -1;
};

FolioSidebar.dayLabels = function () {
  const fmt = new Intl.DateTimeFormat(undefined, { weekday: "short" });
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
    out.push(fmt.format(d));
  }
  return out;
};

// Smooth line through points: each segment is a cubic curve, flat at each point.
FolioSidebar.smoothPath = function (pts) {
  if (pts.length < 2) return "";
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`;
  }
  return d;
};

// ---- History ----
FolioSidebar.buildHistory = async function (view) {
  const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
  const db = await PlacesUtils.promiseDBConnection();
  const since = (Date.now() - 7 * 86400000) * 1000; // Places stores microseconds
  const rows = await db.executeCached(
    "SELECT p.url, p.title, v.visit_date FROM moz_historyvisits v JOIN moz_places p ON p.id = v.place_id " +
    "WHERE v.visit_date >= :since ORDER BY v.visit_date DESC LIMIT 2000", { since });
  const visits = rows.map(r => ({
    url: r.getResultByName("url"),
    title: r.getResultByName("title") || r.getResultByName("url"),
    ms: r.getResultByName("visit_date") / 1000,
  }));
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const v of visits) { const i = this.dayIndex(v.ms); if (i >= 0) counts[i]++; }

  const list = this.el("div", { class: "folio-view-list" });
  const renderList = (filter) => {
    list.replaceChildren();
    const f = filter.trim().toLowerCase();
    let lastDay = null, shown = 0;
    for (const v of visits) {
      if (f && !(v.title.toLowerCase().includes(f) || v.url.toLowerCase().includes(f))) continue;
      if (shown++ >= 200) break;
      const day = this.dayTitle(v.ms);
      if (day !== lastDay) { list.append(this.el("div", { class: "folio-view-day" }, day)); lastDay = day; }
      let host = v.url; try { host = new URL(v.url).host; } catch (e) {}
      // The site's icon from the local favicon store (page-icon: never goes to the network).
      const icon = this.el("img", { class: "folio-view-row-icon", src: "page-icon:" + v.url, alt: "" });
      icon.addEventListener("error", () => { icon.src = "chrome://global/skin/icons/defaultFavicon.svg"; }, { once: true });
      list.append(this.el("button", { class: "folio-view-row folio-view-row-iconed", onclick: () => openTrustedLinkIn(v.url, "tab") },
        icon,
        this.el("span", { class: "folio-view-row-title" }, v.title),
        this.el("span", { class: "folio-view-row-sub" }, host)));
    }
    if (!list.childElementCount) list.append(this.el("div", { class: "folio-view-empty" }, "Nothing here yet."));
  };
  const max = Math.max(1, ...counts);
  const bars = this.svgEl("svg", { viewBox: "0 0 300 80", class: "folio-bars" });
  counts.forEach((c, i) => {
    const slot = 300 / 7, w = slot * 0.6, x = i * slot + slot * 0.2;
    const h = Math.max(c ? 3 : 1, (58 * c) / max);
    bars.append(this.svgEl("rect", { x, y: 62 - h, width: w, height: h, rx: 3, class: c ? "folio-bar" : "folio-bar folio-bar-empty" }));
    const lab = this.svgEl("text", { x: x + w / 2, y: 76, "text-anchor": "middle", class: "folio-axis" });
    lab.textContent = this.dayLabels()[i];
    bars.append(lab);
  });

  const search = this.el("input", { class: "folio-view-search", type: "search", placeholder: "Search history", oninput: (e) => renderList(e.target.value) });
  view.replaceChildren(this.viewHeader("History"), bars, search, list);
  renderList("");
};

// Pause / Resume / Retry / Cancel for one download (Sammy, 2026-11-28: "I can't pause or stop or resume downloads").
// Firefox's Download API: cancel() stops but keeps the partial file when the server allows resuming (= pause);
// start() resumes or retries; finalize(true) stops AND deletes the partial file (= cancel), then it leaves the list.
FolioSidebar.dlControls = function (d, list, redraw) {
  if (d.succeeded) return [];
  const ns = "http://www.w3.org/2000/svg";
  const icon = (path) => { const v = document.createElementNS(ns, "svg"); v.setAttribute("viewBox", "0 0 16 16"); v.setAttribute("width", "12"); v.setAttribute("height", "12");
    const p = document.createElementNS(ns, "path"); p.setAttribute("d", path); p.setAttribute("fill", "currentColor"); v.append(p); return v; };
  const btn = (title, path, run, extra = "") => this.el("button", { class: "folio-dl-icon" + extra, title, onclick: async (e) => {
    e.stopPropagation();
    try { await run(); } catch (err) { console.warn("Folio downloads:", err); }
    redraw();
  } }, icon(path));
  const PAUSE = "M4 3h3v10H4zM9 3h3v10H9z", PLAY = "M5 3l8 5-8 5z", X = "M4.2 3 8 6.8 11.8 3 13 4.2 9.2 8 13 11.8 11.8 13 8 9.2 4.2 13 3 11.8 6.8 8 3 4.2z";
  const out = [];
  if (!d.stopped) {
    d.tryToKeepPartialData = true; // keep the part already downloaded so Resume continues instead of starting over
    out.push(btn("Pause", PAUSE, () => d.cancel()));
  } else {
    out.push(btn(d.hasPartialData ? "Resume" : d.error ? "Retry" : "Resume (starts over)", PLAY, () => d.start()));
  }
  out.push(btn("Cancel and delete", X, async () => { await d.finalize(true); await list.remove(d); }, " folio-dl-danger"));
  return out;
};

// ---- Downloads: list + details with a live speed graph for the selected download ----
FolioSidebar.buildDownloads = async function (view) {
  const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
  const dl = await Downloads.getList(Downloads.ALL);
  const samples = new Map(); // download object -> [{ t, bytes }]
  const speeds = new Map();  // download object -> [bytes per second]
  let selected = null;
  let query = "";

  const listBox = this.el("div", { class: "folio-view-list folio-dl-list" });
  const detail = this.el("div", { class: "folio-dl-detail" });
  view.replaceChildren(this.viewHeader("Downloads"), detail, listBox);

  const nameOf = (d) => d.target.path ? d.target.path.split(/[\\/]/).pop() : (d.source.url || "download");

  // The detail is only what you need (2026-12-16, Sammy): the file, time left, speed, the chart, and the actions.
  // No address, path or start time. Built once per download; the 0.5 s tick only updates text and the chart.
  let shownDetail = null, live = null;
  const avgSpeed = (sp) => { const t = sp.slice(-6); return t.length ? t.reduce((x, y) => x + y, 0) / t.length : 0; };
  const leftText = (d, sp) => {
    if (d.succeeded) return "Done";
    if (d.error) return "Failed";
    if (d.stopped) return "Paused";
    const total = d.totalBytes || 0, got = d.currentBytes || 0, v = avgSpeed(sp);
    if (!total || v < 1) return "Starting…";
    const sec = Math.max(1, Math.round((total - got) / v));
    if (sec < 60) return sec + " s left";
    if (sec < 3600) return Math.round(sec / 60) + " min left";
    const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
    return h + " h" + (m ? " " + m + " min" : "") + " left";
  };
  const sizeText = (d) => {
    const total = d.totalBytes || 0, got = d.currentBytes || 0;
    return d.succeeded ? this.formatSize(total || got) : this.formatSize(got) + (total ? " of " + this.formatSize(total) : "");
  };
  const actionsFor = (d) => {
    const reveal = () => { try { d.showContainingDirectory?.(); } catch (e) {} };
    const open = () => { try { d.launch?.(); } catch (e) {} };
    if (d.succeeded) return [this.el("button", { class: "folio-dl-btn primary", onclick: open }, "Open file"),
      this.el("button", { class: "folio-dl-btn", onclick: reveal }, "Show in folder")];
    const out = [];
    if (!d.stopped) { d.tryToKeepPartialData = true; out.push(this.el("button", { class: "folio-dl-btn", onclick: async () => { await d.cancel(); renderDetail(d, true); } }, "Pause")); }
    else out.push(this.el("button", { class: "folio-dl-btn primary", onclick: async () => { d.start(); renderDetail(d, true); } }, d.hasPartialData || !d.error ? "Resume" : "Retry"));
    out.push(this.el("button", { class: "folio-dl-btn danger", onclick: async () => { await d.finalize(true); await dl.remove(d); selected = null; renderDetail(null); } }, "Stop"));
    return out;
  };
  const renderDetail = (d, force = false) => {
    const sp = speeds.get(d) || [];
    const state = !d ? "" : [d.succeeded, d.stopped, !!d.error].join("|");
    if (d && d === shownDetail && live && !force && live.state === state) {
      live.left.textContent = leftText(d, sp);
      live.rate.textContent = d.succeeded || d.stopped ? "" : this.formatRate(sp.at(-1) || 0);
      live.size.textContent = sizeText(d);
      const total = d.totalBytes || 0;
      live.fill.style.width = (d.succeeded ? 100 : total ? Math.min(100, (100 * (d.currentBytes || 0)) / total) : 0) + "%";
      const chart = this.speedChart(sp); live.chart.replaceWith(chart); live.chart = chart;
      return;
    }
    shownDetail = d; live = null;
    detail.replaceChildren();
    if (!d) { detail.append(this.el("div", { class: "folio-view-empty" }, "No downloads yet.")); return; }
    live = { state };
    const total = d.totalBytes || 0;
    detail.append(
      this.el("div", { class: "folio-dl-name" }, nameOf(d)),
      this.el("div", { class: "folio-dl-now" },
        (live.left = this.el("span", { class: "folio-dl-left" }, leftText(d, sp))),
        (live.rate = this.el("span", { class: "folio-dl-speed-now" }, d.succeeded || d.stopped ? "" : this.formatRate(sp.at(-1) || 0)))),
      this.el("span", { class: "folio-dl-bar" }, (live.fill = this.el("span", { class: "folio-dl-bar-fill",
        style: "width:" + (d.succeeded ? 100 : total ? Math.min(100, (100 * (d.currentBytes || 0)) / total) : 0) + "%" }))),
      (live.size = this.el("div", { class: "folio-dl-size" }, sizeText(d))),
      (live.chart = this.speedChart(sp)),
      this.el("div", { class: "folio-dl-actions" }, ...actionsFor(d)));
  };

  // Rows are kept per download and updated in place (2026-11-28: rebuilding the whole list every 0.5 s made the
  // Pause / Resume / X buttons flicker and could swallow a click). Buttons are rebuilt only when the state changes.
  const rows = new Map(); // download -> { row, title, fill, sub, ctlKey }
  const redrawAll = async () => { renderList((await dl.getAll()).filter(x => x.startTime).sort((x, y) => y.startTime - x.startTime)); if (selected) renderDetail(selected); };
  const renderList = (all) => {
    const shown = all.filter(d => !query || nameOf(d).toLowerCase().includes(query)).slice(0, 200);
    for (const [d, r] of rows) if (!shown.includes(d)) { r.row.remove(); rows.delete(d); }
    listBox.querySelector(":scope > .folio-view-empty")?.remove();
    shown.forEach((d, i) => {
      const total = d.totalBytes || 0, got = d.currentBytes || 0;
      const pct = d.succeeded ? 100 : total ? Math.min(100, (100 * got) / total) : 0;
      const status = d.succeeded ? this.formatSize(total)
        : d.error ? "failed"
        : d.stopped ? this.formatSize(got) + (total ? " of " + this.formatSize(total) : "") + " - paused"
        : this.formatSize(got) + (total ? " of " + this.formatSize(total) : "") + " - " + this.formatRate(speeds.get(d)?.at(-1) || 0);
      let r = rows.get(d);
      if (!r) {
        const title = this.el("span", { class: "folio-view-row-title" });
        const fill = this.el("span", { class: "folio-dl-bar-fill" });
        const sub = this.el("span", { class: "folio-view-row-sub" });
        const head = this.el("span", { class: "folio-dl-row-head" }, title);
        const row = this.el("div", { class: "folio-dl-row", role: "button", tabindex: "0",
          onclick: () => { selected = d; renderDetail(d, true); renderList(all); } },
          head, this.el("span", { class: "folio-dl-bar" }, fill), sub);
        r = { row, head, title, fill, sub, ctlKey: null };
        rows.set(d, r);
      }
      if (r.title.textContent !== nameOf(d)) r.title.textContent = nameOf(d);
      const w = pct + "%"; if (r.fill.style.width !== w) r.fill.style.width = w;
      if (r.sub.textContent !== status) r.sub.textContent = status;
      r.row.classList.toggle("selected", d === selected);
      const key = [d.succeeded, d.stopped, d.hasPartialData, !!d.error].join("|");
      if (key !== r.ctlKey) {
        r.ctlKey = key;
        for (const b of [...r.head.querySelectorAll(".folio-dl-icon")]) b.remove();
        r.head.append(...this.dlControls(d, dl, redrawAll));
      }
      if (listBox.children[i] !== r.row) listBox.insertBefore(r.row, listBox.children[i] || null);
    });
    if (!shown.length) listBox.append(this.el("div", { class: "folio-view-empty" }, "No downloads yet."));
  };

  const tick = async () => {
    if (this.current !== "downloads") return;
    const all = (await dl.getAll()).filter(d => d.startTime).sort((x, y) => y.startTime - x.startTime);
    const now = Date.now();
    for (const d of all) {
      const s = samples.get(d) || [];
      s.push({ t: now, bytes: d.currentBytes || 0 });
      if (s.length > 60) s.shift();
      samples.set(d, s);
      const sp = speeds.get(d) || [];
      if (s.length >= 2) {
        const a = s[s.length - 2], b = s[s.length - 1];
        const dt = (b.t - a.t) / 1000;
        sp.push(dt > 0 ? Math.max(0, (b.bytes - a.bytes) / dt) : 0);
        if (sp.length > 60) sp.shift();
      }
      speeds.set(d, sp);
    }
    if (!selected && all.length) selected = all[0];
    renderList(all);
    // The graph and speed of the selected download update on every tick.
    if (selected) {
      const sel = selected;
      if (sel === selected) { const scroll = detail.scrollTop; renderDetail(sel); detail.scrollTop = scroll; }
    } else renderDetail(null);
  };

  await tick();
  this.timer = setInterval(() => { tick().catch(err => console.error("Folio downloads:", err)); }, 500);
};

// Vivaldi-style speed graph: grid, smooth line, filled area, in the accent colors.
FolioSidebar.speedChart = function (sp) {
  const W = 300, H = 110, top = 8, base = 100;
  const svg = this.svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "folio-speed", role: "img" });
  for (let i = 1; i < 4; i++) {
    const y = top + ((base - top) * i) / 4;
    svg.append(this.svgEl("line", { x1: 0, x2: W, y1: y, y2: y, class: "folio-speed-grid" }));
  }
  for (let i = 1; i < 6; i++) {
    const x = (W * i) / 6;
    svg.append(this.svgEl("line", { x1: x, x2: x, y1: top, y2: base, class: "folio-speed-grid" }));
  }
  const max = Math.max(1024, ...sp);
  const step = W / 59;
  const off = 60 - sp.length;
  const pts = sp.map((v, i) => [(off + i) * step, base - ((base - top) * v) / max]);
  if (pts.length >= 2) {
    const line = this.smoothPath(pts);
    svg.append(this.svgEl("path", { d: `${line} L${pts.at(-1)[0]},${base} L${pts[0][0]},${base} Z`, class: "folio-speed-area" }));
    svg.append(this.svgEl("path", { d: line, class: "folio-speed-line" }));
  }
  return svg;
};


/* Dragging tabs in the sidebar (2026-12-20, Sammy: "I change the order a lot, and every drag made a folder").
   The tab lifts and follows the pointer; the other rows slide apart and the gap is where it lands. The gap is the tab's own
   (invisible) row, really moved in the list, so what you see is exactly what you get on release.
   Resting on the middle of another tab (or a closed folder) for a moment = into it: a folder (or that folder, or that split).
   Over the page = split view (FolioSplit.hover). Esc puts it back. */
var FolioTabDrag = {
  INTO_MS: 260,
  ROWS: ":scope > .folio-side-tab, :scope > .folio-split-row, .folio-folder-head, .folio-folder-inner > .folio-side-tab, .folio-folder-inner > .folio-split-row",
  reduced() { return matchMedia("(prefers-reduced-motion: reduce)").matches; },
  list() { return document.getElementById("folio-sidebar-tabs"); },
  layer() { return FolioSplit.layer(); },

  arm(row, tab, e) {
    const start = { x: e.clientX, y: e.clientY };
    const move = (ev) => {
      if (!this.d) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
        this.begin(row, tab, start, ev);
      }
      this.move(ev);
    };
    const off = () => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("keydown", key, true);
    };
    const up = (ev) => { off(); if (this.d) this.end(ev); };
    const cancel = () => { off(); if (this.d) this.cancel(); };
    const key = (ev) => { if (ev.key === "Escape" && this.d) { ev.preventDefault(); ev.stopPropagation(); cancel(); } };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", cancel, true);
    window.addEventListener("keydown", key, true);
  },

  // A copy of a row that can float anywhere (over the page too). It keeps the look the row has right now.
  clone(row, r) {
    const c = row.cloneNode(true);
    const cs = getComputedStyle(row);
    c.removeAttribute("id"); c.removeAttribute("tabindex");
    c.className = "folio-side-tab folio-row-float";
    [...row.children].forEach((k, i) => { if (getComputedStyle(k).display === "none") c.children[i].style.display = "none"; });
    Object.assign(c.style, { color: cs.color, fontFamily: cs.fontFamily, justifyContent: cs.justifyContent, gap: cs.gap,
      padding: cs.padding, borderRadius: cs.borderRadius, visibility: "visible",
      left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
    if (row.hasAttribute("selected")) c.style.backgroundColor = cs.backgroundColor;
    this.layer().append(c);
    return c;
  },

  begin(row, tab, start, ev) {
    const S = FolioSidebar, r = row.getBoundingClientRect();
    S._drag = { tab, row };   // renderTabs waits while this is set
    const g = this.clone(row, { left: 0, top: 0, width: r.width, height: r.height });
    g.classList.add("folio-row-lift");
    this.d = { tab, row, g, w: r.width, h: r.height, gx: start.x - r.left, gy: start.y - r.top, x: r.left, y: r.top, tx: r.left, ty: r.top,
      home: { parent: row.parentNode, next: row.nextSibling }, homeLeft: r.left, over: "list", into: null, px: ev.clientX, py: ev.clientY };
    this.place();
    row.classList.add("folio-drag-hole");
    document.documentElement.setAttribute("folio-tab-drag", "");
    // Keep getting the pointer while it is over a web page (pages otherwise swallow it).
    try { this.list().setPointerCapture(ev.pointerId); } catch (e) {}
    this.measure();
    this.d.raf = requestAnimationFrame(() => this.tick());
  },
  place() {
    const d = this.d;
    const s = d.over === "page" ? 0.86 : d.into?.armed ? 0.93 : 1.02;
    d.s = d.s === undefined ? 1 : d.s + (s - d.s) * 0.25;
    d.g.style.transform = `translate(${d.x}px, ${d.y}px) scale(${d.s})`;
  },
  // Every frame: the lifted tab glides after the pointer, the list scrolls at its ends, resting on a tab arms "into it".
  tick() {
    const d = this.d;
    if (!d) return;
    const k = this.reduced() ? 1 : 0.42;
    d.x += (d.tx - d.x) * k; d.y += (d.ty - d.y) * k;
    this.place();
    if (d.over === "list") {
      const L = this.list(), r = L.getBoundingClientRect(), edge = 28;
      const v = d.py < r.top + edge ? d.py - r.top - edge : d.py > r.bottom - edge ? d.py - r.bottom + edge : 0;
      if (v && L.scrollHeight > L.clientHeight) { const b = L.scrollTop; L.scrollTop += v * 0.35; if (L.scrollTop !== b) this.step(d.py); }
    }
    const i = d.into;
    if (i && !i.armed && performance.now() - i.since > (i.kind === "folder" ? 110 : this.INTO_MS)) {
      i.armed = true;
      i.node.classList.add("folio-drop-into");
      d.g.classList.add("folio-row-into");
    }
    d.raf = requestAnimationFrame(() => this.tick());
  },
  setInto(kind, node) {
    const d = this.d, i = d.into;
    if (i?.node === node) return;
    i?.node.classList.remove("folio-drop-into");
    d.g.classList.remove("folio-row-into");
    d.into = node ? { kind, node, since: performance.now(), armed: false } : null;
  },
  setSpace(btn) {
    const d = this.d;
    if (d.space === btn) return;
    d.space?.classList.remove("folio-drop");
    btn?.classList.add("folio-drop");
    d.space = btn;
  },

  move(ev) {
    const d = this.d, x = d.px = ev.clientX, y = d.py = ev.clientY;
    if (!FolioSplit.overSidebar(x, y)) {
      d.over = "page";
      this.setInto(null, null); this.setSpace(null);
      this.goHome();
      d.tx = x + 12 - d.gx * 0.14; d.ty = y + 12;
      d.split = FolioSplit.hover(d.tab, x, y);
      return;
    }
    if (d.over === "page") { FolioSplit.clear(); d.split = false; }
    d.over = "list";
    d.tx = d.homeLeft + (x - d.gx - d.homeLeft) * 0.3; d.ty = y - d.gy;
    const btn = document.elementFromPoint(x, y)?.closest?.(".folio-space[folio-space-id]") || null;
    this.setSpace(btn);
    if (btn) { this.setInto(null, null); this.goHome(); return; }
    const L = this.list().getBoundingClientRect();
    if (y > L.bottom + 4) { this.setInto(null, null); return; }
    this.step(y);
  },

  // ---- Where the gap goes ----
  isItem(n) { return n && !n.classList.contains("folio-closing") && (n.classList.contains("folio-side-tab") || n.classList.contains("folio-split-row") || n.classList.contains("folio-folder")); },
  sib(dir) {
    let n = this.d.row;
    do { n = dir > 0 ? n.nextElementSibling : n.previousElementSibling; } while (n && !this.isItem(n));
    return n;
  },
  lines() { return [...this.list().querySelectorAll(this.ROWS)].filter(n => !n.classList.contains("folio-closing")); },
  // Layout positions without the running slide animations, in the list's scroll space.
  measure() {
    const s = this.list().scrollTop;
    this.lay = new Map();
    for (const n of [...this.lines(), this.d.row]) { const r = n.getBoundingClientRect(); this.lay.set(n, { top: r.top + s, h: r.height }); }
  },
  decide(y) {
    const P = this.d.row, at = (n) => this.lay.get(n) || { top: 0, h: 0 };
    const box = P.parentNode;
    if (box.classList.contains("folio-split-row")) {
      const b = at(box);
      return y < b.top ? { go: () => box.before(P) } : y > b.top + b.h ? { go: () => box.after(P) } : null;
    }
    const inner = box.classList.contains("folio-folder-inner") ? box : null;
    const folder = inner?.closest(".folio-folder");
    const n = this.sib(1), p = this.sib(-1), me = at(P);
    const kind = (e) => e.classList.contains("folio-split-row") ? "split" : "row";
    if (n?.classList.contains("folio-folder")) {
      const head = n.querySelector(".folio-folder-head"), h = at(head);
      if (n.classList.contains("collapsed")) {
        if (y > h.top + h.h * 0.78) return { go: () => n.after(P) };
        if (y > h.top + h.h * 0.22) return { into: ["folder", head] };
      } else if (y > h.top + h.h * 0.6) return { go: () => n.querySelector(".folio-folder-inner").prepend(P) };
    } else if (n) {
      const h = at(n);
      if (y > h.top + h.h * 0.72) return { go: () => n.after(P) };
      if (y > h.top + h.h * 0.26) return { into: [kind(n), n] };
    } else if (inner && y > me.top + me.h) return { go: () => folder.after(P) };
    if (p?.classList.contains("folio-folder")) {
      const head = p.querySelector(".folio-folder-head"), h = at(head);
      if (p.classList.contains("collapsed")) {
        if (y < h.top + h.h * 0.22) return { go: () => p.before(P) };
        if (y < h.top + h.h * 0.78) return { into: ["folder", head] };
      } else if (y < me.top) return { go: () => p.querySelector(".folio-folder-inner").append(P) };
    } else if (p) {
      const h = at(p);
      if (y < h.top + h.h * 0.28) return { go: () => p.before(P) };
      if (y < h.top + h.h * 0.74) return { into: [kind(p), p] };
    } else if (inner) {
      const h = at(folder.querySelector(".folio-folder-head"));
      if (y < h.top + h.h * 0.4) return { go: () => folder.before(P) };
    }
    return null;
  },
  step(clientY) {
    const y = clientY + this.list().scrollTop;
    let a = this.decide(y);
    if (a?.go) {
      this.slide(() => { let n = 0; while (a?.go && n++ < 200) { a.go(); this.measure(); a = this.decide(y); } });
    }
    if (a?.into) this.setInto(...a.into); else this.setInto(null, null);
  },
  goHome() {
    const { row, home } = this.d;
    if (row.parentNode === home.parent && row.nextSibling === home.next) return;
    this.slide(() => { home.parent.insertBefore(row, home.next?.parentNode === home.parent ? home.next : null); this.measure(); });
  },
  // Change the list, then let every row glide from where it was seen to its new place.
  slide(change) {
    const els = this.lines(), was = new Map(els.map(e => [e, e.getBoundingClientRect().top]));
    for (const e of els) e._slide?.cancel();
    change();
    if (this.reduced()) return;
    for (const e of els) {
      const dy = was.get(e) - e.getBoundingClientRect().top;
      if (Math.abs(dy) > 0.5 && e !== this.d.row) e._slide = e.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 230, easing: "cubic-bezier(0.2, 0.9, 0.2, 1)" });
    }
  },

  // ---- Letting go ----
  // `wait`: the drop takes a moment (a split): the lifted tab stays where it was let go until the list is drawn again.
  finish(wait = false) {
    const S = FolioSidebar, d = this.d;
    cancelAnimationFrame(d.raf);
    this.setInto(null, null); this.setSpace(null);
    const r = d.g.getBoundingClientRect();
    this.land();
    this.held = d;
    if (!wait) this.land();
    document.documentElement.removeAttribute("folio-tab-drag");
    this.d = null; S._drag = null; S._pendingRender = false; S._layoutSig = null;
    S._justDragged = true;
    setTimeout(() => { S._justDragged = false; }, 200);
    S._flyFrom = new Map([[d.tab, { left: r.left, top: r.top, width: r.width, height: r.height }]]);
    return d;
  },
  land() { const d = this.held; this.held = null; if (d) { d.g.remove(); d.row.classList.remove("folio-drag-hole"); } },
  cancel() { FolioSplit.clear(); this.goHome(); this.finish(); FolioSidebar.renderTabs(); },
  async end(ev) {
    const S = FolioSidebar, d = this.d, into = d.into?.armed ? d.into : null, space = d.space;
    if (d.over === "page") {
      this.finish(true);
      if (!d.split || !FolioSplit.drop()) { FolioSplit.clear(); S.renderTabs(); }
      return;
    }
    if (space) { const id = space.getAttribute("folio-space-id"); this.finish(); S.moveTabToSpace(d.tab, id); S.renderTabs(); return; }
    // Read the gap's neighbours before anything is redrawn.
    const tabOf = (n, end) => {
      if (!n) return null;
      if (n.classList.contains("folio-side-tab")) return S._rowTabs.get(n);
      const rows = [...n.querySelectorAll(".folio-side-tab")].filter(x => x !== d.row);
      return S._rowTabs.get(end ? rows.at(-1) : rows[0]);
    };
    const moved = d.row.parentNode !== d.home.parent || d.row.nextSibling !== d.home.next;
    const next = tabOf(this.sib(1), false), prev = tabOf(this.sib(-1), true);
    const fid = d.row.closest(".folio-folder")?.querySelector(".folio-folder-head").getAttribute("folio-folder-id") || "";
    const target = into && (into.kind === "folder" ? into.node.getAttribute("folio-folder-id") : tabOf(into.node, true));
    let tab = d.tab;
    // Alt held when dropping: a COPY of the tab goes there, the original stays (Zen's Alt+drag).
    if (ev?.altKey) {
      try { tab = gBrowser.duplicateTab(d.tab, false); S.setTabSpace(tab, S.tabSpace(d.tab)); window.FolioToast?.show("Tab duplicated"); }
      catch (e) { console.warn("Folio duplicate:", e); tab = d.tab; }
    }
    this.finish(into?.kind === "split" || !!tab.splitview);
    if (tab !== d.tab) S._flyFrom = new Map([[tab, S._flyFrom.get(d.tab)]]);
    if (into?.kind === "split") {
      if (target.splitview !== tab.splitview || !tab.splitview) FolioSplit.join(tab, target); else S.renderTabs();
      return;
    }
    if (!into && !moved && tab === d.tab) { S.renderTabs(); return; }
    if (tab.splitview) { await FolioSplit.takeOut(tab); }
    try {
      if (into?.kind === "folder") S.moveToFolder(tab, target);
      else if (into) {
        const f = S.tabFolder(target);
        gBrowser.moveTabAfter(tab, target);
        if (f && S.folders().some(x => x.id === f)) S.moveToFolder(tab, f); else S.newFolderFrom(target, tab);
      } else this.commit(tab, prev, next, fid);
    } catch (e) { console.warn("Folio tab drag:", e); }
    S._layoutSig = null;
    S.renderTabs();
  },
  commit(tab, prev, next, fid) {
    const S = FolioSidebar, old = S.tabFolder(tab);
    // A folder sits where its first tab is. If that is the tab leaving, the next one takes its place, so the folder stays put.
    if (old && old !== fid) {
      const m = gBrowser.tabs.filter(t => S.tabFolder(t) === old && !t.closing);
      if (m[0] === tab && m[1]) gBrowser.moveTabAfter(m[1], tab);
    }
    if (next) gBrowser.moveTabBefore(tab, next); else if (prev) gBrowser.moveTabAfter(tab, prev);
    if (old !== fid) S.moveToFolder(tab, fid);
  },
};

// Rows glide to their new place on every change of the list (reorder, folders, split and unsplit, from any command), not
// only after a drag. Same size: a plain slide. New size (into or out of a split's shared row) or dropped by hand: a copy
// of the row travels and resizes while the real one waits, hidden, at its place.
var FolioRowMotion = {
  fly: new Map(),
  before(list) {
    if (FolioTabDrag.reduced() || !list.isConnected || !list.clientHeight) return null;
    const was = new Map();
    for (const n of list.querySelectorAll(FolioTabDrag.ROWS + ", .folio-split-row > .folio-side-tab")) {
      const f = this.fly.get(n);
      const r = f ? f.c.getBoundingClientRect() : n.getBoundingClientRect();
      n._slide?.cancel();
      if (r.height) was.set(n, { left: r.left, top: r.top, width: r.width, height: r.height });
    }
    return was;
  },
  after(list, was, from) {
    if (!was) return;
    const L = list.getBoundingClientRect();
    for (const n of list.querySelectorAll(FolioTabDrag.ROWS + ", .folio-split-row > .folio-side-tab")) {
      const tab = FolioSidebar._rowTabs?.get(n), hand = tab && from?.get(tab), a = hand || was.get(n);
      const r = n.getBoundingClientRect();
      if (!a) {
        if (n.matches(".folio-folder-head, .folio-split-row")) n.animate([{ opacity: 0, transform: "scale(0.94)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(0.2, 0.9, 0.2, 1)" });
        continue;
      }
      const dx = a.left - r.left, dy = a.top - r.top, resized = Math.abs(a.width - r.width) > 2;
      if (!hand && !resized && Math.hypot(dx, dy) < 0.5) { this.stop(n); continue; }
      const seen = r.bottom > L.top && r.top < L.bottom;
      if (n.classList.contains("folio-side-tab") && (hand || this.fly.has(n) || resized) && seen) this.travel(n, a);
      else if (n.classList.contains("folio-split-row")) continue;   // its tabs travel on their own
      else n._slide = n.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(0.2, 0.9, 0.2, 1)" });
    }
  },
  stop(n) { const f = this.fly.get(n); if (!f) return; cancelAnimationFrame(f.raf); f.c.remove(); n.style.visibility = ""; this.fly.delete(n); },
  travel(n, a) {
    this.stop(n);
    const c = FolioTabDrag.clone(n, a), t0 = performance.now(), DUR = 300;
    const f = { c, raf: 0 };
    this.fly.set(n, f);
    n.style.visibility = "hidden";
    const step = () => {
      if (!n.isConnected) { this.stop(n); return; }
      const t = Math.min(1, Math.max(0, performance.now() - t0) / DUR), e = 1 - Math.pow(1 - t, 4);
      const r = n.getBoundingClientRect();   // read live: the place itself may still be moving (a folder opening)
      const mix = (p, q) => p + (q - p) * e;
      c.style.left = mix(a.left, r.left) + "px"; c.style.top = mix(a.top, r.top) + "px";
      c.style.width = mix(a.width, r.width) + "px"; c.style.height = mix(a.height, r.height) + "px";
      if (t < 1) f.raf = requestAnimationFrame(step); else this.stop(n);
    };
    step();
  },
};

/* Folio split view controls (2026-11-27, Sammy: "real controls to split, unsplit, toggle other split modes, all as key
   shortcuts and menu when right clicking the tab", plus drag and drop: drag a tab from the sidebar onto the page and
   drop it left / right / above / below the page, move a pane by its grip, or drag it back to the sidebar).
   Built on Firefox's own split view (gBrowser.addTabSplitView): Folio only decides which tabs, in which order, in which
   layout (folio.split.layout: columns | rows | grid). Up to 4 tabs. */
var FolioSplit = {
  MAX: 4,
  NAMES: { columns: "Side by side", rows: "Stacked", grid: "Grid" },
  get layout() { return Services.prefs.getStringPref("folio.split.layout", "columns"); },
  set layout(v) { Services.prefs.setStringPref("folio.split.layout", v); },
  panesOf(tab) { return tab?.splitview ? [...tab.splitview.tabs] : []; },
  current() { return this.panesOf(gBrowser.selectedTab); },
  // Layouts that make sense for n panes (a 2-pane grid is just "side by side").
  layoutsFor(n) { return n >= 3 ? ["columns", "rows", "grid"] : ["columns", "rows"]; },

  // Show `list` (2-4 tabs) as one split, in this order, with `layout`. The split stays where its first tab was in the
  // tab list (Firefox would otherwise move it to the end of the list).
  arrange(list, layout = this.layout, focus = null) {
    list = [...new Set(list)].filter(t => t && !t.pinned && !t.closing && t.isConnected).slice(0, this.MAX);
    if (list.length < 2) return Promise.resolve();
    if (list.length < 3 && layout.startsWith("grid")) layout = "columns";
    focus = list.includes(focus) ? focus : list.includes(gBrowser.selectedTab) ? gBrowser.selectedTab : list[0];
    this.layout = layout;
    const sv = list[0].splitview;
    if (sv && list.every(t => t.splitview === sv) && sv.tabs.length === list.length) {
      const cur = [...sv.tabs];
      if (cur.every((t, i) => t === list[i])) { gBrowser.selectedTab = focus; this.refresh(); return Promise.resolve(); }
      if (list.length === 2) { sv.reverseTabs("folio"); gBrowser.selectedTab = focus; this.refresh(); return Promise.resolve(); }
    }
    // Where the split goes in the tab list: at the first of its tabs.
    const first = [...gBrowser.tabs].find(t => list.includes(t));
    // A new order or new members = undo the split(s) these tabs are in, then split again in order (Firefox keeps its
    // own copy of a split's order, so it can't be reordered in place beyond swapping two tabs).
    for (const v of new Set(list.map(t => t.splitview).filter(Boolean))) v.unsplitTabs("menu_separate");
    let tries = 0;
    return new Promise(done => {
    const go = () => {
      if (list.some(t => t.splitview) && tries++ < 120) { setTimeout(go, 8); return; }
      try {
        const anchor = first && first.isConnected ? first : null;
        gBrowser.addTabSplitView(list, { trigger: "folio", insertBefore: anchor });
        gBrowser.selectedTab = focus;
      } catch (e) { console.warn("Folio split:", e); }
      this.refresh();
      done();
    };
    go();
    });
  },

  // Split `tab` with the current tab (or add it to the current split), on the given side of the current page.
  splitWith(tab, side = "right") {
    const cur = gBrowser.selectedTab;
    if (!tab || tab === cur) return;
    const panes = this.current().filter(t => t !== tab);
    const base = panes.length ? panes : [cur];
    if (base.length >= this.MAX) { window.FolioToast?.show("Split view holds up to 4 tabs"); return; }
    this.place(tab, base, cur, side);
  },
  // Put `tab` next to `target` (one of `base`), on `side`.
  place(tab, base, target, side) {
    const p = this.plan(tab, base, target, side);
    this.adopt(tab, target);
    return this.tween(() => this.arrange(p.list, p.layout, tab), p.list.length > 2);
  },
  // Take one tab out of its split (the others stay split if 2+ remain).
  takeOut(tab) {
    const panes = this.panesOf(tab);
    if (!panes.length) return Promise.resolve();
    if (panes.length <= 2) return this.unsplit(tab);
    const rest = panes.filter(t => t !== tab);
    const keep = rest.includes(gBrowser.selectedTab) ? gBrowser.selectedTab : rest[0];
    return this.tween(() => this.arrange(rest, this.layout, keep), true);
  },
  unsplit(tab = gBrowser.selectedTab) {
    const sv = tab?.splitview;
    if (!sv) return Promise.resolve();
    return this.tween(async () => {
      sv.unsplitTabs("menu_separate");
      for (let n = 0; n < 60 && (sv.isConnected || tab.splitview === sv); n++) await new Promise(requestAnimationFrame);
    });
  },
  cycleLayout() {
    const panes = this.current();
    if (panes.length < 2) return;
    const ls = this.layoutsFor(panes.length);
    const next = ls[(ls.indexOf(this.layout) + 1) % ls.length];
    this.setLayout(next);
    window.FolioToast?.show(this.NAMES[next]);
  },
  setLayout(l) { return this.tween(() => { this.layout = l; }); },
  rotate() {
    const panes = this.current();
    if (panes.length < 2) return;
    const sel = gBrowser.selectedTab;
    this.tween(() => this.arrange([...panes.slice(1), panes[0]], this.layout, sel), panes.length > 2);
  },
  focusNext(dir = 1) {
    const panes = this.current();
    if (panes.length < 2) return;
    const i = panes.indexOf(gBrowser.selectedTab);
    gBrowser.selectedTab = panes[(i + dir + panes.length) % panes.length];
  },

  // Tab right-click menu items (FolioSidebar.openTabMenu).
  menuItems(tab) {
    const items = [];
    const panes = this.panesOf(tab);
    const cur = this.current();
    if (panes.length) {
      for (const l of this.layoutsFor(panes.length)) if (l !== this.layout) items.push([`Split layout: ${this.NAMES[l]}`, () => { gBrowser.selectedTab = tab; this.setLayout(l); }]);
      items.push([panes.length === 2 ? "Swap split tabs" : "Rotate split tabs", () => { gBrowser.selectedTab = tab; this.rotate(); }]);
      if (panes.length > 2) items.push(["Take out of split view", () => this.takeOut(tab)]);
      items.push(["Close split view", () => this.unsplit(tab)]);
    } else if (tab !== gBrowser.selectedTab && !tab.pinned && gBrowser.addTabSplitView) {
      if (cur.length >= 2 && cur.length < this.MAX) items.push(["Add to split view", () => this.splitWith(tab, "right")]);
      else if (!cur.length) {
        items.push(["Split to the right", () => this.splitWith(tab, "right")]);
        items.push(["Split below", () => this.splitWith(tab, "bottom")]);
      }
    }
    return items;
  },

  // ---- Tiling motion (2026-12-20, Sammy: "smooth just like Hyprland's window tilings") ----
  // Every split change goes through tween(): the panes glide from where they are to where they end up. While dragging a tab
  // over the page, or picking one (Ctrl+Alt+V), preview() makes the real panes move aside live and shows the new one in the gap.
  // Pages are never stretched: a moving pane is cut to size (clip-path), and a picture of the old state fades into the live page.
  EASE: "cubic-bezier(0.2, 0.9, 0.25, 1)", MS: 260, GAP: 6, EDGE: 4,
  visible() { const p = this.current(); return p.length ? p : [gBrowser.selectedTab]; },
  panel(tab) { return document.getElementById(tab?.linkedPanel); },
  // Where n panes sit in a layout (the same shapes as the CSS).
  // Grid comes in four shapes for 3 panes (the big one below, above, left or right): GRIDS[shape] = each pane's [column, row, wide, tall].
  GRIDS: {
    grid: [[0, 0, 1, 1], [1, 0, 1, 1], [0, 1, 2, 1]], "grid-top": [[0, 0, 2, 1], [0, 1, 1, 1], [1, 1, 1, 1]],
    "grid-left": [[0, 0, 1, 2], [1, 0, 1, 1], [1, 1, 1, 1]], "grid-right": [[0, 0, 1, 1], [0, 1, 1, 1], [1, 0, 1, 2]],
  },
  geometry(n, layout) {
    const c = this.contentRect();
    if (n === 1) return [{ left: c.left, top: c.top, width: c.width, height: c.height }];
    const X = c.left + this.EDGE, Y = c.top + this.EDGE, W = c.width - 2 * this.EDGE, H = c.height - 2 * this.EDGE, G = this.GAP;
    if (layout.startsWith("grid") && n > 2) {
      const w = (W - G) / 2, h = (H - G) / 2;
      const cells = n === 4 ? [[0, 0, 1, 1], [1, 0, 1, 1], [0, 1, 1, 1], [1, 1, 1, 1]] : this.GRIDS[layout] || this.GRIDS.grid;
      return cells.map(([x, y, a, b]) => ({ left: X + x * (w + G), top: Y + y * (h + G), width: a > 1 ? W : w, height: b > 1 ? H : h }));
    }
    if (layout === "rows") { const s = (H - G * (n - 1)) / n; return Array.from({ length: n }, (_, i) => ({ left: X, top: Y + i * (s + G), width: W, height: s })); }
    const s = (W - G * (n - 1)) / n;
    return Array.from({ length: n }, (_, i) => ({ left: X + i * (s + G), top: Y, width: s, height: H }));
  },
  // Which order and layout you get when `tab` goes on `side` of `target`.
  // `tab` goes to `side` of `target`, the others keep their places: only `target` gives up room when it can (Hyprland's way).
  plan(tab, base, target, side) {
    base = base.filter(t => t !== tab);
    const before = side === "left" || side === "top", across = side === "left" || side === "right";
    const pair = before ? [tab, target] : [target, tab], i = base.indexOf(target);
    const line = [...base.slice(0, i), ...pair, ...base.slice(i + 1)];
    if (base.length === 1) return { list: line, layout: across ? "columns" : "rows" };
    const was = base.length === 2 && this.layout !== "rows" ? "columns" : this.layout;
    if (was === (across ? "columns" : "rows")) return { list: line, layout: was };
    if (base.length === 2) {
      const other = base[1 - i];
      if (!across) return i ? { list: [other, ...pair], layout: "grid-left" } : { list: [...pair, other], layout: "grid-right" };
      return i ? { list: [other, ...pair], layout: "grid-top" } : { list: [...pair, other], layout: "grid" };
    }
    // Four = 2 x 2: the order where the new tab ends up on the side you chose and the others move least.
    const from = this.geometry(3, was), to = this.geometry(4, "grid"), mid = (r) => [r.left + r.width / 2, r.top + r.height / 2];
    const orders = (a) => a.length < 2 ? [a] : a.flatMap((x, k) => orders([...a.slice(0, k), ...a.slice(k + 1)]).map(o => [x, ...o]));
    const c = this.contentRect();
    const cost = (list) => {
      let sum = 0;
      base.forEach((t, k) => { const [x, y] = mid(from[k]), [p, q] = mid(to[list.indexOf(t)]); sum += Math.abs(x - p) / c.width + Math.abs(y - q) / c.height; });
      const n = list.indexOf(tab), t = list.indexOf(target), dx = n % 2 - t % 2, dy = (n >> 1) - (t >> 1);
      const ok = { left: dx < 0 && !dy, right: dx > 0 && !dy, top: dy < 0 && !dx, bottom: dy > 0 && !dx }[side];
      return sum + (ok ? 0 : 10);
    };
    return { list: orders([tab, ...base]).map(l => [cost(l), l]).reduce((a, b) => b[0] < a[0] ? b : a)[1], layout: "grid" };
  },
  put(el, r) { for (const k of ["left", "top", "width", "height"]) el.style[k] = r[k] + "px"; },
  rectNow(el) { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; },

  // A picture of a tab's page (null when it isn't loaded or takes too long).
  // Remove a tile and free its picture now: a full-size page picture is ~5 MB, and waiting for the garbage collector kept
  // them all (measured 2026-12-20: +5 MB per split).
  bin(el) {
    for (const c of [el, ...el.querySelectorAll("canvas")]) if (c.localName === "canvas") { c.getContext("bitmaprenderer")?.transferFromImageBitmap(null); c.width = c.height = 0; }
    el.remove();
  },
  async snap(tab, ms = 160) {
    const b = tab?.linkedBrowser, wg = b?.browsingContext?.currentWindowGlobal;
    if (!wg || tab.hasAttribute("pending")) return null;
    const bg = document.documentElement.hasAttribute("folio-seethrough") ? "rgba(0,0,0,0)" : "white";
    try {
      const z = window.devicePixelRatio;
      const shot = wg.drawSnapshot(null, z, bg);
      const bmp = await Promise.race([shot, new Promise(r => setTimeout(r, ms, null))]);
      if (!bmp) { shot.then(b => b.close(), () => {}); return null; }   // came too late: let it go at once
      const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      const bw = c.width = bmp.width, bh = c.height = bmp.height;
      c.getContext("bitmaprenderer").transferFromImageBitmap(bmp);   // no copy
      const r = b.getBoundingClientRect();
      c.style.width = (r.width || bw / z) + "px"; c.style.height = (r.width ? r.width * bh / bw : bh / z) + "px";
      return c;
    } catch (e) { return null; }
  },
  makeTile(cls, r) {
    const t = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
    t.className = "folio-tile " + cls;
    this.put(t, r);
    this.layer().append(t);
    return t;
  },
  // The tile of a tab that isn't on screen yet: its page, under its icon and name.
  // Slide something from where it was to where it is now.
  glide(el, a, b) {
    const dx = a.left - b.left, dy = a.top - b.top;
    if (FolioTabDrag.reduced() || Math.abs(dx) + Math.abs(dy) < 1) return null;
    return el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: this.MS, easing: this.EASE });
  },
  chip(tab) {
    const NS = "http://www.w3.org/1999/xhtml", id = document.createElementNS(NS, "div"); id.className = "folio-tile-id";
    const img = document.createElementNS(NS, "img"); img.src = tab.getAttribute("image") || "chrome://global/skin/icons/defaultFavicon.svg";
    const name = document.createElementNS(NS, "span"); name.textContent = FolioSidebar.tabName(tab) || tab.label;
    id.append(img, name);
    return id;
  },
  // Holds a tab's place until its page is there.
  tabTile(tab, r) { const t = this.makeTile("folio-tile-new", r); t.append(this.chip(tab)); return t; },

  // Show `list` in `layout` without doing it yet. `extra(tab, rect)` draws what isn't on screen (default: the tab's tile).
  preview(list, layout, extra = (t, r) => this.tabTile(t, r), side = "right") {
    const vis = this.visible();
    const pv = this._pv ??= { base: new Map(vis.map(t => [t, this.rectNow(this.panel(t))])), tiles: new Map() };
    const key = layout + list.map(t => t.linkedPanel || t).join();
    if (pv.key === key) return;
    pv.key = key; pv.list = list; pv.layout = layout;
    clearTimeout(this._pvEnd);
    document.documentElement.setAttribute("folio-tiling-now", "");
    const geo = this.geometry(list.length, layout);
    for (const t of vis) {
      const i = list.indexOf(t);
      if (i >= 0) this.cut(this.panel(t), pv.base.get(t), geo[i], true);
    }
    list.forEach((t, i) => {
      if (vis.includes(t)) return;
      let tile = pv.tiles.get(t);
      if (tile) { const a = this.rectNow(tile); this.put(tile, geo[i]); this.glide(tile, a, geo[i]); return; }
      tile = extra(t, geo[i]); pv.tiles.set(t, tile);
      const off = { left: "-40px, 0", right: "40px, 0", top: "0, -40px", bottom: "0, 40px" }[side];
      if (!FolioTabDrag.reduced()) tile.animate([{ opacity: 0, transform: `translate(${off}) scale(0.94)` }, { opacity: 1, transform: "none" }], { duration: this.MS, easing: this.EASE });
    });
  },
  // Show `el` (whose real place is `from`) as if it sat at `to`.
  // A live page can't grow before the drop: where its place gets bigger, the page is scaled up to fill it.
  zoom(from, to) { return Math.max(1, to.width / from.width, to.height / from.height); },
  cut(el, from, to, glide) {
    if (!el) return;
    // Only `transform` moves (the compositor does it, 60+ fps). The cut itself is set once: animating clip-path redraws the page every frame.
    const z = this.zoom(from, to);
    el.style.transformOrigin = "0 0";
    if (!el.style.transform) { el.style.transform = "translate(0px, 0px) scale(1)"; el.getBoundingClientRect(); }
    el.style.transition = glide && !FolioTabDrag.reduced() ? `transform ${this.MS}ms ${this.EASE}` : "none";
    el.style.transform = `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${z})`;
    el.style.clipPath = `inset(0px ${Math.max(0, from.width - to.width / z)}px ${Math.max(0, from.height - to.height / z)}px 0px round ${10 / z}px)`;
  },
  uncut(el) { if (el) for (const k of ["transition", "transform", "transform-origin", "clip-path"]) el.style.removeProperty(k); },
  endPreview() {
    const pv = this._pv;
    if (!pv) return;
    this._pv = null;
    for (const [t, r] of pv.base) this.cut(this.panel(t), r, r, true);
    for (const tile of pv.tiles.values()) {
      tile.style.pointerEvents = "none";
      const a = tile.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.94)" }], { duration: 180, easing: "ease-out", fill: "forwards" });
      a.onfinish = () => this.bin(tile);
    }
    this._pvEnd = setTimeout(() => {
      if (this._pv) return;
      for (const t of pv.base.keys()) this.uncut(this.panel(t));
      document.documentElement.removeAttribute("folio-tiling-now");
    }, this.MS + 20);
  },

  // Run `change` (it may take a few frames) and glide every pane from its old place to its new one. One at a time.
  // `rebuild`: the split is taken apart and put together again (3 or 4 panes): pictures of the panes cover that moment.
  tween(change, rebuild = false) {
    const run = () => this._tween(change, rebuild).catch(e => console.warn("Folio split:", e));
    return this._queue = (this._queue || Promise.resolve()).then(run);
  },
  async _tween(change, rebuild) {
    const S = FolioSidebar, root = document.documentElement;
    const tiles = this._held || new Map(); this._held = null;
    if (FolioTabDrag.reduced()) { this.endPreview(); await change(); for (const o of tiles.values()) this.bin(o); S._layoutSig = null; S.renderTabs(); this.refresh(); return; }
    S._holdRender = true;
    root.setAttribute("folio-tiling-now", "");
    const pv = this._pv, old = new Map(), covers = [], vis = this.visible();
    try {
      for (const t of vis) old.set(t, this.rectNow(this.panel(t)));   // where you see it now (a preview's move included)
      if (pv) {
        const geo = this.geometry(pv.list.length, pv.layout);
        pv.list.forEach((t, i) => { if (old.has(t)) old.set(t, geo[i]); });
        for (const [t, o] of pv.tiles) tiles.set(t, o);
      }
      if (rebuild && vis.length > 1) {
        const snaps = await Promise.all(vis.map(t => this.snap(t, 90)));
        vis.forEach((t, k) => { const o = this.makeTile("folio-tile-old", old.get(t)); if (snaps[k]) o.append(snaps[k]); covers.push(o); });
      }
      this._pv = null; clearTimeout(this._pvEnd);
      await change();
      for (const t of vis) this.uncut(this.panel(t));
    } finally { S._holdRender = false; }
    S._layoutSig = null;
    S.renderTabs();
    for (const o of covers) this.bin(o);
    const now = this.visible(), jobs = [];
    const ready = (t) => { const b = t.linkedBrowser; return !b.isRemoteBrowser || b.frameLoader?.remoteTab?.hasLayers; };
    for (const t of now) {
      const el = this.panel(t), r = this.rectNow(el), a = old.get(t);
      if (a) { const g = this.glide(el, a, r); if (g) jobs.push(g.finished); continue; }
      // New here: its place is held by a tile, which gives way as soon as the page has something to show.
      let tile = tiles.get(t); tiles.delete(t);
      if (tile) { const b = this.rectNow(tile); this.put(tile, r); const g = this.glide(tile, b, r); if (g) jobs.push(g.finished); }
      else tile = this.tabTile(t, r);
      jobs.push((async () => {
        for (const t0 = performance.now(); !ready(t) && performance.now() - t0 < 500;) await new Promise(requestAnimationFrame);
        const f = tile.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: "ease-out", fill: "forwards" });
        await f.finished; this.bin(tile);
      })());
    }
    for (const o of tiles.values()) this.bin(o);
    await Promise.race([Promise.allSettled(jobs), new Promise(r => setTimeout(r, 1200))]);
    if (!this._pv) root.removeAttribute("folio-tiling-now");
    this.refresh();
  },
  // A pane's tab was closed (Ctrl+W): the others grow into its place.
  onClose(tab) {
    if (!tab.splitview || tab.splitview !== gBrowser.selectedTab.splitview || this._pv || FolioTabDrag.reduced()) return;
    const was = new Map(this.current().filter(t => t !== tab).map(t => [t, this.rectNow(this.panel(t))]));
    let n = 0;
    const go = () => {
      const [t0, r0] = [...was][0] || [];
      if (!t0 || ++n > 30) return;
      const q = this.rectNow(this.panel(t0));
      if (Math.abs(q.width - r0.width) + Math.abs(q.height - r0.height) < 2) { requestAnimationFrame(go); return; }
      for (const [t, a] of was) { const el = this.panel(t), b = el && this.rectNow(el); if (b?.width) this.glide(el, a, b); }
    };
    requestAnimationFrame(go);
  },

  // ---- Picker (Ctrl+Alt+V): the page moves aside and the gap asks which tab. The tab you used last is already chosen, so
  // Ctrl+Alt+V, Enter = "split with the last tab". Type to search, arrows to move, Tab to put it on another side. ----
  recent() {
    const out = new Set(this.visible());
    return FolioSidebar.liveTabs(FolioSidebar.currentSpaceId()).filter(t => !t.pinned && !out.has(t)).sort((a, b) => b.lastAccessed - a.lastAccessed);
  },
  openPicker() {
    if (this._pick) { this.closePicker(); return; }
    const cur = gBrowser.selectedTab, panes = this.visible();
    if (cur.pinned) { window.FolioToast?.show("Pinned tabs can't be split"); return; }
    if (panes.length >= this.MAX) { window.FolioToast?.show("Split view holds up to 4 tabs"); return; }
    const NS = "http://www.w3.org/1999/xhtml", h = (n, c, ...k) => { const e = document.createElementNS(NS, n); if (c) e.className = c; e.append(...k); return e; };
    const SIDES = ["right", "bottom", "left", "top"], ph = {};   // ph = the empty place in the plan
    const P = this._pick = { side: "right", sel: 0, rows: [] };
    const input = h("input", "folio-pick-input"); input.type = "text"; input.placeholder = "Search tabs"; input.setAttribute("aria-label", "Search tabs");
    const sides = h("div", "folio-pick-sides"), ul = h("div", "folio-pick-list");
    ul.setAttribute("role", "listbox");
    for (const s of ["left", "top", "bottom", "right"]) {
      const b = h("button", "folio-pick-side", h("i")); b.type = "button"; b.dataset.side = s; b.tabIndex = -1;
      b.title = { left: "Left", top: "Above", bottom: "Below", right: "Right" }[s];
      b.addEventListener("mousedown", e => e.preventDefault());
      b.addEventListener("click", () => setSide(s));
      sides.append(b);
    }
    const box = h("div", "folio-pick", h("div", "folio-pick-top", input, sides), ul);
    const mark = () => { P.rows.forEach((r, i) => r.el.toggleAttribute("selected", i === P.sel)); P.rows[P.sel]?.el.scrollIntoView({ block: "nearest" }); };
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      const tabs = this.recent().filter(t => !q || ((FolioSidebar.tabName(t) || t.label) + " " + (t.linkedBrowser?.currentURI?.spec || "")).toLowerCase().includes(q));
      P.rows = [...tabs.map(tab => ({ tab, name: FolioSidebar.tabName(tab) || tab.label, icon: tab.getAttribute("image") || "chrome://global/skin/icons/defaultFavicon.svg" })),
        { tab: null, name: "New tab", icon: "chrome://global/skin/icons/plus.svg" }];
      P.sel = 0;
      ul.replaceChildren(...P.rows.map((r, i) => {
        const img = h("img"); img.src = r.icon;
        r.el = h("div", "folio-pick-row", img, h("span", null, r.name)); r.el.setAttribute("role", "option");
        r.el.addEventListener("mousedown", e => e.preventDefault());
        r.el.addEventListener("pointermove", () => { if (P.sel !== i) { P.sel = i; mark(); } });
        r.el.addEventListener("click", () => choose(r));
        return r.el;
      }));
      mark();
    };
    const show = () => {
      const p = this.plan(ph, panes, cur, P.side);
      this.preview(p.list, p.layout, (_, r) => { const t = this.makeTile("folio-tile-pick", r); t.append(box); return t; }, P.side);
      for (const b of sides.children) b.toggleAttribute("selected", b.dataset.side === P.side);
    };
    const setSide = (s) => { P.side = s; show(); input.focus(); };
    const choose = (r) => {
      let tab = r?.tab;
      P.done = true; this.closePicker(true);
      if (!tab) {
        tab = gBrowser.addTrustedTab(Services.prefs.getStringPref("browser.newtab.url", "about:newtab") || "about:newtab");
        FolioSidebar.setTabSpace(tab, FolioSidebar.currentSpaceId());
      }
      const p = this.plan(tab, panes, cur, P.side);
      // The picker's place becomes the tab's, right where it is.
      const pv = this._pv, pick = pv?.tiles.get(ph);
      if (pick) { pv.tiles.delete(ph); const n = this.tabTile(tab, this.rectNow(pick)); this.bin(pick); pv.tiles.set(tab, n); pv.list = p.list; }
      this.adopt(tab, cur);
      this.tween(() => this.arrange(p.list, p.layout, tab), p.list.length > 2);
    };
    input.addEventListener("input", draw);
    input.addEventListener("keydown", (e) => {
      const n = P.rows.length, go = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (go) { P.sel = (P.sel + go + n) % n; mark(); }
      else if (e.key === "Tab") setSide(SIDES[(SIDES.indexOf(P.side) + (e.shiftKey ? 3 : 1)) % 4]);
      else if (e.key === "Enter") choose(P.rows[P.sel]);
      else if (e.key === "Escape") this.closePicker();
      else return;
      e.preventDefault(); e.stopPropagation();
    });
    P.away = (e) => { if (!box.contains(e.target)) this.closePicker(); };
    window.addEventListener("pointerdown", P.away, true);
    draw(); show(); input.focus();
    P.box = box;
  },
  closePicker(keep = false) {
    const P = this._pick;
    if (!P) return;
    this._pick = null;
    window.removeEventListener("pointerdown", P.away, true);
    if (keep) return;
    this.endPreview();
    gBrowser.selectedBrowser.focus();
  },
  // A tab that joins a split also joins the folder that split is in.
  adopt(tab, target) {
    const S = FolioSidebar, f = S.tabFolder(target);
    if (S.tabFolder(tab) !== f) { S.setTabFolder(tab, f); S.pruneFolders(); }
  },
  // Dropped on a split's row in the sidebar: it joins that split, on its right.
  join(tab, target) {
    const panes = this.panesOf(target);
    if (panes.length >= this.MAX) { window.FolioToast?.show("Split view holds up to 4 tabs"); FolioSidebar.renderTabs(); return; }
    const p = this.plan(tab, panes, panes.at(-1), "right");
    this.adopt(tab, target);
    this.tween(() => this.arrange(p.list, p.layout, tab), p.list.length > 2);
  },

  // ---- Drag and drop onto the page ----
  rectOf(tab) {
    const panel = document.getElementById(tab.linkedPanel);
    const box = panel?.querySelector(".browserContainer") || panel;
    const r = box?.getBoundingClientRect();
    return r && r.width ? r : null;
  },
  contentRect() {
    return document.getElementById("tabbrowser-tabpanels")?.getBoundingClientRect();
  },
  overSidebar(x, y) {
    const sb = document.getElementById("folio-sidebar");
    if (!sb || sb.hidden || !sb.getBoundingClientRect().width) return false;
    const r = sb.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  },
  layer() {
    if (this._layer?.isConnected) return this._layer;
    const NS = "http://www.w3.org/1999/xhtml";
    const L = document.createElementNS(NS, "div");
    L.id = "folio-split-layer";
    document.documentElement.append(L);
    this._layer = L;
    return L;
  },
  arrow() {
    const NS = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", "30"); s.setAttribute("height", "30");
    s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "2.2");
    s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round");
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", "M5 12h14M13 6l6 6-6 6"); // points right; rotated per side
    s.append(p);
    return s;
  },
  // Dragging `tab` over the page: the pane under the pointer shows its four places (arrows). Near one, that place lights up
  // and letting go puts the tab there. In the middle nothing is chosen. The pages stay still until the drop.
  hover(tab, x, y) {
    const cur = gBrowser.selectedTab, panes = this.current(), c = this.contentRect();
    const no = () => { this._drop = null; this.showPlaces(null); return false; };
    if (tab.pinned || cur.pinned || x < c.left || x > c.right || y < c.top || y > c.bottom) return no();
    if (panes.length >= this.MAX && !panes.includes(tab)) return no();
    let base, target, r;
    if (!panes.length && tab === cur) {
      // The tab you're on, dragged onto its own page: it takes that side, the tab you used before it takes the rest.
      target = this.recent()[0];
      if (!target) return no();
      base = [target]; r = this.rectNow(this.panel(cur));
    } else {
      base = panes.length ? panes.filter(t => t !== tab) : [cur];
      target = base.find(t => { const q = this.rectNow(this.panel(t)); return q && x >= q.left && x <= q.left + q.width && y >= q.top && y <= q.top + q.height; });
      if (!target) return no();
      r = this.rectNow(this.panel(target));
    }
    const d = { left: (x - r.left) / r.width, top: (y - r.top) / r.height };
    d.right = 1 - d.left; d.bottom = 1 - d.top;
    const o = this._drop?.target === target ? this._drop.side : null;
    let side = ["left", "right", "top", "bottom"].reduce((a, b) => d[b] < d[a] ? b : a);
    if (o && d[o] < d[side] + 0.05) side = o;          // no flicker on the diagonals
    if (d[side] > (o ? 0.36 : 0.32)) side = null;      // the middle: nothing chosen
    this._drop = { tab, base, target, side };
    this.showPlaces(r, side);
    return !!side;
  },
  showPlaces(r, side = null) {
    let P = this._places;
    if (!r) { P?.classList.remove("on"); return; }
    if (!P?.isConnected) {
      const NS = "http://www.w3.org/1999/xhtml", div = (c) => { const e = document.createElementNS(NS, "div"); e.className = c; return e; };
      P = this._places = div("folio-places");
      P.append(div("folio-place-zone"));
      for (const s of ["left", "right", "top", "bottom"]) { const a = div("folio-place"); a.dataset.side = s; a.append(this.arrow()); P.append(a); }
      this.layer().prepend(P);
      P.getBoundingClientRect();
    }
    this.put(P, r);
    P.classList.add("on");
    if (side) P.setAttribute("side", side); else P.removeAttribute("side");
  },
  clear() {
    document.getElementById("folio-sidebar")?.removeAttribute("folio-split-out");
    this._drop = null;
    this.showPlaces(null);
    this.endPreview();
  },
  // Drop on a lit place: the place turns into the page.
  drop() {
    const d = this._drop;
    if (!d?.side) return false;
    const q = this._places.querySelector(".folio-place-zone").getBoundingClientRect();
    this._places.remove();   // at once: from here on the lit place is a tile that becomes the page
    this.clear();
    const p = this.plan(d.tab, d.base, d.target, d.side);
    if (!this.visible().includes(d.tab)) (this._held = new Map()).set(d.tab, this.makeTile("folio-tile-lit", q));
    this.adopt(d.tab, d.target);
    this.tween(() => this.arrange(p.list, p.layout, d.tab), p.list.length > 2);
    return true;
  },

  // ---- Grips: one per pane, at its top edge, to move it or drag it back to the sidebar ----
  refresh() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      const panes = this.current();
      const L = this.layer();
      const old = [...L.querySelectorAll(".folio-split-grip")];
      const show = panes.length >= 2 && !document.fullscreenElement && !document.documentElement.hasAttribute("inDOMFullscreen");
      if (!show) { old.forEach(g => g.remove()); return; }
      const byTab = new Map(old.map(g => [g._tab, g]));
      for (const tab of panes) {
        let g = byTab.get(tab);
        if (!g) g = this.makeGrip(tab);
        byTab.delete(tab);
        const r = this.rectOf(tab);
        if (!r) { g.style.display = "none"; continue; }
        g.style.display = "";
        g.style.left = (r.left + r.width / 2) + "px";
        g.style.top = (r.top + 1) + "px";
        g.toggleAttribute("selected", tab === gBrowser.selectedTab);
      }
      for (const g of byTab.values()) g.remove();
    });
  },
  makeGrip(tab) {
    const g = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
    g.className = "folio-split-grip";
    g._tab = tab;
    g.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      try { g.setPointerCapture(e.pointerId); } catch (err) {}
      const start = { x: e.clientX, y: e.clientY };
      let dragging = false, chip = null;
      const sb = document.getElementById("folio-sidebar");
      const move = (ev) => {
        if (!dragging) {
          if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
          dragging = true;
          g.classList.add("dragging");
          chip = this.chip(tab); chip.classList.add("folio-grip-chip"); this.layer().append(chip);
        }
        chip.style.transform = `translate(${ev.clientX + 14}px, ${ev.clientY + 10}px)`;
        if (this.overSidebar(ev.clientX, ev.clientY)) {
          this._drop = { out: tab };
          this.showPlaces(null);
          sb?.setAttribute("folio-split-out", "true");
          return;
        }
        sb?.removeAttribute("folio-split-out");
        this.hover(tab, ev.clientX, ev.clientY);
      };
      const up = () => {
        g.removeEventListener("pointermove", move);
        g.removeEventListener("pointerup", up);
        g.removeEventListener("pointercancel", up);
        g.classList.remove("dragging"); chip?.remove();
        if (!dragging) { this.clear(); gBrowser.selectedTab = tab; return; }
        const d = this._drop;
        if (d?.out) { this.clear(); this.takeOut(d.out); return; }
        if (!this.drop()) this.clear();
      };
      g.addEventListener("pointermove", move);
      g.addEventListener("pointerup", up);
      g.addEventListener("pointercancel", up);
    });
    this.layer().append(g);
    return g;
  },

  init() {
    // Like FolioSidebar.init: wait for the tab browser. (Throwing here stopped every Folio script loaded after this
    // file, 2026-11-27: global-scripts.js loads them in a chain.)
    if (typeof gBrowser == "undefined" || !gBrowser?.tabContainer) { setTimeout(() => this.init(), 100); return; }
    const mk = (id, fn) => {
      if (document.getElementById(id)) return;
      const c = document.createXULElement("command");
      c.id = id;
      c.addEventListener("command", fn);
      (document.getElementById("mainCommandSet") || document.documentElement).append(c);
    };
    mk("Folio:SplitLayout", () => this.cycleLayout());
    mk("Folio:SplitRotate", () => this.rotate());
    mk("Folio:SplitFocusNext", () => this.focusNext(1));
    mk("Folio:SplitClose", () => this.unsplit());
    const r = () => this.refresh();
    gBrowser.tabContainer.addEventListener("TabClose", (e) => this.onClose(e.target));
    gBrowser.tabContainer.addEventListener("TabSelect", () => { if (this._pick) this.closePicker(); });
    // Firefox's "open a tab beside this one" page (its own purple gradient) is replaced by Folio's picker.
    if (window.BrowserCommands) BrowserCommands.addTabSplitView = () => this.openPicker();
    if (window.BrowserCommands) BrowserCommands.separateTabSplitView = () => this.unsplit();
    for (const ev of ["TabSelect", "TabSplitViewActivate", "SplitViewCreated", "TabClose", "TabMove"]) gBrowser.tabContainer.addEventListener(ev, r);
    window.addEventListener("resize", r);
    window.addEventListener("fullscreen", r);
    const ro = new ResizeObserver(r);
    const tp = document.getElementById("tabbrowser-tabpanels");
    if (tp) ro.observe(tp);
    const sb = document.getElementById("folio-sidebar");
    if (sb) ro.observe(sb);
    Services.prefs.addObserver("folio.split.layout", r);
    // The panes change size when the layout changes (and while the sidebar animates): follow for a moment.
    const follow = () => { let n = 0; const step = () => { this.refresh(); if (++n < 24) setTimeout(step, 16); }; step(); };
    Services.prefs.addObserver("folio.split.layout", follow);
    window.addEventListener("unload", () => {
      Services.prefs.removeObserver("folio.split.layout", r);
      Services.prefs.removeObserver("folio.split.layout", follow);
      ro.disconnect();
    }, { once: true });
    this.refresh();
  },
};


FolioSidebar.init();
try { FolioSplit.init(); } catch (e) { console.error("FolioSplit:", e); }

/* ---- Folio command bar (2026-12-15, Sammy said yes: Arc's command bar is what Arc users miss most) ----
   Ctrl+K (rebindable: key_folioCommandBar). One box: actions, open tabs in every space, spaces, "move this tab to …",
   and at the bottom "search / go to" whatever was typed. Arrow keys + Enter, Escape closes. No guide text. */
window.FolioCommand = {
  open() {
    if (document.getElementById("folio-cmd")) { this.close(); return; }
    const S = FolioSidebar, G = gBrowser, P = Services.prefs;
    const tab = G.selectedTab;
    // Same prefs as the welcome tour's layout step.
    const layout = (id) => () => {
      P.setBoolPref("folio.island", id === "island"); P.setBoolPref("folio.sidebar.hidden", id === "compact");
      P.setBoolPref("folio.toolbar.sidebar", id === "vertical"); P.setBoolPref("folio.toolbar.bottom", false);
    };
    // <command> elements need doCommand(); goDoCommand only reaches controllers (it silently did nothing for them).
    const cmd = (id) => { const c = document.getElementById(id); if (c) c.doCommand(); else goDoCommand(id); };
    const runKey = (id) => { const k = document.getElementById(id), c = k?.getAttribute("command"); if (c) cmd(c); else k?.doCommand?.(); };
    const A = (label, run, keys = "") => ({ kind: "Action", label, keys, run });
    const actions = [
      A("New tab", () => BrowserCommands.openTab(), "open"),
      A("New window", () => OpenBrowserWindow()),
      A("New private window", () => OpenBrowserWindow({ private: true }), "incognito"),
      A("New space", () => S.openSpaceCreation(), "create workspace"),
      A("Close tab", () => G.removeTab(G.selectedTab)),
      A("Reopen closed tab", () => cmd("History:UndoCloseTab"), "undo restore"),
      A("Duplicate tab", () => { G.selectedTab = G.duplicateTab(tab); }),
      A(tab.pinned ? "Unpin tab" : "Pin tab", () => { tab.pinned ? G.unpinTab(tab) : G.pinTab(tab); S.renderTabs(); }),
      A(tab.muted ? "Unmute tab" : "Mute tab", () => tab.toggleMuteAudio(), "sound audio"),
      A("Copy link", () => window.FolioActions?.copyURL(false), "url address"),
      A("Copy link as Markdown", () => window.FolioActions?.copyURL(true), "url"),
      A("Reload", () => cmd("Browser:Reload"), "refresh"),
      A("Find in page", () => gLazyFindCommand("onFindCommand"), "search text"),
      // Only what fits right now: splitting when there is room, the rest only inside a split (2026-12-20).
      ...(tab.pinned || FolioSplit.current().length >= FolioSplit.MAX ? [] : [A(tab.splitview ? "Split view: add another tab" : "Split view: open a tab beside this one", () => FolioSplit.openPicker(), "side by side tile")]),
      ...(tab.splitview ? [
        ...FolioSplit.layoutsFor(FolioSplit.current().length).filter(l => l !== FolioSplit.layout).map(l => A("Split layout: " + FolioSplit.NAMES[l], () => FolioSplit.setLayout(l), "tile columns rows")),
        A(FolioSplit.current().length === 2 ? "Swap split tabs" : "Rotate split tabs", () => FolioSplit.rotate(), "switch sides"),
        ...(FolioSplit.current().length > 2 ? [A("Take this tab out of the split", () => FolioSplit.takeOut(tab))] : []),
        A("Close split view", () => FolioSplit.unsplit(tab), "unsplit separate")] : []),
      ...[["off", "in place"], ["typing", "floating when typing"], ["always", "always floating"]].filter(([v]) => v !== P.getStringPref("folio.urlbar.float", "off"))
        .map(([v, t]) => A("Address bar: " + t, () => P.setStringPref("folio.urlbar.float", v), "url spotlight middle center")),
      A(P.getBoolPref("folio.sidebar.icons", false) ? "Sidebar: show tab names" : "Sidebar: icons only", () => P.setBoolPref("folio.sidebar.icons", !P.getBoolPref("folio.sidebar.icons", false)), "rail narrow compact"),
      A(P.getBoolPref("folio.hide.linkaddress", false) ? "Show link addresses in the corner" : "Hide link addresses in the corner", () => P.setBoolPref("folio.hide.linkaddress", !P.getBoolPref("folio.hide.linkaddress", false)), "status url hover"),
      A("Zoom in", () => FullZoom.enlarge(), "bigger"), A("Zoom out", () => FullZoom.reduce(), "smaller"), A("Reset zoom", () => FullZoom.reset()),
      A("Layout: Vertical", layout("vertical"), "sidebar"), A("Layout: Horizontal", layout("horizontal"), "top bar"),
      A("Layout: Compact", layout("compact"), "hide sidebar"), A("Layout: Island", layout("island"), "pill floating"),
      A("Show or hide the sidebar", () => cmd("Folio:ToggleSidebar")),
      A(P.getBoolPref("folio.seethrough", false) ? "Turn off see-through" : "Turn on see-through", () => P.setBoolPref("folio.seethrough", !P.getBoolPref("folio.seethrough", false)), "glass transparent blur"),
      A("Settings", () => openTrustedLinkIn("about:folio", "tab"), "preferences options"),
      A("Downloads", () => S.toggleView("downloads")), A("History", () => S.toggleView("history")),
      A("Archived tabs", () => S.toggleView("archive"), "auto archive closed old"),
      ...[[0, "off"], [12, "after 12 hours"], [24, "after a day"], [168, "after a week"]].map(([h, t]) =>
        A("Auto-archive: " + t, () => P.setIntPref("folio.archive.hours", h), "archive close old tabs")),
      A("Bookmarks", () => PlacesCommandHook.showPlacesOrganizer("AllBookmarks")),
      A("Add-ons and themes", () => BrowserAddonUI.openAddonsMgr(), "extensions"),
      A("Print", () => PrintUtils.startPrintWindow(G.selectedBrowser.browsingContext)),
      A("Check for updates", () => openAboutDialog(), "update version"),
      A("What's new in Folio", () => S.showWhatsNew("menu"), "changelog release notes"),
    ];
    const spaces = S.spaces();
    const items = [
      ...spaces.filter(s => s.id !== S.currentSpaceId()).map(s => ({ kind: "Space", label: "Go to " + (s.name || "space"), keys: "switch", run: () => S.switchSpace(s.id) })),
      ...spaces.filter(s => s.id !== S.tabSpace(tab) && S.tabSpace(tab) !== S.SHARED).map(s => ({ kind: "Space", label: "Move tab to " + (s.name || "space"), keys: "send", run: () => S.moveTabToSpace(tab, s.id) })),
      ...actions,
      ...G.tabs.filter(t => !t.folioPlaceholder && !t.closing && t !== tab).map(t => ({
        kind: "Tab", label: S.tabName?.(t) || t.label || "Tab", keys: (t.linkedBrowser?.currentURI?.spec || "") + " " + (spaces.find(s => s.id === S.tabSpace(t))?.name || ""),
        run: () => { const sp = S.tabSpace(t); if (sp && sp !== S.SHARED && sp !== S.currentSpaceId()) S.switchSpace(sp); G.selectedTab = t; } })),
    ];
    const box = S.el("div", { id: "folio-cmd", class: "folio-cmd", role: "dialog" });
    const input = S.el("input", { class: "folio-cmd-input", type: "text", spellcheck: "false", "aria-label": "Command bar" });
    const list = S.el("div", { class: "folio-cmd-list", role: "listbox" });
    box.append(S.el("div", { class: "folio-cmd-card" }, input, list));
    let shown = [], sel = 0;
    // Subsequence match, earlier and tighter = better; word starts count double.
    const score = (q, text) => {
      text = text.toLowerCase(); let i = 0, s = 0, last = -2;
      for (const ch of q) { const j = text.indexOf(ch, i); if (j < 0) return -1; s += (j === last + 1 ? 3 : 1) + (j === 0 || /\W/.test(text[j - 1]) ? 2 : 0); last = j; i = j + 1; }
      // A real substring beats scattered letters ("robot" = the about:robots tab, not "Reopen clOsed taB").
      const at = text.indexOf(q);
      if (at >= 0) s += 30 + (at === 0 || /\W/.test(text[at - 1]) ? 10 : 0);
      return s - last * 0.01;
    };
    const go = (text) => {
      const t = text.trim(); if (!t) return;
      let uri = null;
      if (/^\S+\.\S+$|^\w+:\/\//.test(t) || /^localhost(:\d+)?/.test(t)) { try { uri = Services.uriFixup.getFixupURIInfo(t, 0).preferredURI; } catch (e) {} }
      if (uri) { openTrustedLinkIn(uri.spec, "tab"); return; }
      gURLBar.value = t; gURLBar.handleCommand(new KeyboardEvent("keydown", { altKey: true }));
    };
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      shown = q ? items.map(it => ({ it, s: Math.max(score(q, it.label), score(q, it.label + " " + it.keys) - 1) })).filter(x => x.s >= 0).sort((a, b) => b.s - a.s).slice(0, 9).map(x => x.it)
                : items.filter(it => it.kind !== "Tab").slice(0, 3).concat(items.filter(it => it.kind === "Tab").slice(0, 5));
      if (q) shown.push({ kind: "Go", label: input.value.trim(), run: () => go(input.value) });
      sel = Math.min(sel, Math.max(0, shown.length - 1));
      list.replaceChildren(...shown.map((it, i) => {
        const row = S.el("button", { class: "folio-cmd-row" + (i === sel ? " sel" : ""), role: "option", tabindex: "-1" },
          S.el("span", { class: "folio-cmd-kind" }, it.kind === "Go" ? "Search" : it.kind), S.el("span", { class: "folio-cmd-label" }, it.label));
        row.addEventListener("mousemove", () => { if (sel !== i) { sel = i; mark(); } });
        row.addEventListener("click", () => pick(i));
        return row;
      }));
    };
    const mark = () => [...list.children].forEach((r, i) => r.classList.toggle("sel", i === sel));
    const pick = (i) => { const it = shown[i]; this.close(); if (it) try { it.run(); } catch (e) { console.error("Folio command bar:", e); } };
    input.addEventListener("input", () => { sel = 0; draw(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % Math.max(1, shown.length); mark(); list.children[sel]?.scrollIntoView({ block: "nearest" }); }
      else if (e.key === "Enter") { e.preventDefault(); pick(sel); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); this.close(); }
    });
    box.addEventListener("pointerdown", (e) => { if (e.target === box) this.close(); });
    document.documentElement.append(box);
    draw();
    input.focus();
  },
  close() {
    const box = document.getElementById("folio-cmd");
    if (!box) return;
    box.classList.add("closing");
    setTimeout(() => box.remove(), 140);
    gBrowser.selectedBrowser?.focus();
  },
};


/* ---- Auto-archive (2026-12-15, Arc's best idea, Sammy: yes): tabs nobody opened for folio.archive.hours (0 = off) close
   into an Archived list (sidebar view, ≡ > Archived tabs, Ctrl+K). Never: pinned/Essentials, tabs in folders, the
   selected tab, tabs playing sound or sharing, private windows. Click a row to bring the tab back into its space. ---- */
window.FolioArchive = {
  FILE: PathUtils.join(PathUtils.profileDir, "folio-archive.json"),
  MAX: 300,
  async load() { try { return JSON.parse(await IOUtils.readUTF8(this.FILE)); } catch (e) { return []; } },
  async save(list) { await IOUtils.writeUTF8(this.FILE, JSON.stringify(list.slice(0, this.MAX)), { tmpPath: this.FILE + ".tmp" }); },
  async sweep() {
    const hours = Services.prefs.getIntPref("folio.archive.hours", 0);
    if (!hours || PrivateBrowsingUtils.isWindowPrivate(window) || document.documentElement.hasAttribute("folio-little")) return 0;
    const S = FolioSidebar, cutoff = Date.now() - hours * 3600000, out = [];
    for (const t of [...gBrowser.tabs]) {
      if (t.pinned || t.selected || t.closing || t.folioPlaceholder || S.tabFolder?.(t)) continue;
      if (t.hasAttribute("soundplaying") || t.hasAttribute("sharing") || t.hasAttribute("pictureinpicture")) continue;
      if ((t.lastAccessed || Date.now()) > cutoff) continue;
      const url = t.linkedBrowser?.currentURI?.spec || "";
      if (!/^(https?|file):/.test(url)) continue;
      out.push({ url, title: S.tabName?.(t) || t.label || url, space: S.tabSpace(t), at: Date.now() });
      gBrowser.removeTab(t, { animate: false, skipPermitUnload: false });
    }
    if (out.length) { const list = await this.load(); await this.save(out.concat(list)); if (S.current === "archive") S.toggleView("archive"), S.toggleView("archive"); }
    return out.length;
  },
  async restore(i) {
    const list = await this.load(), e = list[i];
    if (!e) return;
    list.splice(i, 1); await this.save(list);
    const S = FolioSidebar;
    if (e.space && S.spaces().some(s => s.id === e.space) && e.space !== S.currentSpaceId()) S.switchSpace(e.space);
    openTrustedLinkIn(e.url, "tab");
  },
};
FolioSidebar.buildArchive = async function (view) {
  const list = await FolioArchive.load();
  const box = this.el("div", { class: "folio-view-list" });
  let lastDay = null;
  list.forEach((e, i) => {
    const day = this.dayTitle(e.at);
    if (day !== lastDay) { box.append(this.el("div", { class: "folio-view-day" }, day)); lastDay = day; }
    let host = e.url; try { host = new URL(e.url).host; } catch (er) {}
    const icon = this.el("img", { class: "folio-view-row-icon", src: "page-icon:" + e.url, alt: "" });
    icon.addEventListener("error", () => { icon.src = "chrome://global/skin/icons/defaultFavicon.svg"; }, { once: true });
    box.append(this.el("button", { class: "folio-view-row folio-view-row-iconed", title: e.url, onclick: async () => { await FolioArchive.restore(i); this.toggleView("archive"); } },
      icon, this.el("span", { class: "folio-view-row-title" }, e.title), this.el("span", { class: "folio-view-row-sub" }, host)));
  });
  const hours = Services.prefs.getIntPref("folio.archive.hours", 0);
  const seg = this.el("div", { class: "folio-archive-when" }, ...[[0, "Off"], [12, "12 h"], [24, "1 day"], [168, "1 week"]].map(([h, t]) =>
    this.el("button", { class: h === hours ? "on" : "", onclick: () => { Services.prefs.setIntPref("folio.archive.hours", h); this.toggleView("archive"); this.toggleView("archive"); } }, t)));
  if (!list.length) box.append(this.el("div", { class: "folio-view-empty" }, "Nothing archived."));
  view.replaceChildren(this.viewHeader("Archived tabs"), seg, box);
};
{
  const t = setInterval(() => FolioArchive.sweep().catch(e => console.error("Folio archive:", e)), 600000);
  setTimeout(() => FolioArchive.sweep().catch(() => {}), 60000);
  window.addEventListener("unload", () => clearInterval(t), { once: true });
}


/* (Your own CSS for Folio itself was removed on 2026-12-16: Sammy changed his mind, do not add it.) */
