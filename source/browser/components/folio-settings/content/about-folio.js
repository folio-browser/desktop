/* Folio settings. Left: categories and search. Right: one pane at a time.
   Controls write prefs (the browser window reacts at once) or call the browser window's FolioSidebar. */
const prefs = globalThis.Services?.prefs ?? ChromeUtils.importESModule("resource://gre/modules/Services.sys.mjs").Services.prefs;
const SVC = globalThis.Services ?? ChromeUtils.importESModule("resource://gre/modules/Services.sys.mjs").Services;
const wm = SVC.wm;

// See-through window: this page lets the glass show (its own panels turn translucent).
const syncSeeThrough = () => document.documentElement.toggleAttribute("seethrough", prefs.getBoolPref("folio.seethrough.active", false));
syncSeeThrough();
// Colors: this page follows the current space (its wallpaper's colors, or the space's own color), live.
const applyPalette = () => {
  let p = null;
  try { p = JSON.parse(prefs.getStringPref("folio.ui.palette", "")); } catch (e) { /* default colors */ }
  const st = document.documentElement.style;
  if (p?.accent) st.setProperty("--accent", p.accent); else st.removeProperty("--accent");
  if (p?.base) st.setProperty("--base", p.base); else st.removeProperty("--base");
};
applyPalette();
prefs.addObserver("folio.ui.palette", applyPalette);
window.addEventListener("unload", () => prefs.removeObserver("folio.ui.palette", applyPalette));
prefs.addObserver("folio.seethrough.active", syncSeeThrough);
window.addEventListener("unload", () => prefs.removeObserver("folio.seethrough.active", syncSeeThrough));

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const SVGNS = "http://www.w3.org/2000/svg";
const ICONS = {
  look: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.6H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="14.5" cy="7.5" r="1"/>',
  tabs: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M7 9v-5"/>',
  keys: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="8" r="1"/><path d="M8 12h8M9 16h6"/>',
  ai: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  sounds: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
  mods: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  community: '<path d="M4 5h16v11H11l-4.5 4V16H4z"/><path d="M8.5 10.5h7"/>',
  sync: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  privacy: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  passwords: '<circle cx="8" cy="12" r="3.5"/><path d="M11.5 12H21M17 12v3M20 12v2"/>',
  appearance: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  downloads: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  tabsbrowsing: '<path d="M5 4l5 16 2.5-6.5L19 11z"/>',
  access: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="7.5" r="1.2"/><path d="M8 10h8M12 10v4l-2.5 4M12 14l2.5 4"/>',
  languages: '<path d="M4 6h10M9 4v2M7 6c.5 3 2.5 5 5 6M13 6c-.5 3-2.5 5-5 6M13 20l4-9 4 9M14.5 17h5"/>',
  perms: '<circle cx="8" cy="8" r="2.5"/><circle cx="16" cy="16" r="2.5"/><path d="M10 8h10M4 16h10"/>',
  perf: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-6"/><circle cx="12" cy="17" r="1"/>',
  about: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>',
  ext: '<path d="M10 4h4v3a2 2 0 1 0 0 4v3h-3a2 2 0 1 1-4 0H4v-4a2 2 0 1 0 0-4V4h6z"/>',
};
const EXTERNAL = '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>';
// Animated icons (Pulsoicon's): the category icons move when you hover them, and the title icon plays once when its pane opens.
let pulso = null;
const PULSO_NAMES = { look: "palette", tabs: "panel-left", keys: "keyboard", mods: "blocks", sounds: "volume-2", ai: "sparkles", sync: "user", search: "search", privacy: "lock",
  passwords: "key-round", appearance: "eye", downloads: "download", tabsbrowsing: "mouse-pointer-2", perf: "gauge", access: "accessibility",
  languages: "languages", perms: "sliders-horizontal", about: "info", ext: "puzzle" };
import("chrome://browser/content/folio-settings/folio-icons.mjs").then((m) => { pulso = m; draw(); }).catch(() => { /* the static icons stay */ });
const icon = (name, cls = "nav-icon", raw) => {
  if (!raw && pulso && PULSO_NAMES[name]) {
    const animated = pulso.makeIcon(document, PULSO_NAMES[name], { size: cls === "pane-icon" ? 24 : 20, strokeWidth: 1.7 });
    if (animated) { animated.classList.add(cls); return animated; }
  }
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = raw || ICONS[name] || "";
  return svg;
};

// The browser window that these settings act on.
const browserWin = () => wm.getMostRecentWindow("navigator:browser");
const folio = () => browserWin()?.FolioSidebar || null;

// ---- Row builders -----------------------------------------------------------------------
// Shown/hidden switch for a browser element. Clearing the user value only shows the element when its default is
// "shown": some are hidden by default (folio.hide.alltabs, folio.hide.sidebartools), and their switch could never
// turn them on. Now the value always matches the switch; a value equal to the default is cleared.
const shownRow = (item) => ({
  kind: "switch", label: item.label, search: item.label,
  get: () => !prefs.getBoolPref("folio.hide." + item.key, false),
  set: (on) => {
    const name = "folio.hide." + item.key;
    let dflt = false;
    try { dflt = SVC.prefs.getDefaultBranch("").getBoolPref(name, false); } catch (e) {}
    if (!on === dflt) prefs.clearUserPref(name); else prefs.setBoolPref(name, !on);
  },
});
const elementsIn = (group) => FOLIO_ELEMENTS.filter(i => i.group === group).map(shownRow);
const prefSwitch = (label, pref, dflt, search) => ({
  kind: "switch", label, search: search || label,
  get: () => prefs.getBoolPref(pref, dflt),
  set: (on) => prefs.setBoolPref(pref, on),
});

// Adult-site blocker (2026-12-05): on is immediate, off waits 24 hours (FolioAdult in FolioBlocker.sys.mjs).
function adultCard() {
  const { FolioAdult } = ChromeUtils.importESModule("resource:///modules/FolioBlocker.sys.mjs");
  const body = el("div", "body");
  const draw = () => {
    body.replaceChildren();
    const on = prefs.getBoolPref("folio.blocker.adult", true);
    const at = FolioAdult.offAt();
    const b = el("button", "row");
    b.type = "button";
    b.setAttribute("role", "switch");
    b.setAttribute("aria-checked", String(on));
    b.append(el("span", "check"), el("span", "row-label", "Block adult sites"));
    b.addEventListener("click", () => {
      if (on) FolioAdult.requestOff();
      else { prefs.setIntPref("folio.blocker.adultOffAt", 0); prefs.setBoolPref("folio.blocker.adult", true); }
      draw();
    });
    body.append(b);
    if (on && at) {
      const when = new Date(at * 1000).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      const row = el("div", "row static");
      row.append(el("span", "row-label", "Switches off " + when));
      const keep = el("button", "row-btn", "Keep it on");
      keep.type = "button";
      keep.addEventListener("click", () => { FolioAdult.cancelOff(); draw(); });
      row.append(keep);
      body.append(row);
    }
  };
  draw();
  const obs = () => draw();
  prefs.addObserver("folio.blocker.adult", obs);
  window.addEventListener("unload", () => prefs.removeObserver("folio.blocker.adult", obs), { once: true });
  return body;
}

// Browser layouts: whole styles, like Zen's (Only Sidebar / Sidebar and Top Toolbar / Collapsed Sidebar).
// Each one is a set of prefs the browser already reads live.
const LAYOUTS = [
  { id: "vertical", name: "Vertical", desc: "A sidebar with the address bar inside it. No top bar." },
  { id: "horizontal", name: "Horizontal", desc: "A top bar across the window, with the sidebar beside the page." },
  { id: "compact", name: "Compact", desc: "The sidebar is hidden. Only the top bar and the page." },
  { id: "island", name: "Island", desc: "The address bar floats over the page as a small pill, and opens wide when you use it." },
];
const currentLayout = () => {
  if (prefs.getBoolPref("folio.island", false)) return "island";
  if (prefs.getBoolPref("folio.sidebar.hidden", false)) return "compact";
  return prefs.getBoolPref("folio.toolbar.sidebar", false) ? "vertical" : "horizontal";
};
function setLayout(id) {
  prefs.setBoolPref("folio.island", id === "island");
  prefs.setBoolPref("folio.sidebar.hidden", id === "compact");
  prefs.setBoolPref("folio.toolbar.sidebar", id === "vertical");
  prefs.setBoolPref("folio.toolbar.bottom", false);
}

// Small schematic of each layout, drawn in the palette.
function thumb(id) {
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("viewBox", "0 0 190 120");
  const rect = (x, y, w, h, fill, rx = 4) => {
    const r = document.createElementNS(SVGNS, "rect");
    Object.entries({ x, y, width: w, height: h, rx, fill }).forEach(([k, v]) => r.setAttribute(k, v)); r.style.fill = fill;
    svg.append(r);
  };
  rect(0, 0, 190, 120, "#26242b", 10);
  const side = "#1d1c22", page = "#3a3742", bar = "var(--accent)", dim = "#55515e";
  if (id === "vertical") {
    rect(0, 0, 66, 120, side, 10); rect(8, 8, 50, 9, bar); rect(8, 24, 50, 5, dim); rect(8, 33, 40, 5, dim);
    rect(8, 104, 50, 8, dim, 4);
    rect(72, 10, 110, 100, page, 8);
  } else if (id === "horizontal") {
    rect(0, 0, 190, 16, side, 10); rect(40, 5, 100, 6, bar);
    rect(0, 16, 50, 104, side, 0); rect(8, 24, 34, 5, dim); rect(8, 33, 28, 5, dim);
    rect(58, 22, 124, 90, page, 8);
  } else if (id === "island") {
    rect(0, 0, 50, 120, side, 10); rect(8, 10, 34, 5, dim); rect(8, 19, 28, 5, dim);
    rect(56, 6, 128, 108, page, 8); rect(92, 12, 56, 9, bar, 5);
  } else {
    rect(0, 0, 190, 16, side, 10); rect(40, 5, 100, 6, bar);
    rect(8, 22, 174, 90, page, 8);
  }
  return svg;
}

// ---- Custom blocks (they read and change the browser window's own data) -----------------
function layoutChoices() {
  const wrap = el("div", "choices");
  wrap.setAttribute("role", "radiogroup");
  const draw = () => {
    wrap.replaceChildren();
    const now = currentLayout();
    for (const L of LAYOUTS) {
      const b = el("button", "choice");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(now === L.id));
      b.append(thumb(L.id), el("span", "choice-name", L.name), el("span", "choice-desc", L.desc));
      b.addEventListener("click", () => { setLayout(L.id); draw(); });
      wrap.append(b);
    }
  };
  draw();
  return wrap;
}

function aboutCard() {
  const card = el("div", "body");
  const version = SVC.appinfo?.version || "";
  const head = el("div", "about-head");
  const mark = el("div", "about-mark");
  const words = el("div", "about-words");
  words.append(el("div", "about-name", "Folio"), el("div", "about-tag", "the web, collected"),
    el("div", "about-ver", version ? `Version ${version} · built on Firefox ${version}` : "Built on Firefox"));
  head.append(mark, words);
  card.append(head);
  const open = (label, url) => {
    const b = el("button", "row link", label);
    b.type = "button";
    b.addEventListener("click", () => { const w = browserWin(); w?.gBrowser && (w.gBrowser.selectedTab = w.gBrowser.addTrustedTab(url)); });
    return b;
  };
  // Support (2026-12-16, Sammy): one quiet line + link, never a popup.
  card.append(el("div", "row-note", "Folio is made by one person, with no ads, tracking or investors. If it made your browser feel like home, you can help keep it going."),
    open("Support Folio on Ko-fi", "https://ko-fi.com/sammynashed"),
    open("Open source licenses", "about:license"), open("Troubleshooting information", "about:support"));
  return card;
}

// Community (0.5.2b): the phone app, the Discord and Ko-fi, one card each.
function communityCard(icon, title, text, label, url, qr) {
  const card = el("div", "body comm"), words = el("div", "comm-words"), mark = el("span", "comm-icon");
  mark.style.maskImage = `url("chrome://browser/content/folio-settings/icons/${icon}.svg")`;
  const b = el("button", "comm-btn", label);
  b.type = "button";
  b.addEventListener("click", () => browserWin()?.openTrustedLinkIn(url, "tab"));
  words.append(mark, el("h2", null, title), el("p", null, text), b);
  card.append(words);
  if (qr) {
    const { QR } = ChromeUtils.importESModule("moz-src:///toolkit/components/qrcode/encoder.mjs");
    const img = el("img", "folio-sync-qr"); img.src = QR.encodeToDataURI(url, "M").src; img.alt = "Code to open " + url.replace("https://", "") + " on your phone";
    card.append(img);
  }
  const sec = el("section", "card block");
  sec.append(card);
  return sec;
}
// Someone who signed in to a Mozilla account before Folio Sync existed (nobody else sees that card).
function mozillaSignedIn() { return !!prefs.getStringPref("services.sync.username", ""); }

