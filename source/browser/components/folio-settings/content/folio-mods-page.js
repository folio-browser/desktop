/* Folio Settings > Mods. The previews are real: a small copy of Folio's window (same ids and classes) in a shadow root, with the
 * mod's own CSS and the wallpaper's colors on it. All state lives in FolioMods.sys.mjs. Uses el(), ICONS, prefs from about-folio.js. */
const { FolioMods } = ChromeUtils.importESModule("resource:///modules/FolioMods.sys.mjs");
const MI = {
  star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01Z"/>', left: '<path d="m15 18-6-6 6-6"/>', check: '<path d="M20 6 9 17l-5-5"/>',
  wipe: '<path d="m18 8 4 4-4 4"/><path d="m6 8-4 4 4 4"/>', trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
}; // Lucide, ISC
const mIcon = n => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.innerHTML = MI[n]; return s; };
const mk = (tag, cls, ...kids) => { const n = el(tag, cls); n.append(...kids.filter(k => k !== null && k !== undefined)); if (tag === "button") n.type = "button"; return n; };
const mLabel = (n, t) => { n.setAttribute("aria-label", t); return n; };

// ---- the sample window ----
const SAMPLE = `:host{all:initial;display:block}*{box-sizing:border-box}
.w{width:640px;height:400px;display:flex;overflow:hidden;font:13px system-ui,"Noto Sans",sans-serif;color:var(--mod-text);background:var(--mod-bg);user-select:none}
#folio-sidebar{width:190px;flex:none;padding:12px 8px;display:flex;flex-direction:column;background:color-mix(in srgb,var(--mod-accent) 7%,var(--mod-bg))}
#urlbar{height:32px;margin-bottom:10px;border-radius:10px;padding:0 12px;line-height:32px;background:color-mix(in srgb,var(--mod-text) 10%,transparent);font-size:12px}
.folio-side-tab{display:flex;align-items:center;gap:9px;min-height:34px;padding:0 10px;margin-block:1px}
.folio-side-tab[selected]{box-shadow:inset 3px 0 var(--mod-accent)}.folio-side-tab[selected] .folio-side-tab-title{color:var(--mod-accent);font-weight:600}
.folio-side-tab-icon{width:16px;height:16px;border-radius:4px;flex:none}.folio-side-tab-title{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--mod-text)}
#tabbrowser-tabbox{flex:1;margin:8px 8px 8px 2px;border-radius:10px;overflow:hidden;background:#fff;color:#1d1d22;padding:26px 30px;box-shadow:0 4px 16px rgb(0 0 0/.25)}
h4{margin:0 0 12px;font:600 25px Georgia,"Noto Serif",serif}i{display:block;height:170px;border-radius:8px;margin-bottom:14px;background:linear-gradient(160deg,var(--mod-accent),var(--mod-bg))}p{margin:0;line-height:1.55}`;
const TABS = [["Lake Bohinj", "#5b8fb0"], ["Evening recipes", "#d9774a"], ["Train times", "#4f9d69"], ["Photo album", "#b25f9e"], ["Reading list", "#c9a13b"]];
const sampleSheet = new CSSStyleSheet(); sampleSheet.replaceSync(SAMPLE);
const scenes = new Set(); // WeakRefs of scenes that follow the current wallpaper
// Website mods: the camera's real pictures (tools/shoot.sh) in the 5 swatch palettes; "your colors" = the nearest one.
const SHOTPALS = [{ accent: "#9bcbe0", sidebarBg: "#14202b" }, { accent: "#a99be8", sidebarBg: "#191632" }, { accent: "#ff9a9d", sidebarBg: "#1d1216" }, { accent: "#a2c985", sidebarBg: "#12150d" }, { accent: "#e2b184", sidebarBg: "#211a1a" }];
function picture(cls, id, palette) {
  const host = el("div", "mscene mimg " + cls), img = el("img"); img.alt = ""; img.decoding = "async"; host.append(img);
  const paint = p => {
    const want = cls === "before" ? "before" : "after-" + (p ? SHOTPALS.findIndex(x => x.accent === p.accent) : FolioMods.nearest(SHOTPALS));
    FolioMods.shot(id, want.replace("after--1", "after-0")).then(u => { if (u) img.src = u; }, e => console.warn("Folio Mods picture:", id, e.message));
  };
  paint(palette); host.repaint = paint; if (!palette) scenes.add(new WeakRef(host));
  return host;
}
// The maker's thumbnail as a card cover (class mpv so the "on" state still shows on it).
function cover(tag, m) {
  const b = el(tag, "mpv mcover"), img = el("img"); img.alt = ""; img.decoding = "async"; b.append(img, el("span", "mon", "On"));
  FolioMods.thumb(m.id).then(u => { if (u) img.src = u; }, e => console.warn("Folio Mods thumbnail:", m.id, e.message));
  if (tag === "button") { mLabel(b, "Open " + m.name); b.addEventListener("click", () => ui.open(m.id)); }
  b.dataset.id = m.id; return b;
}
const hasThumb = m => !!FolioMods.catalog?.mods.find(x => x.meta.id === m.id)?.thumb;
function scene(cls, id, palette) {
  const cat = FolioMods.catalog?.mods.find(x => x.meta.id === id);
  if (cat?.shots || (cls === "before" && FolioMods.catalog?.mods.find(x => x.meta.id === preview.cur)?.shots)) return picture(cls, cat ? id : preview.cur, palette);
  const host = el("div", "mscene " + cls), root = host.attachShadow({ mode: "closed" }), colors = new CSSStyleSheet(), mod = new CSSStyleSheet();
  const paint = p => colors.replaceSync(FolioMods.vars(p, ":host")); paint(palette);
  root.adoptedStyleSheets = [sampleSheet, colors, mod];
  const tabs = TABS.map(([t, c], i) => { const ic = el("div", "folio-side-tab-icon"); ic.style.background = c; const r = mk("div", "folio-side-tab", ic, el("div", "folio-side-tab-title", t)); if (!i) r.setAttribute("selected", "true"); return r; });
  const side = mk("div", null, mk("div", null, "wikipedia.org"), ...tabs); side.id = "folio-sidebar"; side.firstChild.id = "urlbar";
  const page = mk("div", null, el("h4", null, "Lake Bohinj"), el("i"), el("p", null, "The largest permanent lake in Slovenia, in the Bohinj Valley of the Julian Alps.")); page.id = "tabbrowser-tabbox";
  root.append(mk("div", "w", side, page));
  if (id) FolioMods.cssOf(id).then(css => mod.replaceSync(css), e => console.warn("Folio Mods preview:", id, e.message));
  host.repaint = paint; if (!palette) scenes.add(new WeakRef(host));
  return host;
}
const mFit = new ResizeObserver(es => { for (const e of es) e.target.style.setProperty("--s", Math.max(e.contentRect.width / 640, e.contentRect.height / 400)); });
function preview(tag, m, { wipe = false, palette } = {}) {
  preview.cur = m.id;
  const p = mk(tag, "mpv", scene("after", m.id, palette), wipe ? scene("before", null, palette) : null, wipe ? el("span", "mline") : null);
  if (tag === "button") { mLabel(p, "Open " + m.name); p.addEventListener("click", () => ui.open(m.id)); }
  mFit.observe(p); return p;
}

