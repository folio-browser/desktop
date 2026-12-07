/* Folio typing sounds (2026-11-27, Sammy: a switch, a volume, different typing sounds). Off by default.
   Settings > Look and Feel > Typing sounds: folio.typing.enabled, folio.typing.volume (0-100), folio.typing.pack.
   Web pages: the FolioTyping window actor (resource:///modules/FolioTypingChild.sys.mjs) reports only the KIND of key
   (letter, space, enter, back; down or up), never the key, and stays silent in password fields. Folio's own fields
   (address bar, find bar, sidebar) are heard here directly. Sounds: six real recorded keyboards from Mechvibes (MIT,
   see sounds/LICENSE-mechvibes.txt and about:license), cut to the keys used (sounds/<pack>.ogg + sounds.json). */
"use strict";

var FolioTyping = {
  BASE: "chrome://browser/content/folio-settings/sounds/",
  _ctx: null, _gain: null, _buffers: new Map(), _index: null, _loading: null, _last: 0,

  get enabled() { return Services.prefs.getBoolPref("folio.typing.enabled", false); },
  get packId() { return Services.prefs.getStringPref("folio.typing.pack", "oreo"); },
  get volume() { const c = (v) => Math.max(0, Math.min(100, v)) / 100; return c(Services.prefs.getIntPref("folio.typing.volume", 40)) * c(Services.prefs.getIntPref("folio.sounds.master", 100)); },

  async index() {
    if (!this._index) this._index = fetch(this.BASE + "sounds.json").then(r => r.json()).then(j => j.packs);
    return this._index;
  },
  context() {
    if (!this._ctx) {
      this._ctx = new AudioContext({ latencyHint: "interactive" });
      this._gain = this._ctx.createGain();
      this._gain.connect(this._ctx.destination);
    }
    this._gain.gain.value = this.volume;
    return this._ctx;
  },
  async buffer(id) {
    if (this._buffers.has(id)) return this._buffers.get(id);
    const p = (async () => {
      const bytes = await (await fetch(this.BASE + id + ".ogg")).arrayBuffer();
      return this.context().decodeAudioData(bytes);
    })();
    this._buffers.set(id, p);
    return p;
  },

  // One keystroke: a random recording of that kind of key, a hair of pitch and level variation, like a real keyboard.
  async play(kind, up = false, packId = this.packId, force = false) {
    if (!force && !this.enabled) return;
    const packs = await this.index();
    const pack = packs.find(p => p.id === packId) || packs[0];
    const list = kind === "key" ? pack.map.key : [pack.map[kind] || pack.map.key[0]];
    const pair = list[Math.floor(Math.random() * list.length)];
    const [start, dur] = pair[up ? 1 : 0] || pair[0];
    const ctx = this.context();
    if (ctx.state === "suspended") ctx.resume();
    const buf = await this.buffer(pack.id);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.97 + Math.random() * 0.06;
    const g = ctx.createGain();
    g.gain.value = (up ? 0.55 : 1) * (0.85 + Math.random() * 0.15);
    src.connect(g); g.connect(this._gain);
    src.start(0, start, dur);
  },

  // Settings' preview: a few keys of a pack, at the chosen volume, even while the switch is off.
  async preview(packId) {
    const seq = ["key", "key", "key", "space", "key", "key", "back", "key", "enter"];
    let t = 0;
    for (const k of seq) {
      setTimeout(() => { this.play(k, false, packId, true); setTimeout(() => this.play(k, true, packId, true), 70); }, t);
      t += k === "space" ? 190 : 130;
    }
  },

  // Folio's own text fields (address bar, find bar, sidebar inputs). Keys aimed at a web page arrive at its <browser>
  // element here; those are left to the page actor, which knows whether the page field is a password.
  onKey(e) {
    if (!FolioTyping.enabled || e.repeat || e.ctrlKey || e.metaKey) return;
    const t = e.composedTarget || e.target;
    if (!t || t.localName === "browser" || t.closest?.("browser")) return;
    const field = t.localName === "textarea" || (t.localName === "input" && !["password", "checkbox", "radio", "range", "button"].includes((t.type || "text").toLowerCase()));
    if (!field) return;
    const kind = e.key === "Backspace" || e.key === "Delete" ? "back" : e.key === "Enter" ? "enter" : e.key === " " ? "space" : e.key.length === 1 ? "key" : null;
    if (kind) FolioTyping.play(kind, e.type === "keyup");
  },

  init() {
    try {
      ChromeUtils.registerWindowActor("FolioTyping", {
        parent: { esModuleURI: "resource:///modules/FolioTypingParent.sys.mjs" },
        child: { esModuleURI: "resource:///modules/FolioTypingChild.sys.mjs",
          events: { keydown: { capture: true, mozSystemGroup: true }, keyup: { capture: true, mozSystemGroup: true } } },
        allFrames: true,
        matches: ["http://*/*", "https://*/*", "file:///*"],
        // Runs in ordinary website processes. Safe: the browser side accepts only { kind: key|space|enter|back, up }.
        safeForUntrustedWebProcess: true,
      });
    } catch (e) { /* another window registered it already */ }
    window.addEventListener("keydown", this.onKey, true);
    window.addEventListener("keyup", this.onKey, true);
    const vol = () => { if (this._gain) this._gain.gain.value = this.volume; };
    Services.prefs.addObserver("folio.typing.volume", vol);
    Services.prefs.addObserver("folio.sounds.master", vol);
    window.addEventListener("unload", () => {
      Services.prefs.removeObserver("folio.typing.volume", vol);
      Services.prefs.removeObserver("folio.sounds.master", vol);
      this._ctx?.close();
    }, { once: true });
  },
};
FolioTyping.init();