// Space routing list (folio-routing.js rules) + the space for links opened from other apps.
function routesCard() {
  const F = folio();
  const card = el("div", "body");
  if (!F) { card.append(el("div", "row-note", "Open a Folio window to manage routing.")); return card; }
  const spaces = F.spaces();
  const nameOf = (id) => spaces.find(s => s.id === id)?.name || "(deleted space)";
  const read = () => { try { const a = JSON.parse(prefs.getStringPref("folio.routes", "[]")); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const ext = el("div", "row static");
  ext.append(el("span", "row-label", "Links from other apps open in"));
  const sel = document.createElement("select");
  sel.className = "text-field";
  sel.setAttribute("aria-label", "Links from other apps open in");
  const cur = prefs.getStringPref("folio.routes.external", "little");
  for (const [v, n] of [["little", "Little Folio"], ["", "The space I'm in"], ...spaces.map(s => [s.id, s.name])]) {
    const o = document.createElement("option"); o.value = v; o.textContent = n; if (v === cur) o.selected = true; sel.append(o);
  }
  sel.addEventListener("change", () => prefs.setStringPref("folio.routes.external", sel.value));
  ext.append(sel);
  card.append(ext);
  const routes = read();
  if (!routes.length) card.append(el("div", "row-note pad", "No routes yet. Right-click a tab and pick Add route."));
  const how = { contains: "contains", exactly: "is exactly", regex: "matches" };
  routes.forEach((r, i) => {
    const row = el("div", "row static");
    row.append(el("span", "row-label", `Link ${how[r.match] || "contains"} "${r.value}" opens in ${nameOf(r.space)}`));
    const del = el("button", "row-btn danger", "Remove");
    del.type = "button";
    del.addEventListener("click", () => { const list = read(); list.splice(i, 1); prefs.setStringPref("folio.routes", JSON.stringify(list)); row.remove(); });
    row.append(del);
    card.append(row);
  });
  return card;
}

// Custom search presets (FolioBangs reads folio.bangs.custom).
function presetsCard() {
  const card = el("div", "body");
  const read = () => { try { const a = JSON.parse(prefs.getStringPref("folio.bangs.custom", "[]")); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const write = (a) => prefs.setStringPref("folio.bangs.custom", JSON.stringify(a));
  const draw = () => {
    card.replaceChildren();
    read().forEach((c, i) => {
      const row = el("div", "row static");
      row.append(el("span", "row-label", `!${c.trigger}  ${c.name || ""}`));
      const del = el("button", "row-btn danger", "Remove");
      del.type = "button";
      del.addEventListener("click", () => { const a = read(); a.splice(i, 1); write(a); draw(); });
      row.append(del);
      card.append(row);
    });
    const add = el("div", "row static preset-add");
    const t = document.createElement("input"); t.className = "text-field"; t.placeholder = "Shortcut"; t.setAttribute("aria-label", "Shortcut");
    const n = document.createElement("input"); n.className = "text-field"; n.placeholder = "Name"; n.setAttribute("aria-label", "Name");
    const u = document.createElement("input"); u.className = "text-field"; u.placeholder = "Link"; u.setAttribute("aria-label", "Link");
    const b = el("button", "row-btn", "Add"); b.type = "button";
    b.addEventListener("click", () => {
      const trigger = t.value.trim().replace(/^!/, "").toLowerCase();
      const url = u.value.trim();
      if (!/^[a-z0-9._-]{1,20}$/.test(trigger)) { t.focus(); t.setAttribute("aria-invalid", "true"); return; }
      if (!/^https?:\/\/.+%s/i.test(url)) { u.focus(); u.setAttribute("aria-invalid", "true"); return; }
      write([...read().filter(c => c.trigger !== trigger), { trigger, name: n.value.trim() || trigger, url }]);
      draw();
    });
    add.append(t, n, u, b);
    card.append(add);
  };
  draw();
  return card;
}

function spacesCard() {
  const F = folio();
  const card = el("div", "body");
  if (!F) { card.append(el("div", "row-note", "Open a Folio window to manage spaces.")); return card; }
  const list = F.spaces();
  for (const s of list) {
    const row = el("div", "row static");
    const name = el("input", "text-field");
    name.type = "text";
    name.value = s.name;
    name.setAttribute("aria-label", "Space name");
    name.addEventListener("change", () => F.renameSpace(s.id, name.value));
    row.append(name);
    // The full edit form (icon, color, wallpaper, see-through), same as right-clicking the space (2026-12-01: the card only
    // renamed, so a first-time user had no way to edit the current space).
    const edit = el("button", "row-btn", "Edit");
    edit.type = "button";
    edit.addEventListener("click", () => { F.openSpaceForm(s); browserWin()?.focus(); });
    row.append(edit);
    if (list.length > 1) {
      const del = el("button", "row-btn danger", "Delete");
      del.type = "button";
      let armed = false;
      del.addEventListener("click", () => {
        if (!armed) { armed = true; del.textContent = "Delete and close its tabs"; setTimeout(() => { armed = false; del.textContent = "Delete"; }, 3000); return; }
        F.deleteSpace(s.id);
        draw();
      });
      row.append(del);
    }
    card.append(row);
  }
  const add = el("button", "row link", "New space");
  add.type = "button";
  add.addEventListener("click", () => { F.openSpaceCreation(); browserWin()?.focus(); });
  card.append(add);
  return card;
}

function essentialsCard() {
  const F = folio();
  const card = el("div", "body");
  if (!F) { card.append(el("div", "row-note pad", "Open a Folio window to manage Essentials.")); return card; }
  // 2026-11-27 (Sammy: "scrambled"): name | address (cut with ... , full one on hover) | Remove, as a grid so a long
  // address can never run over the name. Remove redraws the list (it called a draw() that didn't exist here).
  const draw = () => {
    card.replaceChildren();
    const entries = F.essEntries();
    if (!entries.length) card.append(el("div", "row-note pad", "No Essentials yet. Pin a tab to add one."));
    entries.forEach((entry, i) => {
      const row = el("div", "row static ess-row");
      const host = (() => { try { return new URL(entry.url).hostname.replace(/^www\./, ""); } catch (e) { return entry.url; } })();
      const shown = (() => { try { const u = new URL(entry.url); return u.hostname.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname); } catch (e) { return entry.url; } })();
      const name = el("span", "row-label ess-name", host);
      const note = el("span", "row-note essential-url", shown);
      note.title = entry.url;
      const rm = el("button", "row-btn danger", "Remove");
      rm.type = "button";
      rm.addEventListener("click", () => { F.setEssEntries(F.essEntries().filter((_, j) => j !== i)); draw(); });
      row.append(name, note, rm);
      card.append(row);
    });
    card.append(el("div", "row-note count", `${entries.length} of ${F.MAX_ESSENTIALS}`));
  };
  draw();
  return card;
}

// Live privacy report: what Folio sends out right now, read from the real prefs.
function privacyCard() {
  const card = el("div", "body");
  const yes = (k) => prefs.getBoolPref(k, false);
  const rows = [
    ["Telemetry, studies and crash reports", "Off. Folio sends nothing about how you use it.", !yes("datareporting.healthreport.uploadEnabled") && !yes("datareporting.policy.dataSubmissionEnabled") && !yes("app.shield.optoutstudies.enabled")],
    ["Ads and sponsored content", "Off. No sponsored tiles, no suggestion server.", !yes("browser.newtabpage.activity-stream.showSponsored") && !yes("browser.urlbar.quicksuggest.enabled")],
    ["Search suggestions", "Only the search engine you picked sees what you type, and only once you start typing.", true],
    ["Google Safe Browsing", "Off. It never worked in this build (no API key) and only pinged Google.", !yes("browser.safebrowsing.malware.enabled")],
    ["Location, push and prefetching", "Off. No location lookups, no push server, no connections to sites you have not opened.", !yes("dom.push.enabled") && prefs.getIntPref("network.http.speculative-parallel-limit", 6) === 0],
  ];
  for (const [label, note, ok] of rows) {
    const r = el("div", "row static col");
    const l = el("span", "row-label", (ok ? "\u2713  " : "\u2022  ") + label);
    r.append(l, el("span", "row-note", ok ? note : "Not fully off: check Privacy and security settings."));
    card.append(r);
  }
  const open = el("button", "row link", "Privacy and security settings");
  open.type = "button";
  open.addEventListener("click", () => openPrefs("about:preferences#privacy"));
  card.append(open);
  return card;
}

// ---- Firefox prefs and engines, shown in the Zen-named panes --------------------------------
const boolPref = (label, pref, dflt, search, invert = false) => ({
  kind: "switch", label, search: search || label,
  get: () => invert ? !prefs.getBoolPref(pref, dflt) : prefs.getBoolPref(pref, dflt),
  set: (on) => prefs.setBoolPref(pref, invert ? !on : on),
});
// Radio card: one choice at a time, the chosen one filled.
function radioCard(options, get, set) {
  const card = el("div", "body");
  const draw = () => {
    card.replaceChildren();
    const now = get();
    for (const o of options) {
      const b = el("button", "row");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(now === o.id));
      const label = el("span", "row-label");
      label.append(el("span", null, o.label));
      if (o.desc) label.append(el("span", "row-note block", o.desc));
      b.append(el("span", "check radio"), label);
      b.addEventListener("click", () => { set(o.id); draw(); });
      card.append(b);
    }
  };
  draw();
  return card;
}
function trackingCard() {
  return radioCard(
    [
      { id: "standard", label: "Standard", desc: "Strong, reliable protection that works with most websites." },
      { id: "strict", label: "Strict", desc: "Stronger protection. Some sites may not work." },
    ],
    () => prefs.getStringPref("browser.contentblocking.category", "standard"),
    (id) => prefs.setStringPref("browser.contentblocking.category", id),
  );
}
// Search engine icons (2026-11-26): shipped files for the engines Folio knows, else the disk cache, else Firefox's
// own icon or the site's favicon, fetched once and stored (also handed to the engine itself, so an engine you add gets
// its icon in the address bar too).
const ENGINE_FILES = {
  "Google": "engines/google.png", "Google No AI": "engines/google.png",
  "DuckDuckGo": "engines/duckduckgo.svg", "DuckDuckGo No AI": "engines/duckduckgo.svg",
  "Brave Search": "brave.png", "Mojeek": "engines/mojeek.png", "Kagi": "engines/kagi.png",
  "Startpage": "engines/startpage.svg", "Ecosia": "engines/ecosia.svg", "Qwant": "engines/qwant.svg",
};
const engineIconMemo = new Map();
function engineIcon(e) {
  if (ENGINE_FILES[e.name]) return Promise.resolve("chrome://browser/content/folio-welcome/" + ENGINE_FILES[e.name]);
  if (!engineIconMemo.has(e.id)) engineIconMemo.set(e.id, (async () => {
    let Bangs = null;
    try { Bangs = ChromeUtils.importESModule("resource:///modules/FolioBangs.sys.mjs").FolioBangs; } catch (err) {}
    const key = "engine:" + e.name;
    const stored = await Bangs?.storedIcon?.(key);
    if (stored) return stored;
    let url = null;
    try { url = await e.getIconURL?.(32); } catch (err) {}
    let data = null;
    if (url) {
      if (url.startsWith("data:")) data = url;
      else {
        try {
          // Firefox's engine icons are blob: URLs of the browser window; this page can't read them, the window can.
          const w = browserWin() || window;
          const blob = await (await w.fetch(url)).blob();
          if (/^image\//.test(blob.type)) data = await new Promise((res) => { const r = new w.FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(blob); });
        } catch (err) { /* keep url */ }
      }
    }
    if (!data && !url) {
      try {
        const host = new URL(e.searchUrlDomain ? "https://" + e.searchUrlDomain : e.getSubmission("x").uri.spec).host;
        data = await Bangs?.iconFor?.(host);
        if (data) { try { await e._setIcon?.(data); } catch (err) { /* built-in engines keep theirs */ } }
      } catch (err) {}
    }
    if (data) Bangs?.storeIcon?.(key, data);
    return data || (url && !url.startsWith("blob:") ? url : null);
  })());
  return engineIconMemo.get(e.id);
}
function searchCard() {
  const card = el("div", "body");
  const note = el("div", "row-note pad", "Loading search engines…");
  card.append(note);
  // The search service is a module of its own (Firefox's preferences pane imports it the same way).
  let engines = null;
  try { engines = ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService; } catch (e) {}
  if (!engines) { note.textContent = "Search engines are not available here."; return card; }
  Promise.all([engines.getVisibleEngines(), engines.getDefault()]).then(async ([list, def]) => {
    // Every icon is resolved before the list shows, so they are all there at once. Known engines use the icons
    // shipped with Folio (both Googles the same logo); the rest are fetched once and kept on disk (FolioBangs cache).
    const icons = await Promise.all(list.map((e) => Promise.race([engineIcon(e), new Promise((r) => setTimeout(() => r(null), 2500))])));
    card.replaceChildren();
    // Your engine first (2026-12-16, Sammy): the list followed Firefox's own order, Google on top.
    const di = list.findIndex((e) => def && e.id === def.id);
    if (di > 0) { list.unshift(...list.splice(di, 1)); icons.unshift(...icons.splice(di, 1)); }
    list.forEach((e, i) => {
      const b = el("button", "row");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(def && def.id === e.id));
      const ic = document.createElement("img"); ic.className = "engine-icon"; ic.alt = "";
      if (icons[i]) ic.src = icons[i];
      else {
        ic.classList.add("pending");
        engineIcon(e).then((u) => { if (u) { ic.src = u; ic.classList.remove("pending"); } });
      }
      b.append(el("span", "check radio"), ic, el("span", "row-label", e.name));
      b.addEventListener("click", async () => {
        await engines.setDefault(e, engines.CHANGE_REASON?.USER || "user");
        card.replaceWith(searchCard());
      });
      card.append(b);
    });
    // Add your own engine (Firefox's own dialog).
    const add = el("button", "row");
    add.type = "button";
    add.append(el("span", "row-label", "Add a search engine…"));
    add.addEventListener("click", () => {
      const w = browserWin();
      const tabBrowser = w?.gBrowser?.getBrowserForContentWindow?.(window) || w?.gBrowser?.selectedBrowser;
      const box = w?.gBrowser?.getTabDialogBox(tabBrowser);
      box?.open("chrome://browser/content/search/addEngine.xhtml", { features: "resizable=no, modal=yes" }, { mode: "NEW" })
        .closedPromise.then(() => card.replaceWith(searchCard()));
    });
    card.append(add);
  }).catch(() => { note.textContent = "Search engines could not be loaded."; });
  return card;
}
// Where downloads go: the folder Firefox really uses (a folder picked in Firefox's settings counts too), and a
// Change… button. With "Ask where to save" on, it is where the save dialog starts.
// Light / Dark / System: the same setting as Firefox's "Website appearance"; the browser frame follows it too.
function schemeCard() {
  const card = el("div", "body seg");
  const PREF = "layout.css.prefers-color-scheme.content-override";
  const opts = [[2, "System"], [1, "Light"], [0, "Dark"]];
  const draw = () => {
    card.replaceChildren();
    const cur = prefs.getIntPref(PREF, 2);
    for (const [v, name] of opts) {
      const b = el("button", "row");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(cur === v));
      b.append(el("span", "check radio"), el("span", "row-label", name));
      b.addEventListener("click", () => { prefs.setIntPref(PREF, v); draw(); });
      card.append(b);
    }
  };
  draw();
  return card;
}

// Tab style: Quiet (no boxes) or Boxes. The sidebar follows folio.tabs.style live.
function tabStyleCard() {
  const card = el("div", "body seg");
  const draw = () => {
    card.replaceChildren();
    const cur = prefs.getStringPref("folio.tabs.style", "quiet") === "boxes" ? "boxes" : "quiet";
    for (const [v, name] of [["quiet", "Quiet"], ["boxes", "Boxes"]]) {
      const b = el("button", "row");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(cur === v));
      b.append(el("span", "check radio"), el("span", "row-label", name));
      b.addEventListener("click", () => { prefs.setStringPref("folio.tabs.style", v); draw(); });
      card.append(b);
    }
  };
  draw();
  return card;
}

// Quick settings: big tiles for the most-changed things. Each tile shows its current value; a click opens a dropdown of
// its choices (2026-11-27, Sammy: "as a dropdown menu to select from", accented like the sidebar menus).
function quickCard() {
  const card = el("div", "body quick");
  const LOOK = "layout.css.prefers-color-scheme.content-override";
  const tiles = [
    { label: "Look", icon: "\u25D0", pulso: "sun-moon",  get: () => prefs.getIntPref(LOOK, 2), set: (v) => prefs.setIntPref(LOOK, v),
      opts: [[0, "Dark"], [1, "Light"], [2, "System"]] },
    { label: "Sidebar", icon: "\u25A5", pulso: "panel-left",  get: () => prefs.getBoolPref("folio.sidebar.right", false), set: (v) => prefs.setBoolPref("folio.sidebar.right", v),
      opts: [[false, "Left"], [true, "Right"]] },
    { label: "Tabs", icon: "\u2630", pulso: "layout-list",  get: () => prefs.getBoolPref("folio.sidebar.icons", false), set: (v) => prefs.setBoolPref("folio.sidebar.icons", v),
      opts: [[false, "Full"], [true, "Icons only"]] },
    { label: "Clock", icon: "\u25F7", pulso: "clock",  get: () => prefs.getStringPref("folio.newtab.clock", "auto"), set: (v) => prefs.setStringPref("folio.newtab.clock", v),
      opts: [["auto", "Automatic"], ["12", "12-hour"], ["24", "24-hour"]] },
  ];
  const nameOf = (t) => (t.opts.find(([v]) => v === t.get()) || t.opts[0])[1];
  let open = null; // { tile, menu, button }
  const close = (refocus) => {
    if (!open) return;
    const { menu, button } = open; open = null;
    button.setAttribute("aria-expanded", "false"); button.classList.remove("open");
    menu.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-4px) scale(.98)" }], { duration: 120, easing: "ease-in" }).finished.then(() => menu.remove(), () => menu.remove());
    if (refocus) button.focus();
  };
  const openMenu = (t, button) => {
    if (open?.button === button) { close(true); return; }
    close(false);
    const menu = el("div", "quick-menu");
    menu.setAttribute("role", "listbox");
    menu.setAttribute("aria-label", t.label);
    const cur = t.get();
    for (const [v, name] of t.opts) {
      const it = el("button", "quick-opt", name);
      it.type = "button"; it.setAttribute("role", "option"); it.setAttribute("aria-selected", String(v === cur));
      it.addEventListener("click", () => {
        t.set(v);
        button.querySelector(".quick-value").textContent = name;
        close(true);
        button.animate([{ transform: "scale(.96)" }, { transform: "scale(1)" }], { duration: 180, easing: "cubic-bezier(.2,0,0,1)" });
      });
      menu.append(it);
    }
    menu.addEventListener("keydown", (e) => {
      const items = [...menu.querySelectorAll(".quick-opt")], i = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
      else if (e.key === "Escape") { e.preventDefault(); close(true); }
      else if (e.key === "Tab") close(false);
    });
    button.parentElement.append(menu);
    open = { tile: t, menu, button };
    button.setAttribute("aria-expanded", "true"); button.classList.add("open");
    menu.animate([{ opacity: 0, transform: "translateY(-4px) scale(.98)" }, { opacity: 1, transform: "none" }], { duration: 150, easing: "cubic-bezier(.2,0,0,1)" });
    (menu.querySelector('[aria-selected="true"]') || menu.firstChild).focus();
  };
  document.addEventListener("pointerdown", (e) => { if (open && !open.menu.contains(e.target) && !open.button.contains(e.target)) close(false); });
  for (const t of tiles) {
    const wrap = el("div", "quick-wrap");
    const b = el("button", "quick-tile");
    b.type = "button"; b.setAttribute("aria-haspopup", "listbox"); b.setAttribute("aria-expanded", "false");
    // a real animated icon (Pulsoicon), not a typed symbol (2026-11-27 polish pass)
    const ic = el("span", "quick-icon");
    const svg = pulso?.makeIcon(document, t.pulso, { size: 19, strokeWidth: 1.8, trigger: b });
    if (svg) ic.append(svg); else ic.textContent = t.icon;
    b.append(ic, el("span", "quick-label", t.label), el("span", "quick-value", nameOf(t)), el("span", "quick-caret"));
    b.addEventListener("click", () => openMenu(t, b));
    b.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); if (!open) openMenu(t, b); } });
    wrap.append(b);
    card.append(wrap);
  }
  return card;
}

// New tab clock format (2026-11-25): follow the system, or force 12-hour / 24-hour.
function clockCard() {
  const card = el("div", "body seg");
  const PREF = "folio.newtab.clock";
  const opts = [["auto", "Automatic"], ["12", "12-hour (3:42 PM)"], ["24", "24-hour (15:42)"]];
  const draw = () => {
    card.replaceChildren();
    const cur = prefs.getStringPref(PREF, "auto");
    for (const [v, name] of opts) {
      const b = el("button", "row");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(cur === v));
      b.append(el("span", "check radio"), el("span", "row-label", name));
      b.addEventListener("click", () => { prefs.setStringPref(PREF, v); draw(); });
      card.append(b);
    }
  };
  draw();
  return card;
}