const PALETTES = [null, ...SHOTPALS.slice(1)];
const SUBMIT = "https://github.com/folio-browser/mods/issues/new?template=new-mod.yml", GUIDE = "https://github.com/folio-browser/mods#readme";
const mLink = (cls, text, url) => { const b = mk("button", cls, text); b.addEventListener("click", () => browserWin()?.openTrustedLinkIn(url, "tab")); return b; };
const ui = {
  tab: "all", one: null, filter: "All", q: "", hero: 0, error: "", busy: new Set(), root: null, scroll: 0,
  mods() { return FolioMods.catalog?.mods.map(m => ({ ...m.meta, pick: m.pick, builtin: m.builtin })) || []; },
  find(id) { return this.mods().find(m => m.id === id) || FolioMods.list().find(m => m.id === id); },
  has(id) { return FolioMods.list().some(m => m.id === id); },
  isOn(id) { return FolioMods.enabled && this.has(id) && FolioMods.isOn(id); },
  async set(id, on) {
    if (this.busy.has(id)) return; this.busy.add(id);
    try { if (on && !this.has(id)) await FolioMods.get(id); if (on) FolioMods.enabled = true; const off = FolioMods.setOn(id, on); if (off.length) this.toast(off.map(o => this.find(o)?.name || o).join(" and ") + (off.length > 1 ? " were" : " was") + " turned off: " + (this.find(id)?.name || id) + " changes the same part"); } catch (e) { console.warn("Folio Mods:", e.message); }
    this.busy.delete(id); this.sync();
  },
  toast(text) {
    let t = document.querySelector(".mtoast"); if (!t) { t = el("div", "mtoast"); t.setAttribute("role", "status"); document.body.append(t); }
    t.textContent = text; t.classList.add("show"); clearTimeout(t.timer); t.timer = setTimeout(() => t.classList.remove("show"), 4200);
  },
  go(fn) { document.startViewTransition ? document.startViewTransition(fn) : fn(); },
  open(id) { this.scroll = document.querySelector(".content").scrollTop; this.go(() => { this.one = id; this.draw(); document.querySelector(".content").scrollTop = 0; }); },
  back() { this.go(() => { this.one = null; this.draw(); document.querySelector(".content").scrollTop = this.scroll; }); },
  toggle(id, name) { const b = mLabel(mk("button", "mtog", el("span", "msw")), name); b.setAttribute("role", "switch"); b.dataset.on = id; b.addEventListener("click", () => this.set(id, !this.isOn(id))); return b; },
  seg(items, cur, pick) { const s = el("div", "mseg"); for (const [v, t, n] of items) { const b = mk("button", null, t, n ? el("span", "mnum", String(n)) : null); b.setAttribute("aria-pressed", v === cur); b.addEventListener("click", () => this.go(() => { pick(v); this.draw(); })); s.append(b); } return s; },

  // Switches and buttons follow the state without rebuilding the page.
  sync() {
    const r = this.root; if (!r?.isConnected) return;
    r.style.setProperty("--mink", FolioMods.colors()["on-accent"]);
    for (const b of r.querySelectorAll("[data-on]")) b.setAttribute("aria-checked", this.isOn(b.dataset.on));
    for (const c of r.querySelectorAll("[data-card]")) c.querySelector(".mpv").classList.toggle("on", this.isOn(c.dataset.card));
    for (const b of r.querySelectorAll("[data-turn]")) { const on = this.isOn(b.dataset.turn); b.textContent = on ? "On" : "Turn on"; b.classList.toggle("done", on); }
    for (const b of r.querySelectorAll("[data-pack]")) { const ids = b.dataset.pack.split(" "), all = ids.every(i => this.isOn(i)); b.textContent = all ? "Added" : "Add all " + ids.length; b.classList.toggle("done", all); }
  },
  draw() {
    const r = this.root; r.replaceChildren();
    if (this.one && this.find(this.one)) r.append(...this.drawOne(this.find(this.one)));
    else {
      const ups = FolioMods.updates().length;
      r.append(mk("div", "mods-head", el("h1", null, "Mods"), mk("div", "macts", this.tab === "all" && this.mods().length ? mLink("mghost", "Submit a mod", SUBMIT) : null, this.seg([["all", "Discover"], ["mine", "Installed", ups]], this.tab, v => { this.tab = v; }))), ...(this.tab === "all" ? this.drawAll() : this.drawMine()));
    }
    this.sync();
  },
  drawAll() {
    const mods = this.mods();
    if (!mods.length && FolioMods.catalog) return [this.invite()];
    if (!mods.length) {
      const n = mk("div", "mnone", this.error || "Getting the mods…");
      if (this.error) { const b = mk("button", "mcta", "Try again"); b.addEventListener("click", () => this.load()); n.append(b); }
      return [n];
    }
    const out = [], picks = mods.filter(m => m.pick);
    if (picks.length) { const h = el("div", "mhero"); this.heroInto(h, picks); out.push(h); }
    const packs = (FolioMods.catalog.packs || []).filter(p => p.mods.every(i => mods.some(m => m.id === i)));
    if (packs.length) out.push(el("h2", "mh", "Starter packs"), mk("div", "mpacks", ...packs.map(p => {
      const b = mk("button", "mcta"); b.dataset.pack = p.mods.join(" ");
      b.addEventListener("click", async () => { const all = p.mods.every(i => this.isOn(i)); for (const i of p.mods) await this.set(i, !all); });
      return mk("div", "mpack", mk("div", "mfan", ...p.mods.slice(0, 3).reverse().map(i => preview("div", this.find(i)))), el("strong", null, p.name), el("p", null, p.desc), b);
    })));
    const grid = el("div", "mgrid"), none = el("p", "mnone", "No mods match your search."), find = mLabel(el("input", "mfind"), "Search mods");
    find.type = "search"; find.placeholder = "Search mods"; find.value = this.q;
    const cards = mods.map(m => {
      const p = hasThumb(m) ? cover("button", m) : preview("button", m, { wipe: true });
      if (!hasThumb(m)) p.addEventListener("pointermove", e => { const b = p.getBoundingClientRect(); p.classList.add("wipe"); p.style.setProperty("--x", (e.clientX - b.left) / b.width * 100 + "%"); });
      if (!hasThumb(m)) p.addEventListener("pointerleave", () => { p.classList.remove("wipe"); p.style.setProperty("--x", "0%"); });
      const c = mk("article", null, p, mk("div", "mmeta", mk("div", null, el("strong", null, m.name), el("p", null, m.desc)), this.toggle(m.id, m.name))); c.dataset.card = m.id; c.mod = m; return c;
    });
    const sift = () => { const q = this.q.trim().toLowerCase(); let n = 0; for (const c of cards) { const m = c.mod; c.hidden = !((this.filter === "All" || (this.filter === "Folio") === (m.target === "folio")) && [m.name, m.desc, m.author, ...m.sites].join(" ").toLowerCase().includes(q)); if (!c.hidden) n++; } none.hidden = n > 0; };
    find.addEventListener("input", () => { this.q = find.value; sift(); }); grid.append(...cards); sift();
    out.push(el("h2", "mh", "All mods"), mk("div", "mbar", find, this.seg(["All", "Websites", "Folio"].map(f => [f, f]), this.filter, v => { this.filter = v; })), grid, none);
    return out;
  },
  // No mods yet: the same stage as the banner, with Folio's own window going through other wallpapers' colors.
  invite() {
    clearTimeout(this.timer);
    const h = el("div", "mhero minvite"), s = scene("after", null), win = mk("div", "mpv", s); mFit.observe(win);
    h.append(mk("div", "msay", el("strong", null, "Be the first to make a mod"), el("p", null, "Restyle a website, or Folio itself. When it's approved, everyone finds it here, with your name on it."),
      mk("div", "mbtns", mLink("mcta", "Submit a mod", SUBMIT), mLink("mghost", "How to make one", GUIDE))), win);
    let i = 0; const next = () => { if (!h.isConnected) return; if (!document.hidden) { win.animate([{ opacity: 1 }, { opacity: .35 }, { opacity: 1 }], { duration: 700, easing: "ease-in-out" }); setTimeout(() => s.repaint(PALETTES[++i % PALETTES.length] || undefined), 350); } this.timer = setTimeout(next, 5000); };
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) this.timer = setTimeout(next, 5000);
    return h;
  },
  heroInto(h, picks) {
    clearTimeout(this.timer); this.hero %= picks.length;
    const m = picks[this.hero], pal = PALETTES[this.hero % PALETTES.length] || undefined;
    const b = mk("button", "mcta"); b.dataset.turn = m.id; b.addEventListener("click", () => this.set(m.id, !this.isOn(m.id)));
    const dots = mk("div", "mdots", ...picks.map((p, i) => { const d = mLabel(mk("button"), p.name); d.setAttribute("aria-pressed", i === this.hero); d.addEventListener("click", () => { this.hero = i; this.heroInto(h, picks); this.sync(); }); return d; }));
    h.replaceChildren(mk("div", "msay", mk("span", "mpick", mIcon("star"), "Sammy's pick"), el("strong", null, m.name), el("p", null, m.desc), b), preview("button", m, { wipe: true, palette: pal }), picks.length > 1 ? dots : "");
    const next = () => { if (!h.isConnected) return; if (document.hidden || h.matches(":hover, :focus-within")) { this.timer = setTimeout(next, 2000); return; } this.hero++; this.heroInto(h, picks); this.sync(); };
    if (picks.length > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) this.timer = setTimeout(next, 9000);
  },
  drawMine() {
    const list = FolioMods.list(), ups = FolioMods.updates(), sw = (t, get, set) => { const b = mk("button", "mtog", t, el("span", "msw")); b.setAttribute("role", "switch"); b.setAttribute("aria-checked", get()); b.addEventListener("click", () => { set(!get()); this.draw(); }); return b; };
    if (!list.length) return [el("p", "mnone", "No mods installed yet.")];
    const update = async ids => { for (const i of ids) { try { await FolioMods.get(i); } catch (e) { console.warn("Folio Mods:", e.message); } } this.draw(); };
    const all = mk("button", "mcta", "Update all"); all.hidden = !ups.length; all.addEventListener("click", () => update(ups));
    return [mk("div", "mtop", el("b", null, ups.length ? ups.length + (ups.length > 1 ? " updates ready" : " update ready") : "Everything is up to date"), all,
      sw("Auto-update", () => FolioMods.autoUpdate, v => { FolioMods.autoUpdate = v; if (v) update(FolioMods.updates()); }), sw("Mods", () => FolioMods.enabled, v => { FolioMods.enabled = v; })),
    ...list.map(m => {
      const up = ups.includes(m.id), x = mLabel(mk("button", "mx", mIcon("trash")), "Remove " + m.name), b = mk("button", "mcta", "Update"), row = mk("div", "mrow", preview("button", m), mk("div", null, el("strong", null, m.name), el("small", null, up ? m.version + " → " + this.find(m.id).version : m.version), el("p", null, m.desc)), up ? b : null, this.toggle(m.id, m.name), x);
      b.addEventListener("click", () => update([m.id])); x.addEventListener("click", () => { row.classList.add("gone"); setTimeout(() => FolioMods.remove(m.id).then(() => this.draw()), 220); }); return row;
    })];
  },
  drawOne(m) {
    const back = mk("button", "mback", mIcon("left"), "Mods"); back.addEventListener("click", () => this.back());
    const st = preview("div", m, { wipe: true, palette: undefined }), line = st.querySelector(".mline"), range = mLabel(el("input"), "Before and after"); st.classList.add("mstage"); st.style.setProperty("--x", "50%"); line.append(mIcon("wipe"));
    Object.assign(range, { type: "range", min: 0, max: 100, step: 0.5, value: 50 }); range.addEventListener("input", () => st.style.setProperty("--x", range.value + "%")); st.append(range);
    const walls = mk("div", "mwalls", ...PALETTES.map((p, i) => { const c = FolioMods.colors(p || undefined), b = mLabel(mk("button"), i ? "Colors " + i : "Your colors"); b.style.background = `linear-gradient(135deg, ${c.accent} 50%, ${c.bg} 50%)`; b.setAttribute("aria-pressed", !i); b.addEventListener("click", () => { for (const s of st.querySelectorAll(".mscene")) s.repaint(p || undefined); for (const o of walls.children) o.setAttribute("aria-pressed", o === b); }); return b; }));
    return [back, hasThumb(m) ? cover("div", m) : "", hasThumb(m) ? el("h2", "mh mtry", "Try it in your colors") : "", st, mk("div", "munder", mk("div", null, el("h1", null, m.name), el("p", null, m.desc)), this.toggle(m.id, m.name)),
      mk("div", "mlow", mk("div", null, mk("ul", null, ...m.does.map(d => mk("li", null, mIcon("check"), d))), mk("div", "mfacts", m.author ? el("span", null, "By " + m.author) : null, el("span", null, "Works on " + (m.target === "folio" ? "Folio" : m.sites.join(", "))), el("span", null, "Version " + m.version))), walls)];
  },
  async load() { this.error = ""; if (!this.mods().length && this.root) this.draw(); try { await FolioMods.start(); await FolioMods.refresh(); } catch (e) { console.warn("Folio Mods:", e.message); this.error = "Couldn't get the mods. Check your connection."; } if (this.root?.isConnected) this.draw(); },
};
function modsCard() { ui.root = el("div", "mods"); ui.one = null; ui.draw(); ui.load(); return ui.root; }
window.addEventListener("keydown", e => { if (e.key === "Escape" && ui.one && ui.root?.isConnected) ui.back(); });
const mOff = FolioMods.onChange(() => { ui.sync(); for (const w of scenes) { const s = w.deref(); if (s?.isConnected) s.repaint(); else if (!s) scenes.delete(w); } });
window.addEventListener("unload", mOff, { once: true });
