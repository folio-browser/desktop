/* Folio background music + the sidebar's sound button (2026-11-27, Sammy: "calm background music, all ten
   tracks, my own tracks with an editor, volumes for everything, a quick on/off button like the settings button").
   Off by default. Prefs:
     folio.music.enabled / folio.music.volume (0-100) / folio.music.track (track id, or "shuffle")
     folio.music.user  = [{ id, name, file }]            your own tracks (files copied into <profile>/folio-music/)
     folio.music.edits = { id: { start, end, fadeIn, fadeOut, loop } }   trims / fades / loop, for any track (seconds)
     folio.sounds.master (0-100)                         scales typing sounds and music together
   Playback streams the file (an <audio> element through a gain node, not a decoded buffer: a 4-minute track decoded is
   ~90 MB). Two players take turns, so the end of a track (or a loop) crossfades into the next with no gap.
   Only one window plays (the oldest open one); the music fades out while any tab plays sound or no Folio window is
   focused, and fades back in after. Built-in tracks: CC0, from OpenGameArt (music/SOURCES in the repo). */
"use strict";

var FolioMusic = {
  BASE: "chrome://browser/content/folio-settings/music/",
  XFADE: 2.5,          // seconds a track crossfades into the next
  DUCK_FADE: 1.2,      // seconds to fade away / back
  _ctx: null, _out: null, _players: [], _cur: 0, _track: null, _timer: 0, _ducked: false, _born: Date.now(),
  _catalog: null, _previewing: false,

  P: Services.prefs,
  get enabled() { return this.P.getBoolPref("folio.music.enabled", false); },
  get volume() { return this.clamp(this.P.getIntPref("folio.music.volume", 35)) / 100 * this.master; },
  get master() { return this.clamp(this.P.getIntPref("folio.sounds.master", 100)) / 100; },
  clamp(v) { return Math.max(0, Math.min(100, v)); },
  json(pref, dflt) { try { return JSON.parse(this.P.getStringPref(pref, "")) ?? dflt; } catch (e) { return dflt; } },

  // ---- the track list: the built-in ten, then yours ----
  async builtins() {
    if (!this._catalog) this._catalog = fetch(this.BASE + "music.json").then(r => r.json()).then(j => j.tracks).catch(() => []);
    return this._catalog;
  },
  userDir() { return PathUtils.join(PathUtils.profileDir, "folio-music"); },
  async tracks() {
    const edits = this.json("folio.music.edits", {});
    const mine = this.json("folio.music.user", []).map(t => ({ ...t, user: true, url: PathUtils.toFileURI(PathUtils.join(this.userDir(), t.file)) }));
    const all = [...(await this.builtins()).map(t => ({ ...t, url: this.BASE + t.id + ".ogg" })), ...mine];
    return all.map(t => ({ ...t, edit: { start: 0, end: 0, fadeIn: 2, fadeOut: 3, loop: !!t.loop, ...(edits[t.id] || {}) } }));
  },
  async pick(exceptId) {
    const list = await this.tracks();
    if (!list.length) return null;
    const want = this.P.getStringPref("folio.music.track", "shuffle");
    if (want !== "shuffle") return list.find(t => t.id === want) || list[0];
    const pool = list.length > 1 ? list.filter(t => t.id !== exceptId) : list;
    return pool[Math.floor(Math.random() * pool.length)];
  },

  // ---- audio graph ----
  context() {
    if (!this._ctx) {
      this._ctx = new AudioContext();
      this._out = this._ctx.createGain();
      this._out.gain.value = 0;
      this._out.connect(this._ctx.destination);
      // what the orb in Settings > Sounds reads (frequency levels of what you hear)
      this._an = this._ctx.createAnalyser(); this._an.fftSize = 256; this._an.smoothingTimeConstant = 0.82;
      this._out.connect(this._an);
      for (let i = 0; i < 2; i++) {
        const el = new Audio(); el.preload = "auto"; el.crossOrigin = "anonymous";
        const src = this._ctx.createMediaElementSource(el);
        const g = this._ctx.createGain(); g.gain.value = 0;
        src.connect(g); g.connect(this._out);
        this._players.push({ el, g });
      }
    }
    return this._ctx;
  },
  ramp(param, to, secs) {
    const t = this._ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.linearRampToValueAtTime(to, t + Math.max(0.01, secs));
  },
  level() { return this._ducked ? 0 : this.volume; },

  // Start `track` on the idle player, fading it in while the other one fades out.
  async startTrack(track, fadeIn) {
    if (!track) return;
    const ctx = this.context();
    if (ctx.state === "suspended") await ctx.resume().catch(() => {});
    const next = this._players[1 - this._cur], prev = this._players[this._cur];
    const e = track.edit;
    next.el.src = track.url;
    try {
      await new Promise((res, rej) => { next.el.onloadedmetadata = res; next.el.onerror = () => rej(new Error("cannot play " + track.name)); });
    } catch (err) { console.warn("Folio music:", err); return; }
    const end = e.end > 0 ? Math.min(e.end, next.el.duration) : next.el.duration;
    next.el.currentTime = Math.min(e.start || 0, Math.max(0, end - 1));
    next.g.gain.value = 0;
    await next.el.play().catch((err) => console.warn("Folio music:", err));
    this.ramp(next.g.gain, 1, Math.max(fadeIn ?? e.fadeIn, 0.05));
    this.ramp(prev.g.gain, 0, this.XFADE);
    setTimeout(() => { if (prev !== this._players[this._cur]) prev.el.pause(); }, this.XFADE * 1000 + 100);
    this._cur = 1 - this._cur;
    if (this._track && this._track.id !== track.id && !this._goingBack) { (this._history ??= []).push(this._track.id); if (this._history.length > 30) this._history.shift(); }
    this._goingBack = false;
    this._track = { ...track, end };
    this.ramp(this._out.gain, this.level(), 0.6);
    this.watchEnd();
    this.updatePanel();
  },
  // Near the end: fade this track out (its fade-out) and the next (or the same, looping) in.
  watchEnd() {
    clearInterval(this._timer);
    this._timer = setInterval(async () => {
      const p = this._players[this._cur], t = this._track;
      if (!t || p.el.paused) return;
      const e = t.edit, left = t.end - p.el.currentTime;
      const lead = e.loop ? this.XFADE : Math.max(e.fadeOut || 0, 0.2);
      if (left <= lead) {
        clearInterval(this._timer);
        if (!e.loop) this.ramp(p.g.gain, 0, Math.max(left, 0.05));
        const nextTrack = e.loop ? t : await this.pick(t.id);
        this.startTrack(nextTrack, e.loop ? this.XFADE : undefined);
      }
    }, 200);
  },
  // Fade out and pause, keeping the track and the place: turning music back on resumes where it was.
  stop(fade = 1) {
    clearInterval(this._timer);
    if (!this._ctx) return;
    this.ramp(this._out.gain, 0, fade);
    setTimeout(() => { if (!this.enabled || !this.isLeader() || this._ducked) for (const p of this._players) p.el.pause(); }, fade * 1000 + 100);
    this.updatePanel();
  },

  // ---- one window plays: the oldest open browser window ----
  isLeader() {
    let oldest = null;
    for (const w of Services.wm.getEnumerator("navigator:browser")) {
      if (w.closed || !w.FolioMusic) continue;
      if (!oldest || w.FolioMusic._born < oldest.FolioMusic._born) oldest = w;
    }
    return oldest === window;
  },
  // Quiet while a tab plays sound (any window), or while no Folio window is focused.
  shouldDuck() {
    if (this._previewing) return false;
    let focused = false;
    for (const w of Services.wm.getEnumerator("navigator:browser")) {
      if (w.closed) continue;
      if (Services.focus.activeWindow === w) focused = true;
      for (const tab of w.gBrowser?.tabs || []) if (tab.hasAttribute("soundplaying") && !tab.hasAttribute("muted")) return true;
    }
    return !focused;
  },
  async sync() {
    if (!this.isLeader()) { if (this._track) this.stop(0.3); return; }
    if (!this.enabled) { this.stop(); return; }
    const duck = this.shouldDuck();
    if (!this._track) { this._ducked = duck; await this.startTrack(await this.pick()); return; }
    this._ducked = duck;
    const p = this._players[this._cur];
    if (!duck && p.el.paused) { await p.el.play().catch(() => {}); this.watchEnd(); }
    this.ramp(this._out.gain, this.level(), this.DUCK_FADE);
    if (duck) setTimeout(() => { if (this._ducked || !this.enabled) p.el.pause(); }, this.DUCK_FADE * 1000 + 100);
  },
  // Every window asks the leader to look again when something that matters changes.
  poke() { Services.obs.notifyObservers(null, "folio-music-sync"); },
  // ---- the player in Settings > Sounds (it talks to whichever window is playing: FolioMusic.leader()) ----
  leader() {
    for (const w of Services.wm.getEnumerator("navigator:browser")) if (!w.closed && w.FolioMusic?.isLeader()) return w.FolioMusic;
    return this;
  },
  state() {
    const t = this._track, p = this._players[this._cur];
    if (!t || !p) return { id: null, playing: false };
    const start = t.edit?.start || 0;
    return { id: t.id, name: t.name, user: !!t.user, t: Math.max(0, p.el.currentTime - start), len: Math.max(0.1, t.end - start),
      playing: this.enabled && !this._ducked && !p.el.paused, ducked: this._ducked && this.enabled };
  },
  levels(into) { if (this._an && into) this._an.getByteFrequencyData(into); return into; },
  seek(frac) {
    const t = this._track, p = this._players[this._cur];
    if (!t || !p) return;
    const start = t.edit?.start || 0;
    p.el.currentTime = start + Math.max(0, Math.min(0.999, frac)) * (t.end - start);
    this.watchEnd();
  },
  // Next / previous: in Shuffle a random other track; with one track chosen, the next one in the list becomes the choice.
  async step(dir) {
    const list = await this.tracks();
    if (!list.length) return;
    if (dir < 0) {
      const p = this._players[this._cur];
      if (this._track && p && p.el.currentTime - (this._track.edit?.start || 0) > 5) { this.seek(0); return; }
      const back = this._history?.pop();
      const tr = list.find(x => x.id === back);
      if (tr) { this._goingBack = true; return this.playTrack(tr.id, true); }
    }
    if (this.P.getStringPref("folio.music.track", "shuffle") === "shuffle") return this.startTrack(await this.pick(this._track?.id));
    const i = Math.max(0, list.findIndex(x => x.id === this._track?.id));
    return this.playTrack(list[(i + dir + list.length) % list.length].id);
  },
  // Play this track now (and keep it as the choice, unless Shuffle is on and `keepShuffle`).
  async playTrack(id, keepShuffle = false) {
    if (!(keepShuffle && this.P.getStringPref("folio.music.track", "shuffle") === "shuffle")) this.P.setStringPref("folio.music.track", id);
    if (!this.enabled) this.P.setBoolPref("folio.music.enabled", true);
    const tr = (await this.tracks()).find(x => x.id === id);
    if (tr && this.isLeader()) { this._ducked = false; await this.startTrack(tr); }
  },
  async skip() { if (this.enabled && this.isLeader()) await this.startTrack(await this.pick(this._track?.id)); else this.poke(); },

  // Settings' preview: plays a track's first seconds (or its loop seam) right away, even while music is off.
  async preview(id, { seam = false, secs = 8 } = {}) {
    const t = (await this.tracks()).find(x => x.id === id);
    if (!t) return;
    this._previewing = true; this._ducked = false;
    const e = t.edit;
    const edited = { ...t, edit: { ...e, loop: false, fadeIn: 0.3 } };
    await this.startTrack(edited, 0.3);
    const p = this._players[this._cur];
    if (seam && this._track) p.el.currentTime = Math.max(e.start || 0, this._track.end - 4);
    clearTimeout(this._previewT);
    this._previewT = setTimeout(() => { this._previewing = false; if (this.enabled) { this._track = null; this.sync(); } else this.stop(0.6); }, secs * 1000);
  },
  stopPreview() { clearTimeout(this._previewT); this._previewing = false; if (this.enabled) this.sync(); else this.stop(0.4); },

  // ---- the sidebar's sound button: a small panel with the two switches and the volume ----
  panel: null,
  // An animated Pulsoicon for a panel row (plays when the row is hovered), or the static mask when the module isn't there.
  icon(kind, trigger) {
    const name = { keys: "keyboard", music: "list-music", volume: "volume-2" }[kind];
    const svg = typeof FolioSidebar != "undefined" && FolioSidebar._makeIcon?.(name, { size: 16, trigger });
    if (svg) { svg.classList.add("folio-sound-svg"); return svg; }
    const s = document.createElementNS("http://www.w3.org/1999/xhtml", "span"); s.className = "folio-sound-ic folio-sound-ic-" + kind; return s;
  },
  togglePanel(anchor) {
    if (this.panel?.isConnected) { this.closePanel(); return; }
    const NS = "http://www.w3.org/1999/xhtml";
    const h = (tag, cls, text) => { const e = document.createElementNS(NS, tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const panel = h("div", "folio-sound-panel");
    panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Sounds");
    const row = (icon, label, pref, sub) => {
      const b = h("button", "folio-sound-row");
      b.setAttribute("role", "switch");
      const set = () => b.setAttribute("aria-checked", String(this.P.getBoolPref(pref, false)));
      b.append(this.icon(icon, b), h("span", "folio-sound-label", label), h("span", "folio-sound-switch"));
      if (sub) { const s = h("span", "folio-sound-sub"); s.dataset.sub = sub; b.querySelector(".folio-sound-label").append(s); }
      b.addEventListener("click", () => { this.P.setBoolPref(pref, !this.P.getBoolPref(pref, false)); set(); });
      set();
      return b;
    };
    const vol = h("div", "folio-sound-vol");
    const range = h("input"); range.type = "range"; range.min = 0; range.max = 100; range.value = this.P.getIntPref("folio.sounds.master", 100);
    range.setAttribute("aria-label", "Volume");
    range.addEventListener("input", () => this.P.setIntPref("folio.sounds.master", +range.value));
    vol.append(this.icon("volume", vol), range);
    const now = h("div", "folio-sound-now");
    const skip = h("button", "folio-sound-skip"); skip.setAttribute("aria-label", "Next track"); skip.title = "Next track";
    { const s = FolioSidebar?._makeIcon?.("skip-forward", { size: 13, trigger: skip }); if (s) { skip.classList.add("pulso"); skip.append(s); } }
    skip.addEventListener("click", () => this.skip());
    now.append(h("span", "folio-sound-title"), skip);
    const more = h("button", "folio-sound-more", "Sound settings");
    more.addEventListener("click", () => { this.closePanel(); openTrustedLinkIn("about:folio#sounds", "tab"); });
    panel.append(row("keys", "Typing sounds", "folio.typing.enabled"), row("music", "Background music", "folio.music.enabled", "music"), now, vol, more);
    document.documentElement.append(panel);
    const r = anchor.getBoundingClientRect();
    panel.style.left = Math.max(8, Math.min(window.innerWidth - 268, r.left)) + "px";
    if (r.top < window.innerHeight / 2) panel.style.top = (r.bottom + 8) + "px";   // the button is up top: open below it
    else panel.style.bottom = (window.innerHeight - r.top + 8) + "px";
    this.panel = panel;
    this.updatePanel();
    panel.animate([{ opacity: 0, transform: "translateY(6px) scale(.98)" }, { opacity: 1, transform: "none" }], { duration: 160, easing: "cubic-bezier(.2,0,0,1)" });
    this._outside = (e) => { if (!panel.contains(e.target) && !anchor.contains(e.target)) this.closePanel(); };
    this._esc = (e) => { if (e.key === "Escape") this.closePanel(); };
    setTimeout(() => { window.addEventListener("mousedown", this._outside, true); window.addEventListener("keydown", this._esc, true); });
    panel.querySelector("button")?.focus();
  },
  closePanel() {
    window.removeEventListener("mousedown", this._outside, true);
    window.removeEventListener("keydown", this._esc, true);
    const p = this.panel; this.panel = null;
    if (!p?.isConnected) return;
    p.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(4px)" }], { duration: 110 }).finished.then(() => p.remove(), () => p.remove());
  },
  async updatePanel() {
    if (!this.panel?.isConnected) return;
    // the title of what is playing, from the leader window (this one or another)
    let playing = null;
    for (const w of Services.wm.getEnumerator("navigator:browser")) if (w.FolioMusic?._track && !w.FolioMusic._previewing) playing = w.FolioMusic._track.name;
    const on = this.enabled;
    this.panel.querySelector(".folio-sound-now").hidden = !on;
    this.panel.querySelector(".folio-sound-title").textContent = playing ? "♪ " + playing : "Starting…";
  },

  // ---- floating notes at the bottom of the sidebar while music plays (2026-11-27) ----
  // In the playing track's own colour (the orb's), so the notes, the orb and the track card belong together. One note every
  // 1.5-2.5 s rises just above the bottom icons, sways and fades. Never while paused or quietened; none with reduced motion.
  NOTES: [
    "M9 18V5l11-2v13",                     // two beamed notes (stems + beam)
    "M12 18V4l6 2",                        // one note with a flag
  ],
  _notesTimer: 0,
  notesTick() {
    clearTimeout(this._notesTimer);
    // Music off: no timer at all (was a wake-up every 1.5-2.5 s in every window, found 2026-12-04). Turning music on restarts it.
    if (!this.enabled) { this._notesTimer = 0; return; }
    this._notesTimer = setTimeout(() => this.notesTick(), 1500 + Math.random() * 1000);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) return;
    const L = this.leader?.() || this, st = L.state?.();
    if (!st?.playing) return;
    const side = document.getElementById("folio-sidebar");
    if (!side || !side.getClientRects().length) return;
    let layer = document.getElementById("folio-notes");
    if (!layer) {
      layer = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
      layer.id = "folio-notes";
      side.append(layer);
    }
    // The notes follow the CURRENT SPACE: the accent the sidebar itself shows (Sammy, 2026-11-28: they used the track's
    // own colors / the see-through palette instead). A lighter shade of it for variety.
    const acc = getComputedStyle(side).getPropertyValue("--folio-accent").trim() || "#9d8cff";
    const colors = [acc, acc, `color-mix(in srgb, ${acc} 65%, white)`];
    const c = colors[Math.floor(Math.random() * colors.length)];
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("class", "folio-note");
    const two = Math.random() < 0.45, size = 12 + Math.random() * 7;
    const path = document.createElementNS(NS, "path"); path.setAttribute("d", this.NOTES[two ? 0 : 1]);
    svg.append(path);
    const heads = two ? [[6, 18], [17, 16]] : [[9, 18]];
    for (const [cx, cy] of heads) { const h = document.createElementNS(NS, "circle"); h.setAttribute("cx", cx); h.setAttribute("cy", cy); h.setAttribute("r", 3); svg.append(h); }
    svg.style.cssText = `width:${size}px;height:${size}px;left:${12 + Math.random() * Math.max(10, side.clientWidth - 40)}px;color:${c}`;
    layer.append(svg);
    const sway = (Math.random() - 0.5) * 30, rise = 46 + Math.random() * 30, turn = (Math.random() - 0.5) * 30;
    svg.animate([
      { transform: "translate(0,0) rotate(0deg) scale(.7)", opacity: 0 },
      { transform: `translate(${sway * 0.4}px,-${rise * 0.3}px) rotate(${turn * 0.4}deg) scale(1)`, opacity: 0.85, offset: 0.25 },
      { transform: `translate(${sway}px,-${rise}px) rotate(${turn}deg) scale(.9)`, opacity: 0 },
    ], { duration: 3200 + Math.random() * 1200, easing: "cubic-bezier(.3,.6,.4,1)" }).finished.then(() => svg.remove(), () => svg.remove());
  },

  init() {
    const obs = { observe: () => { this.sync(); this.updatePanel(); } };
    Services.obs.addObserver(obs, "folio-music-sync");
    const prefs = ["folio.music.enabled", "folio.music.volume", "folio.music.track", "folio.sounds.master", "folio.music.edits", "folio.music.user"];
    const onPref = (s, t, name) => {
      if (name === "folio.music.edits") { if (this.enabled && this.isLeader() && this._track) this.tracks().then(l => { const tr = l.find(x => x.id === this._track?.id); if (tr) this.startTrack(tr); }); }
      else if (name === "folio.music.track") { /* playTrack() starts it; Shuffle just changes what comes next */ }
      else this.poke();
      if (name === "folio.music.enabled" && this.enabled && !this._notesTimer) this.notesTick();
      this.updatePanel();
    };
    for (const p of prefs) this.P.addObserver(p, onPref);
    const poke = () => this.poke();
    window.addEventListener("activate", poke); window.addEventListener("deactivate", () => setTimeout(poke, 150));
    window.addEventListener("TabAttrModified", (e) => { if (e.detail?.changed?.includes("soundplaying")) poke(); });
    window.addEventListener("load", () => setTimeout(() => this.notesTick(), 2000), { once: true });
    window.addEventListener("load", () => {
      setTimeout(poke, 1500);
    }, { once: true });
    window.addEventListener("unload", () => {
      Services.obs.removeObserver(obs, "folio-music-sync");
      for (const p of prefs) this.P.removeObserver(p, onPref);
      clearInterval(this._timer); clearTimeout(this._notesTimer);
      for (const p of this._players) p.el.pause();
      this._ctx?.close();
      this._track = null; this._born = Infinity;
      setTimeout(() => Services.obs.notifyObservers(null, "folio-music-sync"), 0); // another window takes over
    }, { once: true });
  },
};
FolioMusic.init();