function downloadFolderCard() {
  const card = el("div", "body");
  const note = el("div", "row-note pad", "…");
  const change = el("button", "row link", "Change folder…");
  change.type = "button";
  const draw = async () => {
    try {
      const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
      note.textContent = "Saved to " + (await Downloads.getPreferredDownloadsDirectory());
    } catch (e) { note.textContent = "Downloads folder not found."; }
  };
  change.addEventListener("click", () => {
    const win = browserWin() || window;
    const fp = win.Cc["@mozilla.org/filepicker;1"].createInstance(win.Ci.nsIFilePicker);
    fp.init(win.browsingContext, "Save downloads to", win.Ci.nsIFilePicker.modeGetFolder);
    fp.open((res) => {
      if (res !== win.Ci.nsIFilePicker.returnOK || !fp.file) return;
      SVC.prefs.setComplexValue("browser.download.dir", win.Ci.nsIFile, fp.file);
      SVC.prefs.setIntPref("browser.download.folderList", 2);
      draw();
    });
  });
  card.append(note, change);
  draw();
  return card;
}

// Import from Arc: spaces, folders, pinned tabs and Favorites (window.FolioArc in folio-sidebar.js does the work).
function folioSyncCard() {
  const { FolioSync: FS } = ChromeUtils.importESModule("resource:///modules/FolioSync.sys.mjs");
  const { QR } = ChromeUtils.importESModule("moz-src:///toolkit/components/qrcode/encoder.mjs");
  const body = el("div", "body");
  const button = (label, onclick) => { const b = el("button", "row link", label); b.type = "button"; b.addEventListener("click", onclick); return b; };
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
  const draw = () => {
    body.replaceChildren();
    if (!FS.paired) {
      const input = el("input", "folio-sync-code"); input.placeholder = "folio-sync:1:..."; input.spellcheck = false;
      const msg = el("div", "row-note pad");
      body.append(
        button("Turn on Folio Sync", () => { FS.create(); draw(); }),
        el("div", "row-note pad", "Already on another device? Paste its code:"), input,
        button("Join", () => { try { FS.join(input.value); draw(); } catch (e) { msg.textContent = "That isn't a Folio Sync code."; } }), msg);
      return;
    }
    const code = FS.pairingText();
    const img = el("img", "folio-sync-qr"); img.src = QR.encodeToDataURI(code, "M").src; img.alt = "Folio Sync code";
    const status = el("div", "row-note pad",
      FS.status === "syncing" ? "Syncing..." : FS.status === "ok" ? `Synced ${ago(FS.lastSync)}` : FS.status.startsWith("error") ? "Can't reach sync right now. Folio keeps trying." : "Starting...");
    const shown = el("code", "folio-sync-text", code); shown.hidden = true;
    body.append(img, el("div", "row-note pad", "Scan with Folio on your phone, or paste the code on another computer."), status,
      button("Copy code", () => { Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(code); }),
      button("Sync now", () => FS.syncNow()),
      button("Stop syncing on this computer", () => { FS.leave(); draw(); }));
    const others = el("div");
    body.append(others);
    FS.otherTabs().then(devs => {
      for (const d of devs) {
        others.append(el("div", "row-note pad", d.name));
        for (const t of d.tabs.slice(0, 50)) {
          const b = button(t.title || t.url, () => browserWin()?.openTrustedLinkIn(t.url, "tab"));
          b.title = t.url;
          others.append(b);
        }
        if (!d.tabs.length) others.append(el("div", "row-note pad", "No open tabs"));
      }
    }).catch(() => {});
  };
  const obs = () => draw();
  SVC.obs.addObserver(obs, "folio-sync-status");
  window.addEventListener("unload", () => SVC.obs.removeObserver(obs, "folio-sync-status"));
  draw();
  return body;
}

function arcCard() {
  const body = el("div", "body");
  const win = browserWin();
  const A = win?.FolioArc;
  if (!A) { body.append(el("div", "row-note pad", "Open a Folio window to import from Arc.")); return body; }
  const result = el("div", "row-note pad");
  const run = async (path) => {
    try {
      const r = await A.importFrom(path);
      const parts = [[r.spaces, "space"], [r.folders, "folder"], [r.tabs, "tab"], [r.favorites, "favorite"]]
        .filter(([n]) => n).map(([n, w]) => `${n} ${w}${n > 1 ? "s" : ""}`);
      result.textContent = parts.length ? `Imported ${parts.join(", ")} from Arc.` : "Everything from Arc is already here.";
    } catch (e) {
      result.textContent = "That file isn't Arc's sidebar file.";
    }
  };
  const pick = () => {
    const fp = win.Cc["@mozilla.org/filepicker;1"].createInstance(win.Ci.nsIFilePicker);
    fp.init(win.browsingContext, "StorableSidebar.json", win.Ci.nsIFilePicker.modeOpen);
    fp.appendFilter("Arc sidebar", "StorableSidebar.json;*.json");
    fp.open((rv) => { if (rv === win.Ci.nsIFilePicker.returnOK && fp.file) run(fp.file.path); });
  };
  const button = (label, onclick) => { const b = el("button", "row link", label); b.type = "button"; b.addEventListener("click", onclick); return b; };
  A.findFile().then((found) => {
    body.replaceChildren();
    if (found) body.append(button("Import from Arc", () => run(found)), button("Choose another file", pick));
    else body.append(button("Choose Arc's sidebar file", pick));
    body.append(result);
  });
  return body;
}

// ---- Panes: Zen's category names, in Zen's order ------------------------------------------
// Groups are separated in the nav like Zen's (main, Firefox-style, then extensions).
const NAV_GROUPS = [
  ["looks", "tabs", "mods", "keys", "sounds", "ai", "sync", "search", "privacy", "passwords", "downloads", "tabsbrowsing", "perf"],
  ["access", "languages", "perms", "community", "about"],
  ["ext"],
];
// A row that opens the matching page in Firefox's own settings.
const externalRow = (label, hash) => ({ kind: "external", label, hash });
const firefoxRows = (...pairs) => pairs.map(([label, hash]) => externalRow(label, hash));
const nothingYet = (text) => () => { const c = el("div", "body"); c.append(el("div", "row-note pad", text)); return c; };

const PANES = [
  { id: "looks", name: "Look and Feel", icon: "look", blocks: [
    { head: "Quick settings", text: "The things people change most.", custom: quickCard, search: "quick settings appearance light dark mode theme colors sidebar right left icons only tabs clock time 12 24 hour new tab" },
    { head: "Browser layout", text: "Where your tabs and the address bar sit.", special: "layout", search: "browser layout address bar sidebar top bottom vertical horizontal compact island pill floating tabs" },
    { head: "Address bar", text: "Where the address bar opens when you use it.", custom: floatCard, search: "address bar url bar floating float spotlight center centered middle zen popup search box ctrl l ctrl t new tab" },
    { head: "Page size", text: "How big websites look. Bigger only for the sites you choose.", custom: zoomCard, search: "page size zoom scale text bigger smaller 125 percent" },
    { head: "Wallpaper theme", text: "Colors and a blurred sidebar, taken from an image.", custom: themeCard, search: "theme wallpaper colors accent blur" },
    { head: "Wallpaper glass", text: "How the sidebar looks over your wallpaper. Clearer shows more of the picture; Folio still keeps the text readable at 100%.", search: "wallpaper glass blur tint sidebar clear frosted opacity", rows: [
      { kind: "range", when: wallpaperOn, label: "Tint", search: "tint darker clearer", min: 0, max: 200, step: 10, unit: "%",
        get: () => prefs.getIntPref("folio.wallpaper.tint", 90), set: (v) => prefs.setIntPref("folio.wallpaper.tint", v) },
      { kind: "range", when: wallpaperOn, label: "Blur", search: "blur frosted", min: 0, max: 60, step: 2, unit: "px",
        get: () => prefs.getIntPref("folio.wallpaper.blur", 36), set: (v) => prefs.setIntPref("folio.wallpaper.blur", v) },
      { kind: "note", text: "These apply to wallpaper spaces. See-through spaces have their own settings below." },
    ] },
    { head: "See-through window", text: "The whole window becomes glass and your desktop shows through, blurred. The sidebar is clearer than the page.", search: "see-through transparent transparency glass blur acrylic mica opacity translucent", rows: [
      { kind: "note", when: () => navigator.platform.startsWith("Win") && (matchMedia("(prefers-reduced-transparency: reduce)").matches || !(parseInt(Services.sysinfo.getProperty("build"), 10) >= 22621)),
        text: "See-through needs Windows 11 with Transparency effects on (Windows Settings > Personalization > Colors). Until then Folio stays solid so nothing breaks." },
      prefSwitch("See-through window", "folio.seethrough", true, "see-through transparent glass"),
      { kind: "range", when: seeThroughOn, label: "Sidebar opacity", search: "sidebar opacity transparency", min: 0, max: 90, step: 5, unit: "%",
        get: () => prefs.getIntPref("folio.seethrough.sidebar", 15),
        set: (v) => prefs.setIntPref("folio.seethrough.sidebar", v) },
      { kind: "range", when: seeThroughOn, label: "Page opacity", search: "page opacity transparency", min: 0, max: 100, step: 5, unit: "%",
        get: () => prefs.getIntPref("folio.seethrough.page", 15),
        set: (v) => prefs.setIntPref("folio.seethrough.page", v) },
      { ...prefSwitch("Tint with the space color", "folio.seethrough.accent", true, "tint space color"), when: seeThroughOn },
      ...(navigator.platform.startsWith("Win") ? [{
        kind: "switch", label: "Acrylic blur (off = Mica)", search: "acrylic mica windows blur",
        get: () => prefs.getStringPref("folio.seethrough.material", "acrylic") === "acrylic",
        set: (on) => prefs.setStringPref("folio.seethrough.material", on ? "acrylic" : "mica") }] : []),
    ] },
    { head: "Tab style", text: "How tabs look in the sidebar.", custom: tabStyleCard, search: "tab style quiet boxes tabs look" },
    { head: "Sidebar", text: "Your tabs, spaces and Essentials.", rows: [
      { kind: "switch", label: "Show sidebar", search: "sidebar show hide",
        get: () => !prefs.getBoolPref("folio.sidebar.hidden", false),
        set: (on) => prefs.setBoolPref("folio.sidebar.hidden", !on) },
      prefSwitch("Scroll over the tabs to switch tabs", "folio.sidebar.wheelTabs", false, "scroll wheel switch tabs sidebar mouse"),
      { kind: "range", label: "Width", search: "sidebar width", min: 180, max: 480, step: 10, unit: "px",
        get: () => prefs.getIntPref("folio.sidebar.width", 260),
        set: (v) => prefs.setIntPref("folio.sidebar.width", v) },
      { kind: "switch", label: "Show tool icons", search: "sidebar tool icons",
        get: () => !prefs.getBoolPref("folio.hide.sidebartools", true),
        set: (on) => prefs.setBoolPref("folio.hide.sidebartools", !on) },
      prefSwitch("Address bar at the bottom of the sidebar", "folio.toolbar.sidebarBottom", false, "sidebar bottom address bar"),
    ] },
    { head: "Page card", text: "The frame around the page.", rows: elementsIn("Window") },
    { head: "Toolbar buttons", text: "Hiding a button only removes it from view.", rows: elementsIn("Toolbar") },
    { head: "Address bar buttons", text: "Buttons inside the address bar.", rows: elementsIn("Address bar") },
  ] },
  { id: "tabs", name: "Tab Management", icon: "tabs", blocks: [
    { head: "Spaces", text: "A space is a set of tabs with its own folders.", custom: spacesCard, search: "space spaces rename delete new workspaces" },
    { head: "Tab Islands", text: "Links you open from a page join it in a colored island. Click an island's color bar to collapse it; right-click it to change its color.", search: "tab islands group sort automatic folder opener", rows: [
      prefSwitch("Group tabs opened from the same page", "folio.tabs.islands", false, "tab islands group automatic"),
    ] },
    { head: "Space routing", text: "Sites that always open in a certain space, and where links from other apps go. Add a route from a tab's right-click menu.", custom: routesCard, search: "space routing routes rules external links other apps default space" },
    { head: "Essentials", text: "Sites pinned to the top of the sidebar.", custom: essentialsCard, search: "essentials pinned pin remove" },
    { head: "Hibernation", text: "Tabs you leave alone go to sleep and stop using memory. Click one and it wakes up where you left it. Tabs playing sound, in a call, or with unsaved changes never sleep.", search: "hibernate sleep memory ram tabs unload save", rows: [
      prefSwitch("Hibernate tabs I'm not using", "folio.hibernate.enabled", true, "hibernate sleep unload tabs memory"),
      { kind: "range", label: "After", search: "hibernate minutes idle", min: 5, max: 240, step: 5, unit: " min",
        get: () => prefs.getIntPref("folio.hibernate.minutes", 30),
        set: (v) => prefs.setIntPref("folio.hibernate.minutes", v) },
      { kind: "range", label: "Other spaces, after leaving", search: "hibernate spaces other leave grace minutes sleep", min: 0, max: 60, step: 1,
        fmt: (v) => (v === 0 ? "Never" : v + " min"),
        get: () => prefs.getIntPref("folio.hibernate.spaces.minutes", 10),
        set: (v) => prefs.setIntPref("folio.hibernate.spaces.minutes", v) },
      { kind: "note", text: "When you leave a space, its tabs keep running for this long, then go to sleep a few at a time. Coming back sooner reloads nothing. Sites that send you notifications, like WhatsApp, never sleep." },
      prefSwitch("Show memory and CPU when I hover a tab", "folio.tabtip.enabled", true, "hover tab memory cpu"),
      { kind: "note", text: "Right-click a tab to hibernate it, or all the others, right away." },
    ] },
  ] },
  { id: "mods", name: "Mods", icon: "mods", blocks: [{ head: "Mods", bare: true, custom: modsCard, search: "mods themes css community styles" }] },
  { id: "community", name: "Community", icon: "community", blocks: [
    { head: "Folio on your phone", bare: true, search: "phone android mobile app apk community", custom: () => communityCard("android", "Folio on your phone",
      "Your spaces, bookmarks and open tabs, on Android too. Scan the code with your phone's camera.", "Open the page", "https://folio-browser.github.io/#phone", true) },
    { head: "Folio on Discord", bare: true, search: "discord community feedback bugs chat server", custom: () => communityCard("discord", "Folio on Discord",
      "Ask for features, report bugs and talk to the person who makes Folio.", "Join the Discord", "https://discord.gg/NCdM68y3Xa") },
    { head: "Support Folio", bare: true, search: "support donate ko-fi kofi chip in", custom: () => communityCard("kofi", "Support Folio",
      "Folio is made by one person, with no ads, tracking or investors. If it made your browser feel like home, you can help keep it going.", "Support Folio on Ko-fi", "https://ko-fi.com/sammynashed") },
  ] },
  { id: "perf", name: "Performance", icon: "perf", blocks: [
    { head: "RAM limiter", bare: true, custom: () => gxLimiter("ram"), search: "performance memory ram limit limiter guard hibernate usage" },
    { head: "CPU limiter", bare: true, custom: () => gxLimiter("cpu"), search: "performance cpu limit limiter cap processor priority yield usage" },
    { head: "Back and Forward", text: "How many pages Folio keeps ready in memory so Back and Forward are instant. Fewer pages = less memory. Pages beyond that load again when you go back to them.", search: "back forward cache bfcache pages memory", rows: [
      { kind: "range", label: "Pages kept", search: "back forward cache pages", min: 0, max: 8, step: 1, unit: "",
        fmt: (v) => v === 0 ? "None" : v + (v === 1 ? " page" : " pages"),
        get: () => Math.max(0, prefs.getIntPref("browser.sessionhistory.max_total_viewers", 3)),
        set: (v) => prefs.setIntPref("browser.sessionhistory.max_total_viewers", v) },
    ] },
  ] },
  { id: "keys", name: "Keyboard Shortcuts", icon: "keys", blocks: [
    { head: "Show keys as you press them", text: "The keys you press pop up in the middle of the window, in your space's color, with what they do.", search: "show keys keystrokes popup recording screencast overlay", rows: [
      prefSwitch("Show keys as you press them", "folio.keyviz", true, "show keys keystrokes popup"),
    ] },
    { head: "Keyboard Shortcuts", text: "", custom: keysCard,
      get search() { return "keyboard shortcuts keybinds hotkeys keys " + (browserWin()?.FolioKeys?.list().map((r) => r.name).join(" ") || ""); } },
  ] },
  { id: "sounds", name: "Sounds", icon: "sounds", blocks: [
    { head: "Volume", text: "How loud Folio's sounds are.", custom: volumeCard, search: "volume sounds loud quiet master music typing" },
    { head: "Background music", text: "Calm music while you browse. Ten tracks, or your own.", custom: musicCard, search: "background music track songs ambient lofi own upload editor trim fade loop" },
    { head: "Typing sounds", text: "The sound of a real keyboard as you type.", custom: typingCard, search: "typing sounds keyboard click mechanical thock volume" },
  ] },
  { id: "ai", name: "AI", icon: "ai", blocks: [
    { head: "Agents", text: "Give your channel or page a helper. It works in its own tabs while you browse, and asks before it posts.", custom: () => agentsCard(), search: "agents ai claude youtube instagram schedule post comments creator channel" },
    { head: "AI assistants", custom: aiCard, search: "ai assistant claude mcp agent automation control remote marionette webdriver chrome extension" },
  ] },
  { id: "sync", name: "Sync and import", icon: "sync", blocks: [
    { head: "Folio Sync", text: "Your spaces, essentials, bookmarks, history and open tabs on all your devices. No account: devices pair with a code, and everything is encrypted before it leaves.", custom: folioSyncCard, search: "folio sync phone android devices pair qr code bookmarks spaces tabs history" },
    { head: "Mozilla account and sync", when: mozillaSignedIn, text: "Sign in to sync bookmarks, passwords and tabs between your devices.", rows: firefoxRows(["Account and sync", "sync"]), search: "account sync firefox" },
    { head: "Import from Arc", text: "Your Arc spaces, folders, pinned tabs and Favorites.", custom: arcCard, search: "arc import migrate spaces pinned tabs favorites the browser company" },
  ] },
  { id: "search", name: "Search", icon: "search", blocks: [
    { head: "Default search engine", text: "Used when you search from the address bar.", custom: searchCard, search: "search engine default" },
    { head: "My search shortcuts", text: "Your own bangs. Type !name and your search in the address bar. Put %s in the link where your words go.", custom: presetsCard, search: "search shortcuts presets bangs custom my own g2 prompt" },
    { head: "More search settings", text: "Search shortcuts, suggestions and other engines.", rows: firefoxRows(["Search settings", "search"]), search: "search engine" },
  ] },  { id: "privacy", name: "Privacy and security", icon: "privacy", blocks: [
    { head: "Ad blocker", text: "Built into Folio: ads, trackers and annoyances blocked on every site, with no extension running in the background. Its lists update every few days.", search: "ad blocker ads ublock native built-in block trackers", rows: [
      prefSwitch("Block ads and trackers", "folio.blocker.enabled", true, "ad blocker ads native built-in"),
      prefSwitch("Hide cookie popups", "folio.blocker.cookieNotices", true, "cookie popup banner consent notice gdpr accept reject"),
      { kind: "note", text: "Hides the \"accept cookies\" popup and turns down optional cookies where it can. Your sign-ins stay." },
    ] },
    { head: "Adult sites", text: "Blocks adult websites. Switching it off takes effect 24 hours later, so a moment's temptation passes first. You can keep it on any time before then.", search: "adult porn nsfw parental block sites temptation", custom: adultCard },
    { head: "What leaves your browser", text: "Folio is set up to send nothing to Mozilla.", custom: privacyCard, search: "privacy telemetry mozilla sync security" },
    { head: "What Folio may download", text: "These are the only things that can reach Mozilla. Turn off either one and Folio stops connecting.", search: "security updates extension updates mozilla blocklist revocation download", rows: [
      prefSwitch("Security updates", "folio.safety.updates", true, "security updates revocation blocklist tracker lists mozilla"),
      { kind: "note", text: "Certificate revocation, the add-on blocklist and tracker lists. Folio downloads the lists; nothing about you is sent except your IP address." },
      prefSwitch("Check my extensions for updates", "extensions.update.enabled", true, "extension add-on updates"),
      { kind: "note", text: "Tells addons.mozilla.org which extensions you have installed. Does nothing until you install one." },
    ] },
    { head: "Protected video", text: "Netflix, Spotify, Disney+ and other sites that lock their videos (DRM).", search: "drm widevine netflix spotify disney prime protected video streaming eme", rows: [
      prefSwitch("Play protected video", "media.eme.enabled", false, "drm widevine netflix protected video"),
      { kind: "note", text: "Off until you need it: when a site asks, Folio offers to turn it on. Turning it on downloads Google's Widevine module once and keeps it updated (Folio asks Mozilla's update server which version to fetch). Off again, and Folio stops asking." + (navigator.platform.startsWith("Win") ? " On Windows, Netflix and similar sites also need a license from Google that Folio doesn't have yet." : "") },
    ] },
    { head: "Folio updates", text: "New versions of Folio, with Firefox's security fixes.", search: "folio updates update new version check automatic upgrade", rows: [
      prefSwitch("Check for Folio updates", "folio.updates.check", true, "folio updates check automatic new version"),
      { kind: "note", text: "Every hour Folio reads one small file on folio-browser.github.io that names the newest version. Nothing about you is sent except your IP address. Updates are signed: Folio installs only files signed with Folio's own key." },
    ] },
    { head: "Web protections", text: "Safer by default. Switch one off only if a site you trust breaks.", search: "https only referrer query tracking global privacy control", rows: [
      prefSwitch("HTTPS-only mode", "dom.security.https_only_mode", true, "https only secure connection"),
      prefSwitch("Remove tracking from links (utm_, fbclid...)", "privacy.query_stripping.enabled", true, "query stripping tracking parameters links"),
      { kind: "switch", label: "Hide which page you came from on other sites", search: "referrer trimming origin",
        get: () => prefs.getIntPref("network.http.referer.XOriginTrimmingPolicy", 0) === 2,
        set: (on) => prefs.setIntPref("network.http.referer.XOriginTrimmingPolicy", on ? 2 : 0) },
      prefSwitch("Tell sites not to sell or share my data (Global Privacy Control)", "privacy.globalprivacycontrol.enabled", true, "gpc global privacy control"),
    ] },
    { head: "Tracking protection", text: "Blocks trackers that follow you between sites.", custom: trackingCard, search: "tracking protection standard strict" },
    { head: "More privacy settings", text: "Cookies, site data, certificates and permissions.", rows: firefoxRows(["Privacy and security settings", "privacy"]), search: "security certificates" },
  ] },  { id: "passwords", name: "Passwords and autofill", icon: "passwords", blocks: [
    { head: "Logins", text: "Folio can save the passwords you type.", rows: [
      boolPref("Save logins and passwords", "signon.rememberSignons", true, "passwords logins save"),
    ] },
    { head: "Autofill", text: "Fill in forms from what you saved.", rows: [
      boolPref("Addresses", "extensions.formautofill.addresses.enabled", true, "autofill addresses"),
      boolPref("Payment cards", "extensions.formautofill.creditCards.enabled", true, "autofill cards payment"),
    ] },
    { head: "Saved passwords", text: "See, edit or delete the passwords Folio saved.", rows: firefoxRows(["Passwords and autofill settings", "passwordsAutofill"]), search: "passwords" },
  ] },
  { id: "downloads", name: "Downloads", icon: "downloads", blocks: [
    { head: "Save files to", text: "Where downloads go.", custom: downloadFolderCard, search: "downloads folder save files" },
    { head: "Downloads", text: "What happens when a download starts.", rows: [
      boolPref("Ask where to save files before downloading", "browser.download.useDownloadDir", true, "ask save files", true),
    ] },
  ] },
  { id: "tabsbrowsing", name: "Tabs and browsing", icon: "tabsbrowsing", blocks: [
    { head: "Startup", text: "What Folio opens when it starts.", rows: [
      { kind: "switch", label: "Open previous windows and tabs", search: "startup previous session restore",
        get: () => prefs.getIntPref("browser.startup.page", 1) === 3,
        set: (on) => prefs.setIntPref("browser.startup.page", on ? 3 : 1) },
    ] },
    { head: "Tabs", text: "How tabs open, close and look.", rows: [
      { sub: "Opening" },
      { kind: "switch", label: "Open links in tabs instead of new windows", search: "links tabs windows",
        get: () => prefs.getIntPref("browser.link.open_newwindow", 3) === 3,
        set: (on) => prefs.setIntPref("browser.link.open_newwindow", on ? 3 : 2) },
      boolPref("Switch to new tabs right away", "browser.tabs.loadDivertedInBackground", false, "switch new tab immediately", true),
      { sub: "Closing" },
      boolPref("Warn when closing multiple tabs", "browser.tabs.warnOnClose", false, "warn close tabs"),
      { sub: "Tab rows" },
      ...elementsIn("Tabs"),
    ] },
    { head: "More browsing settings", text: "Scrolling, autoscroll, spell check and more.", rows: firefoxRows(["Tabs and browsing settings", "tabsBrowsing"]), search: "browsing tabs" },
  ] },
  { id: "access", name: "Accessibility", icon: "access", blocks: [
    { head: "Accessibility", text: "Text size, zoom and how pages are shown.", rows: firefoxRows(["Accessibility settings", "accessibility"]), search: "accessibility zoom text size" },
  ] },
  { id: "languages", name: "Languages", icon: "languages", blocks: [
    { head: "Languages", text: "The language Folio and websites use.", rows: firefoxRows(["Language settings", "languages"]), search: "languages translation" },
  ] },
  { id: "perms", name: "Permissions and data", icon: "perms", blocks: [
    { head: "Permissions and data", text: "Camera, microphone, location and site data.", rows: firefoxRows(["Permissions and site data", "permissionsData"]), search: "permissions site data cookies" },
  ] },
  { id: "about", name: "About Folio", icon: "about", blocks: [
    { head: "About Folio", text: "Version and licenses.", custom: aboutCard, search: "about version firefox support donate ko-fi" },
  ] },
  { id: "ext", name: "Extensions", icon: "ext", blocks: [
    { head: "Extensions", text: "Extensions from addons.mozilla.org.", rows: [externalRow("Extensions", "addons")], search: "extensions addons" },
  ] },
];

