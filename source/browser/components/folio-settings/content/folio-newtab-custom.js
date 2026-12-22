/* Folio new tab, made yours (2026-12-15, Sammy: "users customize the new tab... their own logo in place of the F, their own
   pages"). Widgets and custom CSS were removed on 2026-12-16 (Sammy changed his mind: do not add them).
   Files live in <profile>/folio-newtab/: logo.
   Costs nothing until used: no file is read unless its setting is on.
   Safety: "Your own page" opens as an ordinary web page (file:/https:), never
   with this page's browser powers. */
window.NT = (() => {
  const P = Services.prefs;
  const DIR = PathUtils.join(PathUtils.profileDir, "folio-newtab");
  const file = (n) => PathUtils.join(DIR, n);
  const blobs = new Map();
  async function fileUrl(name, type) {
    if (blobs.has(name)) URL.revokeObjectURL(blobs.get(name));
    try {
      const bytes = await IOUtils.read(file(name));
      // Pictures are saved without an extension: an SVG only draws with its own type; other formats are sniffed.
      if (type === "image/*") type = new TextDecoder().decode(bytes.slice(0, 512)).includes("<svg") ? "image/svg+xml" : "";
      const u = URL.createObjectURL(new Blob([bytes], type ? { type } : {})); blobs.set(name, u); return u;
    } catch (e) { return ""; }
  }
  async function saveUpload(f, base) {
    await IOUtils.makeDirectory(DIR, { ignoreExisting: true });
    await IOUtils.write(file(base), new Uint8Array(await f.arrayBuffer()));
  }
  const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v !== undefined) e.setAttribute(k, v); } e.append(...kids); return e; };
  const pick = (accept) => new Promise((res) => { const i = el("input", { type: "file", accept }); i.addEventListener("change", () => res(i.files?.[0] || null)); i.click(); });

  // ---- Your own page instead of this one ----
  function ownPage() {
    const u = P.getStringPref("folio.newtab.page", "").trim();
    if (!/^(https?|file):/i.test(u)) return false;
    location.replace(u);
    return true;
  }

  // ---- Logo: Folio's F, your picture, or nothing ----
  async function applyLogo() {
    const mode = P.getStringPref("folio.newtab.logo", "folio");
    const mark = document.querySelector(".mark");
    let mine = document.querySelector(".mark-own");
    document.body.classList.toggle("no-logo", mode === "none");
    const resetMask = () => { mark.style.removeProperty("mask-image"); mark.classList.remove("own-shape"); };
    if (mode !== "image") { mine?.remove(); resetMask(); mark.hidden = mode === "none"; return; }
    const url = await fileUrl("logo", "image/*");
    if (!url) { mark.hidden = false; mine?.remove(); resetMask(); return; }
    // "Match wallpaper" (2026-12-16, Sammy: "the wallpaper doesn't match the Spider-Man face"): the picture's SHAPE becomes
    // the same glass as Folio's F (the wallpaper, blurred and brightened, with its accent), so any logo fits any wallpaper.
    if (P.getBoolPref("folio.newtab.logoMatch", false)) {
      mine?.remove();
      mark.hidden = false; mark.classList.add("own-shape");
      mark.style.setProperty("mask-image", `url("${url}")`);
      return;
    }
    resetMask();
    mark.hidden = true;
    if (!mine) { mine = el("img", { class: "mark-own", alt: "" }); mark.after(mine); }
    mine.src = url;
  }

  // ---- The Customize panel ----
  function panel() {
    document.querySelector(".nt-panel")?.remove();
    const seg = (name, pref, opts, get, set) => {
      const cur = get();
      return el("div", { class: "nt-row nt-col" }, el("div", { class: "nt-label" }, name),
        el("div", { class: "nt-seg", role: "radiogroup", "aria-label": name }, ...opts.map(([v, label]) => el("button", { type: "button", role: "radio", "aria-checked": String(v === cur), class: v === cur ? "on" : "", onclick: async () => { await set(v); panel(); } }, label))));
    };
    const toggle = (name, on, set) => el("label", { class: "nt-row nt-toggle" }, el("span", { class: "nt-label" }, name),
      Object.assign(el("input", { type: "checkbox", role: "switch" }), { checked: on, onchange(e) { set(e.target.checked); } }),
      el("span", { class: "nt-switch", "aria-hidden": "true" }));
    const page = el("input", { class: "nt-input", type: "text", spellcheck: "false", "aria-label": "Open a website instead of this page" });
    page.value = P.getStringPref("folio.newtab.page", "");
    page.addEventListener("change", () => P.setStringPref("folio.newtab.page", page.value.trim()));
    const p = el("aside", { class: "nt-panel", role: "dialog", "aria-label": "Customize new tab" },
      el("div", { class: "nt-head" }, el("div", { class: "nt-title" }, "Customize"), el("button", { class: "nt-close", type: "button", "aria-label": "Close", onclick: () => close() }, "×")),
      seg("Logo", "folio.newtab.logo", [["folio", "Folio"], ["image", "Your picture"], ["none", "None"]], () => P.getStringPref("folio.newtab.logo", "folio"), async (v) => {
        if (v === "image") { const f = await pick("image/*"); if (!f) return; await saveUpload(f, "logo"); }
        P.setStringPref("folio.newtab.logo", v);
      }),
      ...(P.getStringPref("folio.newtab.logo", "folio") === "image" ? [toggle("Match wallpaper", P.getBoolPref("folio.newtab.logoMatch", false), (v) => P.setBoolPref("folio.newtab.logoMatch", v))] : []),
      toggle("Clock", P.getBoolPref("folio.newtab.showClock", true), (v) => P.setBoolPref("folio.newtab.showClock", v)),
      toggle("Memory saved today", P.getBoolPref("folio.newtab.saved", true), (v) => { if (v) closedHere = false; P.setBoolPref("folio.newtab.saved", v); }),
      toggle("Greeting", P.getBoolPref("folio.newtab.greeting", true), (v) => P.setBoolPref("folio.newtab.greeting", v)),
      seg("Weekend", "folio.newtab.weekend", [["auto", "Auto"], ["fri-sat", "Fri–Sat"], ["sat-sun", "Sat–Sun"], ["fri", "Fri"], ["sun", "Sun"]],
        () => P.getStringPref("folio.newtab.weekend", "auto"), (v) => P.setStringPref("folio.newtab.weekend", v)),
      el("div", { class: "nt-row nt-col" }, el("div", { class: "nt-label" }, "Open a website instead"), page));
    const close = () => { p.classList.add("closing"); setTimeout(() => p.remove(), 200); };
    p.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    document.body.append(p);
  }

  // The saved pill and the kind line live at the bottom of the page, so the F and the clock stay alone in the middle.
  function bottom() {
    let b = document.querySelector(".nt-bottom");
    if (!b) { b = el("div", { class: "nt-bottom" }); document.body.append(b); }
    return b;
  }

  let closedHere = false; // the X closes the pill on this tab only (Sammy 2026-12-16: it should always show)

  // "Folio saved you 1.4 GB today": memory released by sleeping tabs (folio-tabs.js counts it). Hidden at 0.
  function applySaved() {
    let pill = document.querySelector(".saved");
    const day = new Date().toLocaleDateString("en-CA");
    const mbs = P.getStringPref("folio.saved.day", "") === day ? P.getIntPref("folio.saved.todayMB", 0) : 0;
    if (!P.getBoolPref("folio.newtab.saved", true) || mbs < 1 || closedHere) { pill?.remove(); return; }
    if (!pill) { pill = el("div", { class: "saved" }); bottom().prepend(pill); }
    const fmt = (m) => m >= 1024 ? (m / 1024).toFixed(1) + " GB" : m + " MB";
    const total = P.getIntPref("folio.saved.totalMB", 0), tabs = P.getIntPref("folio.saved.todayTabs", 0);
    // Hover (or keyboard focus) opens the rest of the story: all-time total and how many tabs slept (2026-12-16).
    pill.tabIndex = 0;
    const x = el("button", { class: "saved-x", type: "button", "aria-label": "Close", onclick: (e) => {
      e.stopPropagation(); closedHere = true; pill.classList.add("closing"); setTimeout(() => pill.remove(), 220);
    } });
    pill.replaceChildren(x,
      el("span", { class: "saved-line" }, "Folio saved you ", el("b", {}, fmt(mbs)), " of memory today"),
      el("span", { class: "saved-more" },
        el("span", {}, el("b", {}, fmt(Math.max(total, mbs))), " since you started using Folio"),
        tabs > 0 ? el("span", {}, "from ", el("b", {}, String(tabs)), tabs === 1 ? " tab that slept while you weren't using it" : " tabs that slept while you weren't using them") : el("span", {}, "from tabs that slept while you weren't using them")));
  }

  // ---- A kind line on every new tab (2026-12-16, Sammy: like Vesktop's "you look beautiful today") ----
  // Shuffled each time. Time-aware, and the weekend line
  // follows the user's own weekend: automatic from the region (Fri-Sat in Syria and most Arab countries, Sat-Sun in most
  // of the West), or chosen in Customize.
  const LINES = {
    morning: ["Good morning ☀ have a good one", "Morning! Coffee first, tabs later", "A fresh day. Go make it yours", "Rise and shine", "Today's a good day to start something", "Morning. You've got this"],
    afternoon: ["Hope your day is going well", "Take a sip of water, you deserve it", "You're doing great today", "Halfway there, keep going", "Stretch a little, your back will thank you", "Proud of you for showing up today"],
    evening: ["Good evening. Time to slow down a little", "Hope today was kind to you", "Evening already? You did well", "Take a breath, the day is almost done", "You earned a calm evening", "Whatever today was, you made it through"],
    night: ["It's late, don't forget to sleep 🌙", "Night owl mode. Be kind to your eyes", "Still here? Rest soon", "The tabs will wait until tomorrow", "Sleep is a feature too", "Quiet hours. Take it easy"],
    any: ["You look great today", "Glad you're here", "Have a lovely day", "You've got this", "Be gentle with yourself today", "Small steps still count", "You're doing better than you think", "Somebody is happy you exist"],
  };
  const WEEKEND = { "fri-sat": [5, 6], "sat-sun": [6, 7], "fri": [5], "sun": [7] }; // ISO days, 1 = Monday
  function weekendDays() {
    const w = P.getStringPref("folio.newtab.weekend", "auto");
    if (WEEKEND[w]) return WEEKEND[w];
    try {
      const loc = new Intl.Locale(Services.locale.regionalPrefsLocales[0]);
      const info = loc.getWeekInfo?.() || loc.weekInfo;
      if (info?.weekend?.length) return info.weekend;
    } catch (e) {}
    return [6, 7];
  }
  function greetingLine() {
    const now = new Date(), h = now.getHours(), iso = now.getDay() || 7;
    const wk = weekendDays();
    const pickOne = (a) => a[Math.floor(Math.random() * a.length)];
    if (wk.includes(iso)) return pickOne(["Happy weekend! Enjoy it", "It's the weekend. Take it easy"]);
    if (wk.includes(iso + 1) || (iso === 7 && wk.includes(1))) return "The weekend is almost here";
    const part = h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 22 ? "evening" : "night";
    return Math.random() < 0.35 ? pickOne(LINES.any) : pickOne(LINES[part]);
  }
  function applyGreeting() {
    document.querySelector(".greeting")?.remove();
    if (!P.getBoolPref("folio.newtab.greeting", true)) return;
    // A new line on every new tab (Sammy 2026-12-16), never the same one twice in a row.
    const last = P.getStringPref("folio.newtab.greetLast", "");
    let line = greetingLine();
    for (let i = 0; i < 6 && line === last; i++) line = greetingLine();
    P.setStringPref("folio.newtab.greetLast", line);
    const g = el("div", { class: "greeting" }, line, el("i", { class: "greet-heart", "aria-hidden": "true" })); // heart at the end (Sammy)
    bottom().append(g);
  }

  // ---- One small card, at most three in a lifetime (0.5.2b, Sammy): the phone app, a few days later the Discord, after two
  // weeks Ko-fi. Each is there for one day or until it's closed or used, then never again. folio.newtab.cards remembers.
  const DAY = 86400000, CARDS_PREF = "folio.newtab.cards";
  const CARDS = [
    { id: "phone", after: 0, icon: "android", title: "Folio is on Android too", text: "Your spaces, bookmarks and open tabs, on your phone.", go: "Get it", url: "about:folio#community",
      skip: () => P.getStringPref("folio.sync.key", "") !== "" },
    { id: "discord", after: 3, icon: "discord", title: "Folio has a Discord", text: "Ask for features, report bugs and talk to the person who makes Folio.", go: "Join", url: "https://discord.gg/NCdM68y3Xa" },
    { id: "kofi", after: 14, icon: "kofi", title: "Support Folio", text: "Made by one person, with no ads, tracking or investors. You can help keep it going.", go: "Ko-fi", url: "https://ko-fi.com/sammynashed" },
  ];
  const cardState = () => { try { return JSON.parse(P.getStringPref(CARDS_PREF, "{}")) || {}; } catch (e) { return {}; } };
  const saveCards = (s) => P.setStringPref(CARDS_PREF, JSON.stringify(s));
  function dueCard(s, now) {
    const first = s.start || now;
    return CARDS.find((c) => {
      const at = s[c.id];
      if (at === "done") return false;
      if (at) return now - at < DAY;                                   // its one day
      return now - first >= c.after * DAY && !c.skip?.();
    });
  }
  async function applyCard() {
    if (window.browsingContext?.usePrivateBrowsing || document.visibilityState !== "visible") return;
    const now = Date.now(); let s = cardState();
    if (!s.start) {
      // A brand new Folio stays quiet for its first day; everyone else starts now.
      let made = 0;
      try { made = await (await ChromeUtils.importESModule("resource://gre/modules/ProfileAge.sys.mjs").ProfileAge()).created; } catch (e) {}
      s = cardState();
      if (!s.start) { s.start = now - made < DAY ? made + DAY : now; saveCards(s); }
    }
    const c = dueCard(s, now), old = document.querySelector(".nt-card");
    if (old?.dataset.id === c?.id) return;
    old?.remove();
    if (!c || s.start > now) return;
    if (!s[c.id]) { s[c.id] = now; saveCards(s); }
    const done = () => { const t = cardState(); t[c.id] = "done"; saveCards(t); };
    const card = el("aside", { class: "nt-card", "aria-label": c.title }, el("i", { class: "nt-card-icon" }),
      el("div", { class: "nt-card-words" }, el("b", {}, c.title), el("span", {}, c.text)),
      el("button", { class: "nt-card-go", type: "button", onclick: () => { done(); window.browsingContext.topChromeWindow.openTrustedLinkIn(c.url, "tab"); } }, c.go),
      el("button", { class: "nt-card-x", type: "button", "aria-label": "Close", onclick: done }));
    card.dataset.id = c.id;
    card.querySelector(".nt-card-icon").style.maskImage = `url("chrome://browser/content/folio-settings/icons/${c.icon}.svg")`;
    document.body.append(card);
  }
  function cardChanged() {   // closed here or on another tab: leave everywhere
    const card = document.querySelector(".nt-card");
    if (card && cardState()[card.dataset.id] === "done") { card.classList.add("closing"); setTimeout(() => card.remove(), 220); }
  }

  function applyClock() { document.querySelector(".clock").hidden = !P.getBoolPref("folio.newtab.showClock", true); }

  async function init() {
    if (ownPage()) return;
    applyClock(); applyLogo(); applySaved(); applyGreeting(); applyCard();
    document.addEventListener("visibilitychange", applyCard);
    for (const [pref, fn] of [["folio.saved.todayMB", applySaved], ["folio.newtab.saved", applySaved], ["folio.newtab.logo", applyLogo], ["folio.newtab.logoMatch", applyLogo], ["folio.newtab.showClock", applyClock], [CARDS_PREF, cardChanged]]) {
      P.addObserver(pref, fn);
      window.addEventListener("unload", () => P.removeObserver(pref, fn), { once: true });
    }
  }
  return { init, panel };
})();
window.NT.init();