// ---- Rendering --------------------------------------------------------------------------
// A row that opens the matching page in Firefox's own settings (Zen's "Related settings" style).
// These pages only open from here (preferences.js sends everyone else to Folio Settings).
function openPrefs(url) {
  const w = browserWin();
  if (!w) return;
  if (url.startsWith("about:preferences")) w.folioOpenPrefs = true;
  w.openTrustedLinkIn(url, "tab");
}
function externalLink(r) {
  const b = el("button", "row");
  b.type = "button";
  b.append(el("span", "row-label", r.label), icon(null, "ext-icon", EXTERNAL));
  b.addEventListener("click", () => {
    const url = r.hash === "addons" ? "about:addons" : "about:preferences#" + r.hash;
    openPrefs(url);
  });
  return b;
}

function switchRow(r) {
  const b = el("button", "row");
  b.type = "button";
  b.setAttribute("role", "switch");
  b.setAttribute("aria-checked", String(r.get()));
  b.append(el("span", "check"), el("span", "row-label", r.label));
  b.addEventListener("click", () => {
    const next = b.getAttribute("aria-checked") !== "true";
    r.set(next);
    b.setAttribute("aria-checked", String(next));
  });
  return b;
}

function rangeRow(r) {
  const wrap = el("div", "range-row");
  const input = el("input");
  input.type = "range";
  input.min = r.min; input.max = r.max; input.step = r.step;
  input.value = r.get();
  input.setAttribute("aria-label", r.label);
  const show = (v) => r.fmt ? r.fmt(Number(v)) : v + r.unit;
  const value = el("span", "range-value", show(input.value));
  input.addEventListener("input", () => { value.textContent = show(input.value); r.set(Number(input.value)); });
  wrap.append(el("span", "row-label", r.label), input, value);
  return wrap;
}

var WHEN_ROWS = [];
var syncWhenRows = () => {
  for (let i = WHEN_ROWS.length - 1; i >= 0; i--) { const e = WHEN_ROWS[i][0].deref(); if (!e) { WHEN_ROWS.splice(i, 1); continue; } e.hidden = !WHEN_ROWS[i][1](); }
};
for (const pr of ["folio.seethrough", "folio.theme.wallpaper.path"]) prefs.addObserver(pr, syncWhenRows);
// function declarations (hoisted): PANES, built above, refers to them (a const here broke the whole page, 2026-11-27)
function seeThroughOn() { return prefs.getBoolPref("folio.seethrough", false); }
function wallpaperOn() { return !!prefs.getStringPref("folio.theme.wallpaper.path", "") && !seeThroughOn(); }
function renderBlock(block, query) {
  if (block.when && !block.when()) return null;
  const rows = block.rows ? block.rows.filter(r => !query || (r.search || r.label || r.text || "").toLowerCase().includes(query) || block.head.toLowerCase().includes(query)) : null;
  if (query && !block.head.toLowerCase().includes(query) && !(block.search || "").includes(query) && !(rows && rows.length)) {
    if (!block.special && !block.custom) return null;
    if (block.custom && !(block.search || "").includes(query)) return null;
    if (block.special && !(block.search || "").includes(query)) return null;
  }
  if (block.bare) return block.custom();
  const sec = el("section", "card block");
  const head = el("div", "card-head");
  if (block.icon) head.append(icon(block.icon, "card-icon"));
  head.append(el("h2", null, block.head));
  sec.append(head);
  if (block.text) sec.append(el("p", "card-desc", block.text));
  if (block.special === "layout") { sec.append(layoutChoices()); return sec; }
  if (block.custom) { sec.append(block.custom()); return sec; }
  if (!rows || !rows.length) return null;
  const body = el("div", "body");
  for (const sub of block.subheads || []) { /* placed by the rows below */ }
  for (const r of rows) {
    if (r.sub) { body.append(el("div", "subhead", r.sub)); continue; }
    if (r.kind === "note") {
      // A note with a condition (2026-12-12: the "See-through needs Windows 11" note showed on Linux and on Windows 11 too,
      // because notes skipped their `when`). A condition that throws counts as false.
      const n = el("div", "row-note pad", r.text);
      if (r.when) { const ok = () => { try { return !!r.when(); } catch (e) { return false; } }; n.hidden = !ok(); WHEN_ROWS.push([new WeakRef(n), ok]); }
      body.append(n); continue;
    }
    const rowEl = r.kind === "range" ? rangeRow(r) : r.kind === "external" ? externalLink(r) : switchRow(r);
    // Rows that only make sense in one mode (2026-11-27: see-through sliders only while see-through is on, wallpaper glass
    // only with a wallpaper): shown or hidden live as the mode changes.
    if (r.when) { rowEl.hidden = !r.when(); WHEN_ROWS.push([new WeakRef(rowEl), r.when]); }
    body.append(rowEl);
  }
  sec.append(body);
  return sec;
}

let current = PANES.find(p => "#" + p.id === location.hash)?.id || PANES[0].id; // about:folio#sync opens that pane

// Address bar: in place, or floating in the middle of the page like Spotlight / Zen (0.4.1b, folio-drag.js FolioFloat).
function floatCard() {
  const wrap = el("div");
  const seg = el("div", "body seg");
  const CHOICES = [
    ["off", "In place", "The address bar stays where it is."],
    ["typing", "Floating when typing", "It stays where it is when you click it or press Ctrl+L, and moves to the middle of the page when you start typing."],
    ["always", "Always floating", "It opens in the middle of the page as soon as you click it or press Ctrl+L, before you type."],
  ];
  const note = el("div", "row-note pad");
  const newTab = switchRow({ label: "Ctrl+T opens the floating bar (Enter opens the new tab)",
    get: () => prefs.getBoolPref("folio.urlbar.float.newtab", true), set: (on) => prefs.setBoolPref("folio.urlbar.float.newtab", on) });
  const draw = () => {
    const now = prefs.getStringPref("folio.urlbar.float", "off");
    seg.replaceChildren();
    for (const [v, label, text] of CHOICES) {
      const b = el("button", "row");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(now === v));
      b.append(el("span", "check radio"), el("span", "row-label", label));
      b.addEventListener("click", () => { prefs.setStringPref("folio.urlbar.float", v); draw(); });
      seg.append(b);
      if (now === v) note.textContent = text;
    }
    seg.append(note);
    newTab.hidden = now === "off";
  };
  draw();
  const body = el("div", "body");
  body.append(newTab);
  wrap.append(seg, body);
  return wrap;
}

// Page size: the global default zoom (Firefox's own setting). 125% is Folio's recommended default.
function zoomCard() {
  const card = el("div", "body seg");
  const win = browserWin();
  const Z = win?.FolioZoom;
  if (!Z) { card.append(el("div", "row-note pad", "Open a Folio window to change the page size.")); return card; }
  const VALUES = [1, 1.1, 1.25, 1.5, 1.75, 2];
  const draw = async () => {
    const now = Math.round((await Z.get()) * 100);
    card.replaceChildren();
    for (const v of VALUES) {
      const pct = Math.round(v * 100);
      const b = el("button", "row");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(now === pct));
      b.append(el("span", "check radio"), el("span", "row-label", pct + "%" + ""));
      b.addEventListener("click", async () => { await Z.set(v); draw(); });
      card.append(b);
    }
    // Sites with their own size
    // Only sites whose size differs from what they would have anyway: their own default (WhatsApp 125%), else the global
    // size (2026-11-26, Sammy: search.brave.com at 100% with a 100% default is not "its own size").
    const globalNow = await Z.get();
    const sites = (await Z.listSites()).filter(st => Math.abs(st.value - (Z.siteDefault?.(st.host) ?? globalNow)) > 0.001);
    const box = el("div", "zoom-sites");
    box.append(el("div", "subhead", "Sites with their own size"));
    for (const st of sites) {
      const row = el("div", "row static");
      row.append(el("span", "row-label", st.host));
      const sel = document.createElement("select"); sel.className = "text-field";
      for (const v of VALUES) { const o = document.createElement("option"); o.value = v; o.textContent = Math.round(v * 100) + "%"; if (Math.abs(v - st.value) < 0.001) o.selected = true; sel.append(o); }
      if (!VALUES.some(v => Math.abs(v - st.value) < 0.001)) { const o = document.createElement("option"); o.value = st.value; o.textContent = Math.round(st.value * 100) + "%"; o.selected = true; sel.prepend(o); }
      sel.addEventListener("change", async () => { await Z.setSite(st.host, Number(sel.value)); draw(); });
      const own = Z.siteDefault?.(st.host);
      const del = el("button", "row-btn", "Reset"); del.type = "button";
      del.title = own ? `Back to this site's default size (${Math.round(own * 100)}%)` : "Back to the default size";
      // Reset = the size the site has by default: its own default if it has one, else no saved size at all.
      del.addEventListener("click", async () => { if (own) await Z.setSite(st.host, own); else await Z.removeSite(st.host); draw(); });
      row.append(sel, del);
      box.append(row);
    }
    const add = el("div", "row static");
    const host = document.createElement("input"); host.className = "text-field"; host.placeholder = "Site"; host.setAttribute("aria-label", "Site");
    const sel = document.createElement("select"); sel.className = "text-field";
    for (const v of VALUES) { const o = document.createElement("option"); o.value = v; o.textContent = Math.round(v * 100) + "%"; if (v === 1.25) o.selected = true; sel.append(o); }
    const b = el("button", "row-btn", "Add"); b.type = "button";
    b.addEventListener("click", async () => {
      let h = host.value.trim().toLowerCase();
      try { h = new URL(/^[a-z]+:\/\//.test(h) ? h : "https://" + h).host; } catch (e) { h = ""; }
      if (!h) { host.setAttribute("aria-invalid", "true"); host.focus(); return; }
      await Z.setSite(h, Number(sel.value)); draw();
    });
    add.append(host, sel, b);
    box.append(add);
    card.append(box);
  };
  draw();
  return card;
}

// AI assistants. 2026-12-18 (PLAN-claude-in-folio.md phase 1): Folio is the MCP server itself (FolioClaude.sys.mjs):
// on/off at once (no restart), loopback + a secret key, no Marionette (no striped robot, no captchas).
// "Add to Claude Code" runs `claude mcp add` for the person; the same line can be copied.
function aiCard() {
  const body = el("div", "body");
  const P = "folio.ai.claude";
  const { FolioClaude } = ChromeUtils.importESModule("resource:///modules/FolioClaude.sys.mjs");
  FolioClaude.start();
  body.append(switchRow({ kind: "switch", label: "Let Claude use Folio", search: "claude ai control mcp agent",
    get: () => prefs.getBoolPref(P, false),
    set: (on) => { prefs.setBoolPref(P, on); setTimeout(draw, 50); } }));
  const status = el("div", "ai-status");
  const draw = () => {
    status.replaceChildren();
    if (!prefs.getBoolPref(P, false)) return;
    const cmd = FolioClaude.setupCommand();
    const r = el("div", "row static ai-setup");
    const add = el("button", "row-btn", "Add to Claude Code");
    add.type = "button";
    add.addEventListener("click", async () => {
      add.disabled = true; add.textContent = "Adding…";
      const res = await addToClaudeCode(FolioClaude);
      add.textContent = res.ok ? "Added" : "Copy the line instead";
      add.disabled = false;
      if (!res.ok) console.warn("Folio Claude setup:", res.why);
    });
    const copy = el("button", "row-btn", "Copy");
    copy.type = "button";
    copy.addEventListener("click", () => {
      Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(cmd);
      copy.textContent = "Copied"; setTimeout(() => (copy.textContent = "Copy"), 1600);
    });
    r.append(el("span", "row-label", FolioClaude.port ? "Claude Code" : "Starting…"), add, copy);
    status.append(r);
    const key = el("div", "row static");
    const fresh = el("button", "row-btn", "New key");
    fresh.type = "button";
    fresh.addEventListener("click", () => { FolioClaude.newToken(); draw(); });
    key.append(el("span", "row-label", "Key"), el("code", "ai-cmd", FolioClaude.token().slice(0, 6) + "…"), fresh);
    status.append(key);
  };
  const obs = () => draw();
  Services.obs.addObserver(obs, "folio-claude-state");
  window.addEventListener("unload", () => Services.obs.removeObserver(obs, "folio-claude-state"), { once: true });
  draw();
  body.append(status);
  return body;
}

// Runs `claude mcp add` (Claude Code's own command) so the person doesn't need a terminal. Replaces an older "folio" entry.
async function addToClaudeCode(FC) {
  try {
    const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
    const win = Services.appinfo.OS === "WINNT";
    const home = Services.dirsvc.get("Home", Ci.nsIFile).path;
    let exe = null;
    for (const name of win ? ["claude.exe", "claude.cmd"] : ["claude"]) {
      try { exe = await Subprocess.pathSearch(name); break; } catch (e) {}
    }
    if (!exe) {
      for (const p of win ? [] : [home + "/.local/bin/claude", home + "/.claude/local/claude", "/usr/local/bin/claude", "/opt/homebrew/bin/claude"]) {
        if (await IOUtils.exists(p)) { exe = p; break; }
      }
    }
    if (!exe) return { ok: false, why: "claude not found" };
    const run = async (args) => {
      const [command, argv] = exe.endsWith(".cmd") ? [Services.env.get("COMSPEC") || "C:\\Windows\\System32\\cmd.exe", ["/c", exe, ...args]] : [exe, args];
      const p = await Subprocess.call({ command, arguments: argv, environment: {}, environmentAppend: true, stderr: "stdout" });
      let out = "", s;
      while ((s = await p.stdout.readString())) out += s;
      const { exitCode } = await p.wait();
      return { exitCode, out };
    };
    await run(["mcp", "remove", "folio", "--scope", "user"]).catch(() => {});
    const r = await run(["mcp", "add", "--scope", "user", "--transport", "http", "folio", FC.url, "--header", "Authorization: Bearer " + FC.token()]);
    return r.exitCode === 0 ? { ok: true } : { ok: false, why: r.out };
  } catch (e) {
    return { ok: false, why: String(e) };
  }
}

// ---- Sounds: volumes, background music, your own tracks and the track editor (2026-11-27) ----
function volumeCard() {
  const body = el("div", "body");
  const r = (label, pref, dflt) => rangeRow({ kind: "range", label, min: 0, max: 100, step: 5, unit: "%", get: () => prefs.getIntPref(pref, dflt), set: (v) => prefs.setIntPref(pref, v) });
  body.append(r("All sounds", "folio.sounds.master", 100), r("Typing", "folio.typing.volume", 40), r("Music", "folio.music.volume", 35));
  return body;
}

const fmtTime = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60); return m + ":" + String(Math.floor(s % 60)).padStart(2, "0") + (s < 60 ? "." + Math.floor((s % 1) * 10) : ""); };
// A track's two colors: its own (built-in tracks carry them), or made from its name (your tracks).
function trackColors(tr) {
  if (tr?.colors?.length) return tr.colors;
  let h = 0; for (const c of (tr?.name || "x")) h = (h * 31 + c.charCodeAt(0)) % 360;
  return [`hsl(${h} 75% 70%)`, `hsl(${(h + 50) % 360} 70% 62%)`];
}

// The music player (2026-11-27, Sammy: "a calming orb that interacts with the music, each track its own color, buttons
// like a real music player, a panel with the list"). It drives the window that plays (FolioMusic.leader()).
function musicCard() {
  const body = el("div", "body music-card");
  const win = browserWin();
  if (!win?.FolioMusic) { body.append(el("div", "row-note pad", "Open a Folio window to play music.")); return body; }
  const M = () => win.FolioMusic.leader();
  const player = el("div", "mp");
  const orb = el("canvas", "mp-orb"); orb.width = orb.height = 520; orb.setAttribute("aria-hidden", "true");
  const info = el("div", "mp-info");
  const title = el("div", "mp-title"), sub = el("div", "mp-sub");
  const seek = el("input", "mp-seek"); seek.type = "range"; seek.min = 0; seek.max = 1000; seek.value = 0; seek.setAttribute("aria-label", "Position");
  const times = el("div", "mp-times"), tNow = el("span"), tLen = el("span"); times.append(tNow, tLen);
  const btn = (cls, label) => { const b = el("button", "mp-btn " + cls); b.type = "button"; b.title = label; b.setAttribute("aria-label", label); return b; };
  const bShuffle = btn("mp-shuffle", "Shuffle"), bPrev = btn("mp-prev", "Previous"), bPlay = btn("mp-play", "Play"), bNext = btn("mp-next", "Next");
  const controls = el("div", "mp-controls"); controls.append(bShuffle, bPrev, bPlay, bNext);
  const animate = () => {
    if (!pulso) return false;
    const put = (b, name, size) => { const s = pulso.makeIcon(document, name, { size, strokeWidth: 2, trigger: b }); if (s) { s.classList.add("mp-ic"); b.append(s); b.classList.add("pulso"); } return s; };
    put(bShuffle, "shuffle", 19); put(bPrev, "skip-back", 20); put(bNext, "skip-forward", 20);
    const pl = put(bPlay, "play", 24), pa = put(bPlay, "pause", 24);
    if (pl && pa) { pl.classList.add("mp-ic-play"); pa.classList.add("mp-ic-pause"); }
    return true;
  };
  if (!animate()) { const wait = setInterval(() => { if (animate()) clearInterval(wait); }, 300); setTimeout(() => clearInterval(wait), 5000); }
  info.append(title, sub, seek, times, controls);
  player.append(orb, info);
  const grid = el("div", "mp-grid"); grid.setAttribute("aria-label", "Tracks");
  const editorSlot = el("div", "music-editor-slot");
  const alertNote = (msg) => { const n = el("div", "row-note pad", msg); grid.after(n); setTimeout(() => n.remove(), 4000); };
  body.append(player, editorSlot, el("div", "mp-list-head", "Tracks"), grid);

  let tracks = [], seeking = false;
  bPlay.addEventListener("click", async () => {
    const on = prefs.getBoolPref("folio.music.enabled", false);
    if (!on && !M().state().id) { const first = tracks[0]; if (first && prefs.getStringPref("folio.music.track", "shuffle") !== "shuffle") return M().playTrack(prefs.getStringPref("folio.music.track", first.id)); }
    prefs.setBoolPref("folio.music.enabled", !on);
  });
  bNext.addEventListener("click", () => { if (!prefs.getBoolPref("folio.music.enabled", false)) prefs.setBoolPref("folio.music.enabled", true); M().step(1); });
  bPrev.addEventListener("click", () => M().step(-1));
  bShuffle.addEventListener("click", () => {
    const shuffle = prefs.getStringPref("folio.music.track", "shuffle") === "shuffle";
    prefs.setStringPref("folio.music.track", shuffle ? (M().state().id || tracks[0]?.id || "shuffle") : "shuffle");
    drawGrid();
  });
  seek.addEventListener("input", () => { seeking = true; });
  seek.addEventListener("change", () => { M().seek(seek.value / 1000); seeking = false; });

  const drawGrid = async () => {
    tracks = await win.FolioMusic.tracks();
    const st = M().state();
    grid.replaceChildren();
    for (const tr of tracks) {
      const [c1, c2] = trackColors(tr);
      const card = el("div", "mp-card" + (st.id === tr.id ? " on" : ""));
      card.style.setProperty("--c1", c1); card.style.setProperty("--c2", c2);
      const pick = el("button", "mp-card-play"); pick.type = "button"; pick.setAttribute("aria-label", "Play " + tr.name);
      const sw = el("span", "mp-swatch"); sw.append(el("i"), el("i"), el("i"));
      const e = tr.edit, len = (e.end > 0 ? e.end : tr.duration || 0) - (e.start || 0);
      pick.append(sw, el("span", "mp-card-name", tr.name), el("span", "mp-card-sub", (tr.user ? "Yours · " : "") + (len > 0 ? fmtTime(len) : "") + (e.loop ? " · loops" : "")));
      pick.addEventListener("click", () => M().playTrack(tr.id, prefs.getStringPref("folio.music.track", "shuffle") === "shuffle"));
      card.append(pick);
      grid.append(card);
    }
    const add = el("button", "mp-card mp-add"); add.type = "button";
    add.append(el("span", "mp-add-plus", "+"), el("span", "mp-card-name", "Add your own"), el("span", "mp-card-sub", "MP3, OGG, WAV, FLAC, M4A"));
    add.addEventListener("click", () => file.click());
    grid.append(add);
  };
  // The editor is always there, for the track that's playing (or the chosen one): no edit button, no waiting.
  const selectedId = () => M().state().id || (prefs.getStringPref("folio.music.track", "shuffle") !== "shuffle" ? prefs.getStringPref("folio.music.track", "") : "") || tracks[0]?.id;
  const openEditor = async (force = false) => {
    const id = selectedId();
    const cur = editorSlot.firstChild;
    if (!id || (!force && cur && (cur.dataset.track === id || cur.dataset.dirty))) return;
    const tr = (await win.FolioMusic.tracks()).find(x => x.id === id);
    if (!tr) return;
    const ed = await trackEditor(tr, win.FolioMusic, { onDone: (r) => { if (!r?.saved) { editorSlot.replaceChildren(); openEditor(true); } drawGrid(); } });
    ed.dataset.track = id;
    editorSlot.replaceChildren(ed);
  };
  // your own track: copied into the profile (never uploaded), then opened in the editor
  const file = el("input"); file.type = "file"; file.accept = "audio/*"; file.hidden = true;
  file.addEventListener("change", async () => {
    const f = file.files?.[0]; if (!f) return;
    const io = globalThis.IOUtils || win.IOUtils, dir = win.FolioMusic.userDir();
    await io.makeDirectory(dir, { ignoreExisting: true });
    const ext = (f.name.match(/\.[a-z0-9]{2,5}$/i)?.[0] || ".audio").toLowerCase();
    const id = "u" + Date.now().toString(36);
    await io.write(PathUtils.join(dir, id + ext), new Uint8Array(await f.arrayBuffer()));
    let peaks = null, duration = 0;
    try {
      const ac = new AudioContext(), b = await ac.decodeAudioData(await f.arrayBuffer()), d = b.getChannelData(0), n = 300, step = Math.floor(d.length / n) || 1;
      const pk = []; for (let i = 0; i < n; i++) { let mx = 0; for (let j = i * step, k = Math.min(d.length, j + step); j < k; j += 8) mx = Math.max(mx, Math.abs(d[j])); pk.push(mx); }
      const top = Math.max(...pk) || 1; peaks = pk.map(v => Math.round(v / top * 100) / 100); duration = Math.round(b.duration * 10) / 10; ac.close();
    } catch (er) { file.value = ""; alertNote("That file can't be played."); return; }
    const mine = win.FolioMusic.json("folio.music.user", []);
    mine.push({ id, name: f.name.replace(/\.[^.]+$/, "").slice(0, 60), file: id + ext, duration, peaks });
    prefs.setStringPref("folio.music.user", JSON.stringify(mine));
    file.value = ""; await drawGrid(); await M().playTrack(id); openEditor(true);
  });
  body.append(file);

  // ---- the orb: a soft glowing shape in the track's colors. Its edge ripples with the music's frequencies, its core
  // swells with the bass; paused, it just breathes. Drawn every frame while the page is visible.
  const bins = new Uint8Array(128), edge = new Float32Array(72);
  let col = [[157, 140, 255], [79, 209, 255]], target = col, lastId = "", raf = 0, phase = 0, bass = 0, energy = 0;
  const parse = (c) => { const d = document.createElement("i"); d.style.color = c; document.body.append(d); const m = getComputedStyle(d).color.match(/\d+/g).map(Number); d.remove(); return m.slice(0, 3); };
  const frame = () => {
    raf = requestAnimationFrame(frame);
    const st = M().state(), W = orb.width, R = W * 0.27, g = orb.getContext("2d");
    if (st.id !== lastId) {
      lastId = st.id; const tr = tracks.find(x => x.id === st.id);
      target = trackColors(tr || tracks[0]).map(parse);
      title.textContent = st.id ? st.name : "Background music";
      drawGrid(); openEditor();
    }
    col = col.map((c, i) => c.map((v, k) => v + (target[i][k] - v) * 0.04));     // colors glide to the new track's
    const playing = !!st.playing;
    if (playing) M().levels(bins); else bins.fill(0);
    let b = 0; for (let i = 1; i < 8; i++) b += bins[i]; b /= 7 * 255;
    let en = 0; for (let i = 0; i < 64; i++) en += bins[i]; en /= 64 * 255;
    bass += (b - bass) * 0.18; energy += (en - energy) * 0.1;
    phase += 0.006 + energy * 0.02;
    for (let i = 0; i < edge.length; i++) {
      const f = bins[2 + Math.floor((i < 36 ? i : 71 - i) * 1.4)] / 255;   // mirrored, so the shape stays balanced
      edge[i] += (f - edge[i]) * 0.2;
    }
    const breathe = playing ? 0 : Math.sin(phase * 3) * 0.04;
    g.clearRect(0, 0, W, W);
    const cx = W / 2, cy = W / 2, rgb = (c, a) => `rgba(${c.map(Math.round).join(",")},${a})`;
    const halo = g.createRadialGradient(cx, cy, R * 0.2, cx, cy, Math.min(W * 0.49, R * (1.55 + bass * 0.3)));
    halo.addColorStop(0, rgb(col[0], 0.35 + bass * 0.25)); halo.addColorStop(0.5, rgb(col[1], 0.12)); halo.addColorStop(1, rgb(col[1], 0));
    g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, W * 0.49, 0, Math.PI * 2); g.fill();
    g.beginPath();
    for (let i = 0; i <= edge.length; i++) {
      const k = i % edge.length, a = (k / edge.length) * Math.PI * 2 + phase * 0.4;
      const wob = Math.sin(a * 3 + phase * 2) * 0.03 + Math.sin(a * 5 - phase * 1.3) * 0.02;
      const r = R * (1 + breathe + wob + edge[k] * 0.32 + bass * 0.12);
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    const fill = g.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R * 1.3);
    fill.addColorStop(0, rgb(col[0].map(v => v + (255 - v) * 0.55), 0.95)); fill.addColorStop(0.55, rgb(col[0], 0.85)); fill.addColorStop(1, rgb(col[1], 0.75));
    g.fillStyle = fill; g.fill();
    g.globalCompositeOperation = "lighter";
    const core = g.createRadialGradient(cx, cy, 0, cx, cy, R * (0.6 + bass * 0.5));
    core.addColorStop(0, rgba1(255, 0.35 + bass * 0.4)); core.addColorStop(1, rgba1(255, 0));
    g.fillStyle = core; g.fill();
    g.globalCompositeOperation = "source-over";
    // transport
    bPlay.classList.toggle("playing", playing); bPlay.title = playing ? "Pause" : "Play"; bPlay.setAttribute("aria-label", bPlay.title);
    const shuffle = prefs.getStringPref("folio.music.track", "shuffle") === "shuffle";
    bShuffle.setAttribute("aria-pressed", String(shuffle));
    const on = prefs.getBoolPref("folio.music.enabled", false);
    sub.textContent = !on ? "Paused" : st.ducked ? "Quiet while a tab plays sound or Folio isn't in front" : shuffle ? "Shuffle" : "Playing this track";
    if (st.id) { if (!seeking) seek.value = Math.round(st.t / st.len * 1000); tNow.textContent = fmtTime(st.t); tLen.textContent = fmtTime(st.len); }
    else { tNow.textContent = ""; tLen.textContent = ""; }
    player.style.setProperty("--mp1", rgb(col[0], 1)); player.style.setProperty("--mp2", rgb(col[1], 1));
  };
  const rgba1 = (v, a) => `rgba(${v},${v},${v},${a})`;
  drawGrid().then(() => { openEditor(); if (!matchMedia("(prefers-reduced-motion: reduce)").matches) frame(); else { lastId = "x"; frame(); cancelAnimationFrame(raf); } });
  document.addEventListener("visibilitychange", () => { cancelAnimationFrame(raf); if (!document.hidden) frame(); });
  const onUser = () => drawGrid();
  prefs.addObserver("folio.music.user", onUser); prefs.addObserver("folio.music.edits", onUser);
  window.addEventListener("unload", () => { cancelAnimationFrame(raf); prefs.removeObserver("folio.music.user", onUser); prefs.removeObserver("folio.music.edits", onUser); }, { once: true });
  body.append(el("div", "row-note pad", "Music fades away while a tab plays sound or Folio isn't the window in front, and comes back after."));
  return body;
}

// The track editor: the waveform, drag the edges to trim, the fades, loop with a seamless seam. Plays your edits live.
async function trackEditor(tr, M, { onDone }) {
  const box = el("div", "track-editor");
  // Instant (2026-11-27, Sammy: "it takes a while to load the editor"): the waveform outline comes with the track
  // (music.json for the built-in ten, saved at import for yours). The full decode, needed only to play your edits
  // live and to find a loop, runs in the background after the editor is already on screen.
  const ctx = new AudioContext();
  let buf = null, ch0 = null, SR = 48000;
  const D = tr.duration || 1;
  const peaks = Float32Array.from(tr.peaks?.length ? tr.peaks : new Array(300).fill(0.3));
  const COLS = peaks.length, top = Math.max(...peaks) || 1;
  const ready = (async () => {
    let bytes;
    if (tr.user) bytes = await (globalThis.IOUtils || browserWin().IOUtils).read(PathUtils.join(M.userDir(), tr.file));
    else bytes = new Uint8Array(await (await fetch(tr.url)).arrayBuffer());
    buf = await ctx.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    ch0 = buf.getChannelData(0); SR = buf.sampleRate;
    for (const b of box.querySelectorAll("[data-needs-audio]")) b.disabled = false;
    return buf;
  })();
  ready.catch(() => { for (const b of box.querySelectorAll("[data-needs-audio]")) { b.disabled = true; b.title = "This file can't be played"; } });
  const e = { start: 0, end: D, fadeIn: 2, fadeOut: 3, loop: false, ...tr.edit };
  if (!(e.end > 0) || e.end > D) e.end = D;
  box.replaceChildren();
  const head = el("div", "te-head");
  const name = el("input", "text-field te-name"); name.value = tr.name; name.disabled = !tr.user; name.setAttribute("aria-label", "Track name");
  head.append(name, el("span", "te-len"));
  const canvas = el("canvas", "te-wave"); canvas.width = 1800; canvas.height = 220; canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Waveform: drag the left and right edges to trim, the top corners to set the fades");
  const ctl = el("div", "te-ctl");
  const num = (label, key, max) => {
    const l = el("label", "te-field"); const i = el("input", "text-field"); i.type = "number"; i.min = 0; i.step = 0.1; i.max = max;
    i.addEventListener("input", () => { const v = parseFloat(i.value); if (!isNaN(v)) { e[key] = Math.max(0, Math.min(max, v)); clamp(); paint(); } });
    l.append(el("span", "te-lab", label), i); l._in = i; l._key = key; return l;
  };
  const fStart = num("Start (s)", "start", D), fEnd = num("End (s)", "end", D), fIn = num("Fade in (s)", "fadeIn", 30), fOut = num("Fade out (s)", "fadeOut", 30);
  const loop = el("button", "row-btn te-loop"); loop.type = "button";
  const snap = el("button", "row-btn", "Find a seamless loop"); snap.type = "button"; snap.dataset.needsAudio = ""; snap.disabled = true;
  ctl.append(fStart, fEnd, fIn, fOut, loop, snap);
  const acts = el("div", "te-acts");
  const bPlay = el("button", "row-btn", "▶ Play"), bSeam = el("button", "row-btn", "▶ Hear the loop seam"), bSave = el("button", "row-btn te-save", "Save"),
    bReset = el("button", "row-btn", "Undo all edits"), bClose = el("button", "row-btn", "Close"), bDel = el("button", "row-btn danger", "Remove track");
  for (const b of [bPlay, bSeam, bSave, bReset, bClose, bDel]) b.type = "button";
  for (const b of [bPlay, bSeam]) { b.dataset.needsAudio = ""; b.disabled = true; }
  acts.append(bPlay, bSeam, el("span", "te-spacer"), bReset, ...(tr.user ? [bDel] : []), bSave);
  box.append(head, canvas, ctl, acts);

  const clamp = () => {
    e.start = Math.max(0, Math.min(e.start, D - 1)); e.end = Math.max(e.start + 1, Math.min(e.end, D));
    const len = e.end - e.start; e.fadeIn = Math.min(e.fadeIn, len / 2); e.fadeOut = Math.min(e.fadeOut, len / 2);
  };
  let playhead = -1, raf = 0, src = null, gainN = null;
  const X = (s) => s / D * canvas.width;
  const dirty = () => { box.dataset.dirty = "1"; };
  for (const ev of ["pointerdown", "keydown"]) canvas.addEventListener(ev, dirty);
  for (const elx of [fStart, fEnd, fIn, fOut]) elx._in.addEventListener("input", dirty);
  loop.addEventListener("click", dirty); snap.addEventListener("click", dirty); name.addEventListener("input", dirty);
  const paint = () => {
    const g = canvas.getContext("2d"), W = canvas.width, H = canvas.height, accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#9d8cff";
    g.clearRect(0, 0, W, H);
    for (let i = 0; i < COLS; i++) {
      const x = i / COLS * W, s = i / COLS * D, inside = s >= e.start && s <= e.end;
      let amp = peaks[i] / top;
      if (inside && s < e.start + e.fadeIn) amp *= (s - e.start) / e.fadeIn || 0;   // show the fades on the shape itself
      if (inside && s > e.end - e.fadeOut) amp *= (e.end - s) / e.fadeOut || 0;
      const h = Math.max(2, amp * (H * 0.84));
      g.fillStyle = inside ? accent : "rgba(255,255,255,.16)";
      g.fillRect(x, (H - h) / 2, Math.max(1, W / COLS - 0.6), h);
    }
    g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, 0, X(e.start), H); g.fillRect(X(e.end), 0, W - X(e.end), H);
    g.strokeStyle = "#fff"; g.lineWidth = 3;
    for (const s of [e.start, e.end]) { g.beginPath(); g.moveTo(X(s), 0); g.lineTo(X(s), H); g.stroke(); g.fillStyle = "#fff"; g.fillRect(X(s) - 7, H / 2 - 22, 14, 44); }
    g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 2; g.setLineDash([8, 6]);
    g.beginPath(); g.moveTo(X(e.start), H - 6); g.lineTo(X(e.start + e.fadeIn), 6); g.stroke();
    g.beginPath(); g.moveTo(X(e.end - e.fadeOut), 6); g.lineTo(X(e.end), H - 6); g.stroke(); g.setLineDash([]);
    g.fillStyle = "#fff"; for (const s of [e.start + e.fadeIn, e.end - e.fadeOut]) { g.beginPath(); g.arc(X(s), 8, 7, 0, 7); g.fill(); }
    if (playhead >= 0) { g.fillStyle = "#fff"; g.fillRect(X(playhead) - 1, 0, 2, H); }
    for (const f of [fStart, fEnd, fIn, fOut]) if (document.activeElement !== f._in) f._in.value = e[f._key].toFixed(1);
    loop.textContent = e.loop ? "Loop: on" : "Loop: off"; loop.setAttribute("aria-pressed", String(e.loop));
    head.querySelector(".te-len").textContent = fmtTime(e.end - e.start) + " of " + fmtTime(D);
  };
  // drag: the nearest of the two edges, or (top strip) the nearest fade point
  let drag = null;
  const at = (ev) => { const r = canvas.getBoundingClientRect(); return { s: (ev.clientX - r.left) / r.width * D, y: (ev.clientY - r.top) / r.height }; };
  canvas.addEventListener("pointerdown", (ev) => {
    const p = at(ev), near = (s) => Math.abs(X(s) - X(p.s)) / canvas.width * canvas.getBoundingClientRect().width;
    const cands = [["start", near(e.start)], ["end", near(e.end)], ...(p.y < 0.3 ? [["fadeIn", near(e.start + e.fadeIn)], ["fadeOut", near(e.end - e.fadeOut)]] : [])].sort((a, b) => a[1] - b[1]);
    if (cands[0][1] > 24) return;
    drag = cands[0][0]; canvas.setPointerCapture(ev.pointerId);
  });
  canvas.addEventListener("pointermove", (ev) => {
    if (!drag) return; const s = at(ev).s;
    if (drag === "start") e.start = s; else if (drag === "end") e.end = s;
    else if (drag === "fadeIn") e.fadeIn = Math.max(0, s - e.start); else e.fadeOut = Math.max(0, e.end - s);
    clamp(); paint();
  });
  canvas.addEventListener("pointerup", () => { drag = null; });
  canvas.addEventListener("keydown", (ev) => {
    const d = ev.shiftKey ? 1 : 0.1, k = ev.altKey ? "end" : "start";
    if (ev.key === "ArrowLeft") e[k] -= d; else if (ev.key === "ArrowRight") e[k] += d; else if (ev.key === " ") { ev.preventDefault(); play(); return; } else return;
    ev.preventDefault(); clamp(); paint();
  });
  loop.addEventListener("click", () => { e.loop = !e.loop; paint(); });
  // A seamless loop: move the end (within 2 s) to where the sound best matches the start, so the seam can't be heard.
  snap.addEventListener("click", () => {
    const W = Math.floor(0.12 * SR), a = Math.floor(e.start * SR), best = { i: Math.floor(e.end * SR), err: Infinity };
    for (let i = Math.max(a + SR, Math.floor((e.end - 2) * SR)), n = Math.min(ch0.length - W, Math.floor((e.end + 2) * SR)); i < n; i += 64) {
      let err = 0; for (let j = 0; j < W; j += 8) { const d = ch0[a + j] - ch0[i + j]; err += d * d; }
      if (err < best.err) { best.err = err; best.i = i; }
    }
    e.end = best.i / SR; e.loop = true; clamp(); paint();
  });
  const stopPlay = () => { try { src?.stop(); } catch (er) {} src = null; cancelAnimationFrame(raf); playhead = -1; paint(); };
  // Live playback of the edits, from `from` (seconds into the trimmed track); a loop goes round once to let you hear it.
  const play = (from = 0) => {
    stopPlay(); M.stopPreview?.();
    src = ctx.createBufferSource(); src.buffer = buf; gainN = ctx.createGain(); src.connect(gainN); gainN.connect(ctx.destination);
    const t0 = ctx.currentTime, start = e.start + from, vol = Math.max(0.05, M.volume || 0.35);
    const g = gainN.gain; g.setValueAtTime(from > 0 ? vol : 0, t0);
    if (from === 0) g.linearRampToValueAtTime(vol, t0 + Math.max(0.01, e.fadeIn));
    const len = e.end - start;
    if (e.loop) { src.loop = true; src.loopStart = e.start; src.loopEnd = e.end; }
    else { g.setValueAtTime(vol, t0 + Math.max(0, len - e.fadeOut)); g.linearRampToValueAtTime(0, t0 + len); }
    src.start(t0, start, e.loop ? undefined : len);
    const tick = () => { const el2 = ctx.currentTime - t0; let pos = start + el2; if (e.loop) pos = e.start + ((pos - e.start) % (e.end - e.start)); playhead = pos; paint(); if (src) raf = requestAnimationFrame(tick); };
    tick();
    src.onended = () => { if (!e.loop) stopPlay(); };
  };
  bPlay.addEventListener("click", () => (src ? stopPlay() : play()));
  bSeam.addEventListener("click", () => { const was = e.loop; e.loop = true; play(Math.max(0, e.end - e.start - 3)); setTimeout(() => { stopPlay(); e.loop = was; paint(); }, 6500); });
  bReset.addEventListener("click", () => { Object.assign(e, { start: 0, end: D, fadeIn: 2, fadeOut: 3, loop: !!tr.loop }); paint(); });
  const close = () => { stopPlay(); ctx.close(); onDone(); };
  bSave.addEventListener("click", () => {
    const all = M.json("folio.music.edits", {});
    all[tr.id] = { start: +e.start.toFixed(2), end: +e.end.toFixed(2), fadeIn: +e.fadeIn.toFixed(2), fadeOut: +e.fadeOut.toFixed(2), loop: e.loop };
    prefs.setStringPref("folio.music.edits", JSON.stringify(all));
    if (tr.user && name.value.trim()) { const mine = M.json("folio.music.user", []).map(x => x.id === tr.id ? { ...x, name: name.value.trim().slice(0, 60) } : x); prefs.setStringPref("folio.music.user", JSON.stringify(mine)); }
    delete box.dataset.dirty; bSave.textContent = "Saved"; setTimeout(() => (bSave.textContent = "Save"), 1400); onDone({ saved: true });
  });
  bDel.addEventListener("click", async () => {
    const mine = M.json("folio.music.user", []).filter(x => x.id !== tr.id);
    prefs.setStringPref("folio.music.user", JSON.stringify(mine));
    const all = M.json("folio.music.edits", {}); delete all[tr.id]; prefs.setStringPref("folio.music.edits", JSON.stringify(all));
    if (prefs.getStringPref("folio.music.track", "") === tr.id) prefs.setStringPref("folio.music.track", "shuffle");
    try { await (globalThis.IOUtils || browserWin().IOUtils).remove(PathUtils.join(M.userDir(), tr.file)); } catch (er) {}
    close();
  });
  window.addEventListener("unload", () => { stopPlay(); ctx.close(); }, { once: true });
  clamp(); paint();
  return box;
}

// Typing sounds (2026-11-27): on/off, volume, and which keyboard. Clicking a keyboard picks it and plays a
// few keys of it (even while the switch is off, so you can choose before turning it on). folio-typing.js plays them.
const TYPING_PACKS = [["oreo", "Oreo", "Creamy, soft"], ["crystal", "Crystal Purple", "Bright, light"], ["blue", "Clicky", "Loud click"],
  ["brown", "Soft", "Quiet, tactile"], ["black", "Deep", "Low, heavy"], ["topre", "Thock", "Round, muted"]];
function typingCard() {
  const body = el("div", "body");
  const win = browserWin();
  body.append(switchRow(prefSwitch("Play typing sounds", "folio.typing.enabled", false, "typing sounds keyboard")));
  const grid = el("div", "typing-packs");
  grid.setAttribute("role", "radiogroup"); grid.setAttribute("aria-label", "Keyboard sound");
  const draw = () => {
    grid.replaceChildren();
    const cur = prefs.getStringPref("folio.typing.pack", "oreo");
    for (const [id, name, note] of TYPING_PACKS) {
      const b = el("button", "typing-pack");
      b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(id === cur));
      b.append(el("span", "typing-play"), el("span", "typing-name", name), el("span", "typing-note", note));
      b.addEventListener("click", () => {
        prefs.setStringPref("folio.typing.pack", id);
        win?.FolioTyping?.preview(id);
        draw();
        grid.querySelector('[aria-checked="true"]')?.focus();
      });
      grid.append(b);
    }
  };
  draw();
  body.append(grid, el("div", "row-note pad", "Never in password fields. Folio only learns which kind of key you pressed (a letter, space, Enter or Backspace), never what you type."));
  return body;
}

// Wallpaper theme: pick an image, and Folio takes its colors and blurs it behind the sidebar. The card shows the picture
// and the two colors Folio took from it; either can be replaced with your own (2026-11-27, Sammy: "show the theme with the
// colors it extracted, and the ability to override them with a color wheel and hex and rgb codes").
const hexToRgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgbToHex = (rgb) => "#" + rgb.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const rgbToHsv = ([r, g, b]) => {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, max === 0 ? 0 : d / max, max];
};
const hsvToRgb = (h, s, v) => {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m].map(v => Math.round(v * 255));
};

// A color picker: a hue/saturation wheel, a brightness slider, hex and R G B fields. onChange(hex) fires live (throttled).
function colorPicker(startHex, onChange, onReset) {
  const box = el("div", "cp");
  let [h, s, v] = rgbToHsv(hexToRgb(startHex));
  const SIZE = 176;
  const wheel = document.createElement("canvas");
  wheel.width = wheel.height = SIZE; wheel.className = "cp-wheel";
  wheel.setAttribute("aria-label", "Color wheel"); wheel.tabIndex = 0;
  const dot = el("span", "cp-dot");
  const wheelWrap = el("div", "cp-wheel-wrap"); wheelWrap.append(wheel, dot);
  const val = document.createElement("input"); val.type = "range"; val.min = 0; val.max = 100; val.className = "cp-val"; val.setAttribute("aria-label", "Brightness");
  const hex = document.createElement("input"); hex.className = "text-field cp-hex"; hex.spellcheck = false; hex.setAttribute("aria-label", "Hex");
  const rgbIn = ["R", "G", "B"].map((n) => { const i = document.createElement("input"); i.type = "number"; i.min = 0; i.max = 255; i.className = "text-field cp-num"; i.setAttribute("aria-label", n); return i; });
  const fields = el("div", "cp-fields");
  const lab = (t, inp) => { const l = el("label", "cp-field"); l.append(el("span", "cp-lab", t), inp); return l; };
  fields.append(lab("Hex", hex), ...rgbIn.map((i, k) => lab("RGB"[k], i)));
  const reset = el("button", "row-btn", "Use the picture's color"); reset.type = "button";
  reset.addEventListener("click", onReset);
  const side = el("div", "cp-side"); side.append(fields, val, reset);
  box.append(wheelWrap, side);

  const drawWheel = () => {
    const ctx = wheel.getContext("2d"), img = ctx.createImageData(SIZE, SIZE), R = SIZE / 2;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const dx = x - R + 0.5, dy = y - R + 0.5, d = Math.hypot(dx, dy), i = (y * SIZE + x) * 4;
      if (d > R) continue;
      const [r, g, b] = hsvToRgb((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, d / R, v);
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = d > R - 1 ? Math.round((R - d) * 255) : 255;
    }
    ctx.putImageData(img, 0, 0);
  };
  let timer = 0;
  const emit = () => { clearTimeout(timer); timer = setTimeout(() => onChange(rgbToHex(hsvToRgb(h, s, v))), 70); };
  const paint = (from) => {
    const rgb = hsvToRgb(h, s, v), hx = rgbToHex(rgb);
    const R = SIZE / 2, a = h * Math.PI / 180;
    dot.style.left = (R + Math.cos(a) * s * R) + "px"; dot.style.top = (R + Math.sin(a) * s * R) + "px";
    dot.style.background = hx;
    if (from !== "hex") hex.value = hx;
    if (from !== "rgb") rgbIn.forEach((i, k) => { i.value = rgb[k]; });
    if (from !== "val") val.value = Math.round(v * 100);
    val.style.setProperty("--cp-top", rgbToHex(hsvToRgb(h, s, 1)));
  };
  const fromPoint = (e) => {
    const r = wheel.getBoundingClientRect(), R = r.width / 2;
    const dx = e.clientX - r.left - R, dy = e.clientY - r.top - R;
    h = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360; s = Math.min(1, Math.hypot(dx, dy) / R);
    if (v < 0.15) { v = 0.6; drawWheel(); }
    paint(); emit();
  };
  wheel.addEventListener("pointerdown", (e) => { wheel.setPointerCapture(e.pointerId); fromPoint(e); });
  wheel.addEventListener("pointermove", (e) => { if (wheel.hasPointerCapture(e.pointerId)) fromPoint(e); });
  wheel.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 15 : 3;
    if (e.key === "ArrowLeft") h = (h - step + 360) % 360; else if (e.key === "ArrowRight") h = (h + step) % 360;
    else if (e.key === "ArrowUp") s = Math.min(1, s + step / 100); else if (e.key === "ArrowDown") s = Math.max(0, s - step / 100); else return;
    e.preventDefault(); paint(); emit();
  });
  val.addEventListener("input", () => { v = val.value / 100; drawWheel(); paint("val"); emit(); });
  hex.addEventListener("input", () => {
    let x = hex.value.trim(); if (!x.startsWith("#")) x = "#" + x;
    if (/^#[0-9a-f]{3}$/i.test(x)) x = "#" + [...x.slice(1)].map(c => c + c).join("");
    if (!/^#[0-9a-f]{6}$/i.test(x)) { hex.classList.add("bad"); return; }
    hex.classList.remove("bad"); [h, s, v] = rgbToHsv(hexToRgb(x)); drawWheel(); paint("hex"); emit();
  });
  rgbIn.forEach((i) => i.addEventListener("input", () => {
    const rgb = rgbIn.map(x => Math.max(0, Math.min(255, parseInt(x.value, 10) || 0)));
    [h, s, v] = rgbToHsv(rgb); drawWheel(); paint("rgb"); emit();
  }));
  drawWheel(); paint();
  return box;
}

function themeCard() {
  const body = el("div", "body theme-card");
  const win = browserWin();
  const file = el("input");
  file.type = "file"; file.accept = "image/*"; file.hidden = true;
  file.addEventListener("change", async () => {
    const f = file.files && file.files[0];
    if (!f || !win?.FolioTheme) return;
    await win.FolioTheme.setWallpaper(f);
  });
  let previewUrl = null, openKey = null;
  const draw = async () => {
    const current = prefs.getStringPref("folio.theme.wallpaper.path", "");
    let pal = null; try { pal = JSON.parse(prefs.getStringPref("folio.theme.palette", "null")); } catch (e) {}
    const ov = (current && win?.FolioTheme?.overrideFor(current)) || {};
    body.replaceChildren();
    // The picture: read straight from its file here (a blob made in the browser window can't be opened by this page).
    const preview = el("div", "wallpaper-preview");
    if (current) {
      try {
        // A data: URL: this page's security policy allows only chrome: and data: images (img-src), so a blob: was blocked.
        if (previewUrl?.path !== current) {
          const io = globalThis.IOUtils || win?.IOUtils;
          const bytes = new Uint8Array(await io.read(current));
          const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(new Blob([bytes], { type: "image/jpeg" })); });
          previewUrl = { path: current, url };
        }
        preview.style.backgroundImage = `url("${previewUrl.url}")`;
      } catch (e) { preview.classList.add("missing"); }
    } else preview.classList.add("empty");
    body.append(preview);
    if (current && pal?.accent) {
      // The two colors: what Folio took from the picture, or yours.
      const colors = el("div", "theme-colors");
      for (const [key, label, autoKey] of [["accent", "Accent", "autoAccent"], ["sidebarBg", "Sidebar", "autoSidebarBg"]]) {
        const hx = pal[key], mine = !!ov[key];
        const b = el("button", "theme-swatch" + (openKey === key ? " open" : ""));
        b.type = "button"; b.setAttribute("aria-expanded", String(openKey === key));
        const chip = el("span", "theme-chip"); chip.style.background = hx;
        const txt = el("span", "theme-swatch-text");
        txt.append(el("span", "theme-swatch-label", label), el("span", "theme-swatch-hex", hx.toUpperCase() + (mine ? "  · yours" : "  · from the picture")));
        b.append(chip, txt);
        b.addEventListener("click", () => { openKey = openKey === key ? null : key; draw(); });
        colors.append(b);
      }
      body.append(colors);
      if (openKey) {
        const k = openKey;
        body.append(colorPicker(ov[k] || pal[k], (hx) => win?.FolioTheme?.setOverride(k, hx), () => { win?.FolioTheme?.setOverride(k, null); openKey = null; draw(); }));
      }
    }
    const row = el("div", "row static");
    const pick = el("button", "row-btn", current ? "Change image…" : "Choose image…");
    pick.type = "button"; pick.addEventListener("click", () => file.click());
    row.append(pick);
    if (current) {
      const clear = el("button", "row-btn danger", "Remove");
      clear.type = "button";
      clear.addEventListener("click", () => { openKey = null; win?.FolioTheme?.clearWallpaper(); });
      row.append(clear);
    }
    body.append(row, el("div", "row-note pad", current
      ? "The wallpaper of the current space. Folio takes its colors from it; click a color to pick your own."
      : "Pick any image for the current space. Folio takes its colors from it."), file);
  };
  // A new picture (or another space) redraws the card; new colors only repaint the swatches, so a drag on the wheel is
  // never interrupted by the card rebuilding under the pointer.
  const refreshSwatches = () => {
    let pal = null; try { pal = JSON.parse(prefs.getStringPref("folio.theme.palette", "null")); } catch (e) {}
    const current = prefs.getStringPref("folio.theme.wallpaper.path", "");
    const ov = (current && win?.FolioTheme?.overrideFor(current)) || {};
    if (!pal) return;
    body.querySelectorAll(".theme-swatch").forEach((sw, i) => {
      const k = ["accent", "sidebarBg"][i];
      sw.querySelector(".theme-chip").style.background = pal[k];
      sw.querySelector(".theme-swatch-hex").textContent = pal[k].toUpperCase() + (ov[k] ? "  \u00B7 yours" : "  \u00B7 from the picture");
    });
  };
  const onPath = () => { openKey = null; draw(); };
  const onPal = () => { if (!body.querySelector(".theme-swatch")) draw(); else refreshSwatches(); };
  prefs.addObserver("folio.theme.wallpaper.path", onPath);
  prefs.addObserver("folio.theme.palette", onPal);
  window.addEventListener("unload", () => { prefs.removeObserver("folio.theme.wallpaper.path", onPath); prefs.removeObserver("folio.theme.palette", onPal); });
  draw();
  return body;
}
// Keyboard Shortcuts: every shortcut of the browser, searchable. Click one, press the new keys (Esc cancels,
// Backspace clears). Taken combinations ask before replacing. The work is done by FolioKeys in the browser window.
// A shortcut as key chips: "Ctrl+Shift+C" -> [Ctrl] [Shift] [C]. Arrow names become arrows.
const KEY_GLYPHS = { "Left Arrow": "←", "Right Arrow": "→", "Up Arrow": "↑", "Down Arrow": "↓", "Left": "←", "Right": "→", "Up": "↑", "Down": "↓" };
function comboParts(text) {
  const parts = [];
  let cur = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "+" && cur) { parts.push(cur); cur = ""; } else cur += ch;
  }
  if (cur) parts.push(cur);
  const ORDER = ["Ctrl", "Alt", "Shift", "Super", "Meta", "Win"];
  const mods = parts.filter((p) => ORDER.includes(p)).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  return [...mods, ...parts.filter((p) => !ORDER.includes(p))].map((p) => KEY_GLYPHS[p] || p);
}
function comboEl(text) {
  const wrap = el("span", "combo");
  for (const p of comboParts(text)) wrap.append(el("kbd", "kbd" + (p.length === 1 ? " one" : ""), p));
  return wrap;
}
const KEY_ACT_ICONS = {
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
  clear: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
};
function keyAct(kind, title) {
  const b = el("button", "key-act");
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", title);
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (const m of KEY_ACT_ICONS[kind].matchAll(/<path d="([^"]+)"\/>/g)) {
    const path = document.createElementNS(SVGNS, "path");
    path.setAttribute("d", m[1]);
    svg.append(path);
  }
  b.append(svg);
  return b;
}
function keysCard() {
  const K = browserWin()?.FolioKeys;
  const body = el("div", "body keys");
  if (!K) { body.append(el("div", "row-note pad", "Shortcuts can be changed from a browser window.")); return body; }
  const search = el("input", "text-field keys-search");
  search.type = "search";
  search.placeholder = "Search shortcuts";
  const resetAll = el("button", "row-btn danger", "Reset all");
  resetAll.type = "button";
  let armed = null;
  resetAll.addEventListener("click", () => {
    if (!armed) {
      resetAll.textContent = "Click again to reset all";
      armed = setTimeout(() => { armed = null; resetAll.textContent = "Reset all"; }, 3000);
      return;
    }
    clearTimeout(armed); armed = null; resetAll.textContent = "Reset all";
    offerUndo(null, "All shortcuts reset");
    K.resetAll(); draw();
  });
  // Undo for anything that throws away a choice (one remove, or Reset all): the overrides as they were, for 10 s.
  let undo = null;
  const offerUndo = (id, text) => {
    clearTimeout(undo?.timer);
    undo = { id, text, snap: K.overrides(), timer: setTimeout(() => { undo = null; draw(); }, 10000) };
  };
  const undoBar = () => {
    const bar = el("div", "keys-undo");
    bar.setAttribute("role", "status");
    const b = el("button", "row-btn", "Undo"); b.type = "button";
    b.addEventListener("click", () => { const snap = undo.snap; clearTimeout(undo.timer); undo = null; K.setOverrides(snap); draw(); });
    bar.append(el("span", "", undo.text), b);
    return bar;
  };
  const top = el("div", "keys-top");
  top.append(search, resetAll);
  const list = el("div", "keys-list");
  body.append(top, list);

  let stopRecording = null;
  const cancel = () => { if (stopRecording) stopRecording(); };
  const record = (r, row, cap) => {
    cancel();
    K.suspend();
    cap.replaceChildren(el("span", "keycap-hint", "Press keys"));
    cap.classList.add("recording");
    row.classList.add("recording");
    const msg = el("div", "keys-msg");
    row.append(msg);
    let done = false;
    // The modifiers held so far show as chips while recording.
    const showHeld = (e) => {
      const held = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super"].filter(Boolean);
      cap.replaceChildren(held.length ? comboEl(held.join("+") + "+") : el("span", "keycap-hint", "Press keys"));
    };
    const onKey = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (e.repeat) return;
      if (["Control", "Alt", "Shift", "Meta", "OS", "AltGraph"].includes(e.key)) { showHeld(e); return; }
      const plain = !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;
      if (e.key === "Escape" && plain) { finish(); return; }
      // Del and Backspace are keys like any other here (2026-11-26, Sammy: re-recording Del as Del deleted the shortcut).
      // Removing a shortcut is only the explicit remove button, which can be undone.
      const c = K.captureCombo(e);
      if (!c) return;
      if (c.printable && c.bare) { msg.textContent = "Add Ctrl or Alt so it doesn't clash with typing."; return; }
      const clash = K.findConflict(c, r.id);
      if (!clash) { K.resume(); K.set(r.id, c); finish(); return; }
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("keyup", onUp, true);
      // While the "already uses it" prompt is up: shortcuts work again, and Escape cancels (2026-12-15, hunter B: Escape did
      // nothing and every Folio shortcut stayed paused until a click).
      K.resume();
      escClash = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); finish(); } };
      document.addEventListener("keydown", escClash, true);
      cap.replaceChildren(comboEl(K.pretty(c)));
      msg.replaceChildren();
      const say = el("span", "keys-msg-text");
      if (clash.internal) {
        say.append(el("b", "", clash.name), " already uses it");
        msg.append(say);
        const ok = el("button", "row-btn", "OK"); ok.type = "button"; ok.addEventListener("click", finish);
        msg.append(ok);
        return;
      }
      say.append(el("b", "", clash.name), " already uses it");
      msg.append(say);
      const rep = el("button", "row-btn primary", "Replace"); rep.type = "button";
      rep.addEventListener("click", () => { K.resume(); K.set(clash.id, null); K.set(r.id, c); finish(); });
      const no = el("button", "row-btn", "Cancel"); no.type = "button"; no.addEventListener("click", finish);
      msg.append(rep, no);
    };
    const onUp = (e) => { if (!done && !msg.firstChild) showHeld(e); };
    let escClash = null;
    const finish = () => {
      if (done) return;
      done = true;
      if (escClash) document.removeEventListener("keydown", escClash, true);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("keyup", onUp, true);
      window.removeEventListener("blur", finish);
      K.resume();
      stopRecording = null;
      draw();
    };
    stopRecording = finish;
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("keyup", onUp, true);
    window.addEventListener("blur", finish);
  };

  function draw() {
    const q = search.value.trim().toLowerCase();
    const rows = K.list().filter((r) => !q || `${r.name} ${K.GROUPS[r.group]} ${r.text} ${r.defaultText}`.toLowerCase().includes(q));
    list.replaceChildren();
    if (undo && undo.id === null) list.append(undoBar());
    if (!rows.length) { list.append(el("div", "row-note pad", "No shortcut matches.")); return; }
    let group = -1;
    for (const r of rows) {
      if (r.group !== group) { group = r.group; list.append(el("div", "subhead", K.GROUPS[group])); }
      const row = el("div", "keyrow");
      const cap = el("button", "keycap" + (r.text ? "" : " empty"));
      cap.type = "button";
      cap.append(r.text ? comboEl(r.text) : el("span", "keycap-hint", "None"));
      cap.addEventListener("click", () => record(r, row, cap));
      const acts = el("div", "key-acts");
      if (r.changed) {
        const reset = keyAct("reset", r.defaultText ? `Back to ${r.defaultText}` : "Back to no shortcut");
        reset.addEventListener("click", () => { K.reset(r.id); draw(); });
        acts.append(reset);
      }
      if (r.text) {
        const clear = keyAct("clear", "Remove this shortcut");
        clear.addEventListener("click", () => { offerUndo(r.id, `${r.name}: shortcut removed`); K.set(r.id, null); draw(); });
        acts.append(clear);
      }
      // Order: name, the key (what you click to change it), then the small actions at the far end, away from the key.
      row.append(el("span", "keyrow-name", r.name), cap, acts);
      if (r.changed) row.classList.add("changed");
      list.append(row);
      if (undo && undo.id === r.id) list.append(undoBar());
    }
  }
  search.addEventListener("input", () => { cancel(); draw(); });
  // Another window or the pref changed: show it.
  const obs = { observe: () => { if (!stopRecording) draw(); } };
  Services.prefs.addObserver("folio.keys.overrides", obs);
  window.addEventListener("unload", () => { Services.prefs.removeObserver("folio.keys.overrides", obs); K.resume(); }, { once: true });
  draw();
  return body;
}
// Limiters (Sammy, 2026-11-26): a 270-degree gauge with the live number in the middle,
// tick marks and a marker at the limit, an on/off switch, a slider with the value riding on its thumb over a MIN/MAX
// ruler, and a switch row at the bottom. Everything in the space's accent. They drive Folio's own limits
// (folio.limit.memoryMB / cpuPercent / lowPriority, applied live by FolioLimits in the browser window).
const SVGN = "http://www.w3.org/2000/svg";
const svgEl = (tag, attrs = {}) => { const n = document.createElementNS(SVGN, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
const LIMIT_ICONS = {
  ram: '<rect x="3" y="7" width="18" height="10" rx="1.5"/><path d="M7 17v2M11 17v2M15 17v2M7 10v4M11 10v4M15 10v4"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>',
};
function gxGauge() {
  // 270 degrees, from bottom-left (135deg) clockwise to bottom-right (405deg).
  const C = 110, R = 84, START = 135, SWEEP = 270;
  const pt = (r, deg) => { const a = deg * Math.PI / 180; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
  const arc = (r, a0, a1) => { const [x0, y0] = pt(r, a0), [x1, y1] = pt(r, a1); return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };
  const svg = svgEl("svg", { viewBox: "0 0 220 220", class: "lim-gauge", "aria-hidden": "true" });
  svg.append(svgEl("path", { d: arc(100, START, START + SWEEP), class: "lim-ring" }));
  const ticks = svgEl("g", { class: "lim-ticks" });
  for (let i = 0; i <= 40; i++) {
    const a = START + SWEEP * i / 40, major = i % 10 === 0;
    const [x0, y0] = pt(major ? 64 : 67, a), [x1, y1] = pt(73, a);
    ticks.append(svgEl("line", { x1: x0, y1: y0, x2: x1, y2: y1, class: major ? "major" : "" }));
  }
  svg.append(ticks);
  svg.append(svgEl("path", { d: arc(R, START, START + SWEEP), class: "lim-track" }));
  const LEN = 2 * Math.PI * R * SWEEP / 360;
  const val = svgEl("path", { d: arc(R, START, START + SWEEP), class: "lim-value", "stroke-dasharray": `${LEN} ${LEN}`, "stroke-dashoffset": String(LEN) });
  svg.append(val);
  const lim = svgEl("g", { class: "lim-limit" });
  const limLine = svgEl("line", {});
  const limDot = svgEl("circle", { r: "4.5" });
  lim.append(limLine, limDot);
  svg.append(lim);
  const labels = [0, 0.5, 1].map((f) => {
    const [x, y] = pt(f === 0.5 ? 112 : 104, START + SWEEP * f);
    const t = svgEl("text", { x: x.toFixed(1), y: (y + 4).toFixed(1), class: "lim-scale", "text-anchor": "middle" });
    svg.append(t);
    return t;
  });
  const num = svgEl("text", { x: "110", y: "116", class: "lim-num", "text-anchor": "middle" });
  const unit = svgEl("text", { x: "110", y: "142", class: "lim-unit", "text-anchor": "middle" });
  svg.append(num, unit);
  return {
    svg,
    set(value, max, limit, scale, n, u) {
      const f = Math.max(0, Math.min(1, value / max));
      val.setAttribute("stroke-dashoffset", String(LEN * (1 - f)));
      lim.classList.toggle("off", !limit);
      if (limit) {
        const a = START + SWEEP * Math.min(1, limit / max);
        const [x0, y0] = pt(R - 9, a), [x1, y1] = pt(R + 9, a), [dx, dy] = pt(100, a);
        limLine.setAttribute("x1", x0); limLine.setAttribute("y1", y0); limLine.setAttribute("x2", x1); limLine.setAttribute("y2", y1);
        limDot.setAttribute("cx", dx); limDot.setAttribute("cy", dy);
      }
      svg.classList.toggle("over", !!limit && value >= limit * 0.85);
      labels.forEach((t, i) => { t.textContent = scale[i]; });
      num.textContent = n;
      unit.textContent = u;
    },
  };
}
function gxSwitch(on, onChange, label) {
  const b = el("button", "lim-switch");
  b.type = "button";
  b.setAttribute("role", "switch");
  b.setAttribute("aria-label", label);
  const set = (v) => b.setAttribute("aria-checked", String(v));
  set(on);
  b.addEventListener("click", () => { const v = b.getAttribute("aria-checked") !== "true"; set(v); onChange(v); });
  b.folioSet = set;
  return b;
}
function gxLimiter(kind) {
  const ram = kind === "ram";
  const card = el("section", "lim-card");
  card.dataset.kind = kind;
  const head = el("div", "lim-head");
  const ic = svgEl("svg", { viewBox: "0 0 24 24", class: "lim-head-icon", "aria-hidden": "true" });
  for (const m of LIMIT_ICONS[kind].matchAll(/<(rect|path)([^>]*)\/>/g)) {
    const n = svgEl(m[1]);
    for (const a of m[2].matchAll(/(\w[\w-]*)="([^"]*)"/g)) n.setAttribute(a[1], a[2]);
    ic.append(n);
  }
  const title = el("div", "lim-title-wrap");
  title.append(el("h2", "lim-title", ram ? "RAM limiter" : "CPU limiter"), el("p", "lim-sub", ram ? "Limit how much RAM Folio can use" : "Limit how much CPU Folio can use"));
  const PREF = ram ? "folio.limit.memoryMB" : "folio.limit.cpuPercent";
  const LAST = PREF + ".last";
  const totalGB = Math.max(2, Math.round((Services.sysinfo.getProperty("memsize") || 8 * 1024 ** 3) / 1024 ** 3));
  const maxGB = Math.min(32, totalGB);
  const cur = () => prefs.getIntPref(PREF, 0);
  const last = () => prefs.getIntPref(LAST, ram ? 4096 : 50);
  const sw = gxSwitch(cur() > 0, (on) => {
    if (on) prefs.setIntPref(PREF, last());
    else { if (cur() > 0) prefs.setIntPref(LAST, cur()); prefs.setIntPref(PREF, 0); }
    sync();
  }, ram ? "RAM limiter" : "CPU limiter");
  head.append(ic, title, sw);
  // The CPU cap and "Yield to other apps" are enforced by Linux (systemd cgroups); elsewhere they would do nothing.
  if (!ram && Services.appinfo.OS !== "Linux") {
    title.querySelector(".lim-sub").textContent = "Linux only for now";
    sw.disabled = true;
    card.setAttribute("unavailable", "");
  }
  const gauge = gxGauge();
  const gwrap = el("div", "lim-gauge-wrap");
  gwrap.append(gauge.svg);

  // Slider: GB in 0.5 steps (RAM) or 5% steps (CPU); the value sits on the thumb.
  const sl = el("div", "lim-slider");
  const lab = el("div", "lim-slider-label", ram ? "Memory limit (GB)" : "Processor limit (%)");
  const track = el("div", "lim-range-wrap");
  const range = el("input", "lim-range");
  range.type = "range";
  if (ram) { range.min = "1"; range.max = String(maxGB); range.step = "0.5"; } else { range.min = "5"; range.max = "100"; range.step = "5"; }
  const bubble = el("span", "lim-bubble");
  track.append(range, bubble);
  const ruler = el("div", "lim-ruler");
  ruler.append(el("span", "", "MIN"), el("span", "lim-ruler-ticks"), el("span", "", "MAX"));
  sl.append(lab, track, ruler);
  const showRange = () => {
    const v = Number(range.value);
    const p = (v - Number(range.min)) / (Number(range.max) - Number(range.min));
    track.style.setProperty("--p", String(p));
    bubble.textContent = ram ? v.toFixed(1) : String(v);
  };
  range.addEventListener("input", () => {
    showRange();
    const v = ram ? Math.round(Number(range.value) * 1024) : Number(range.value);
    prefs.setIntPref(LAST, v);
    prefs.setIntPref(PREF, v);
    sw.folioSet(true);
    sync();
  });

  // Bottom row: RAM = what the guard did; CPU = yield to other apps (Folio's own "low priority").
  const foot = el("div", "lim-foot");
  let note = null;
  if (ram) {
    const t = el("div", "lim-foot-text");
    t.append(el("div", "lim-foot-title", "Sleeping tabs"));
    note = el("div", "lim-foot-note", "Near the limit, the tabs you use least go to sleep first.");
    t.append(note);
    foot.append(t);
  } else {
    const t = el("div", "lim-foot-text");
    t.append(el("div", "lim-foot-title", "Yield to other apps"), el("div", "lim-foot-note", "When the computer is busy, Folio steps back."));
    const ysw = gxSwitch(prefs.getBoolPref("folio.limit.lowPriority", false), (on) => prefs.setBoolPref("folio.limit.lowPriority", on), "Yield to other apps");
    if (Services.appinfo.OS !== "Linux") ysw.disabled = true;
    foot.append(t, ysw);
  }
  card.append(head, gwrap, sl, foot);

  let usage = 0; // bytes (RAM) or percent (CPU)
  let lastCpu = null;
  function sync() {
    const lim = cur();
    card.toggleAttribute("off", lim === 0);
    if (document.activeElement !== range) {
      range.value = String(ram ? (lim || last()) / 1024 : (lim || last()));
      showRange();
    }
    if (ram) {
      const gb = usage / 1024 ** 3;
      const big = gb >= 1 ? gb.toFixed(1) : String(Math.round(usage / 1024 ** 2));
      gauge.set(gb, maxGB, lim / 1024, ["0", String(maxGB / 2), String(maxGB)], big, gb >= 1 ? "GB" : "MB");
    } else {
      gauge.set(usage, 100, lim, ["0", "50", "100"], String(Math.round(usage)), "%");
    }
  }
  const tick = async () => {
    if (!card.isConnected && tick.started) { clearInterval(timer); prefs.removeObserver(PREF, sync); return; }
    tick.started = true;
    const win = browserWin();
    try {
      if (ram) {
        if (win?.FolioTabs) usage = await win.FolioTabs.totalBytes();
        const g = win?.FolioLimits?.lastGuard;
        if (note && g) note.textContent = `Last time: ${g.count} tab${g.count > 1 ? "s" : ""} went to sleep, ${Math.max(0, Math.round((Date.now() - g.time) / 60000))} min ago.`;
      } else {
        const info = await ChromeUtils.requestProcInfo();
        const total = (info.cpuTime || 0) + (info.children || []).reduce((s, c) => s + (c.cpuTime || 0), 0);
        const now = performance.now();
        if (lastCpu) {
          const cores = Math.max(1, navigator.hardwareConcurrency || 1);
          usage = Math.min(100, Math.max(0, (total - lastCpu.total) / 1e6 / (now - lastCpu.now) / cores * 100));
        }
        lastCpu = { total, now };
      }
    } catch (e) { /* busy */ }
    sync();
  };
  const timer = setInterval(tick, 1500);
  prefs.addObserver(PREF, sync);
  window.addEventListener("unload", () => { clearInterval(timer); prefs.removeObserver(PREF, sync); }, { once: true });
  sync();
  tick();
  return card;
}
// Live readout for the Performance pane.
const mbText = (bytes) => bytes >= 1024 ** 3 ? (bytes / 1024 ** 3).toFixed(1) + " GB" : Math.round(bytes / 1024 ** 2) + " MB";
function perfCard() {
  const card = el("div", "body");
  const row = el("div", "row static col");
  const l = el("span", "row-label", "Reading...");
  const note = el("span", "row-note", "");
  row.append(l, note);
  card.append(row);
  let first = true;
  const tick = async () => {
    // Stop once the card has been taken off the page (the first call happens before it is added).
    if (!first && !card.isConnected) { clearInterval(id); return; }
    first = false;
    const win = browserWin();
    if (!win?.FolioTabs || !win?.FolioLimits) return;
    try {
      const b = await win.FolioTabs.totalBytes();
      const lim = prefs.getIntPref("folio.limit.memoryMB", 0);
      const unit = await win.FolioLimits.unit();
      l.textContent = `Folio is using ${mbText(b)} right now` + (lim ? ` of your ${mbText(lim * 1048576)} limit` : "");
      const g = win.FolioLimits.lastGuard;
      const linux = Services.appinfo.OS === "Linux";
      note.textContent = (unit ? "The system holds Folio to your limits."
        : linux ? "When you turn on a limit, the system enforces it."
        : "On this system the RAM limiter works by putting tabs to sleep. The CPU limiter is Linux only for now.")
        + (g ? ` Last guard: put ${g.count} tab${g.count > 1 ? "s" : ""} to sleep ${Math.max(0, Math.round((Date.now() - g.time) / 60000))} min ago.` : "");
    } catch (e) { /* window busy */ }
  };
  const id = setInterval(tick, 2000);
  tick();
  return card;
}

function draw() {
  const query = document.getElementById("search").value.trim().toLowerCase();
  const navRoot = document.getElementById("nav-items");
  const root = document.getElementById("panes");
  const empty = document.getElementById("empty");
  navRoot.replaceChildren();
  root.replaceChildren();
  empty.hidden = true;

  NAV_GROUPS.forEach((ids, gi) => {
    if (gi > 0) navRoot.append(el("div", "nav-sep"));
    for (const id of ids) {
      const pane = PANES.find(p => p.id === id);
      const b = el("button", "nav-item");
      b.type = "button";
      b.dataset.pane = pane.id;
      const tile = el("span", "nav-tile");
      tile.append(icon(pane.icon));
      b.append(tile, el("span", "nav-label", pane.name));
      b.title = pane.name; // very narrow windows show only the icons
      b.addEventListener("pointerenter", () => b.querySelector(".folio-pulso")?.folioPlay?.());
      if (!query && pane.id === current) {
        b.setAttribute("aria-current", "page");
        requestAnimationFrame(() => b.scrollIntoView({ block: "nearest", inline: "nearest" })); // narrow: the tab row scrolls to it
      }
      b.addEventListener("click", () => { current = pane.id; document.getElementById("search").value = ""; draw(); });
      navRoot.append(b);
    }
  });

  const shown = query ? PANES : PANES.filter(p => p.id === current);
  let any = false;
  for (const pane of shown) {
    const sec = el("div", "pane");
    const title = el("h1", "pane-title");
    title.append(icon(pane.icon, "pane-icon"), el("span", null, pane.name));
    setTimeout(() => title.querySelector(".folio-pulso")?.folioPlay?.(), 320);
    sec.append(title);
    let paneAny = false;
    for (const block of pane.blocks) {
      const g = renderBlock(block, query);
      if (g) { sec.append(g); paneAny = true; }
    }
    if (paneAny || !query) { root.append(sec); any = any || paneAny; }
  }
  empty.hidden = any || !query;
}

document.getElementById("search").addEventListener("input", draw);
document.getElementById("reset").addEventListener("click", () => {
  for (const item of FOLIO_ELEMENTS) prefs.clearUserPref("folio.hide." + item.key);
  for (const p of ["folio.island", "folio.sidebar.hidden", "folio.sidebar.width", "folio.toolbar.sidebar", "folio.toolbar.bottom", "folio.toolbar.sidebarBottom"]) prefs.clearUserPref(p);
  draw();
});

draw();
