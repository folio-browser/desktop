/* Folio Settings > AI > Agents. Everything real happens in FolioAgents.sys.mjs; this page shows it. Uses el(), mk(), prefs from about-folio.js / folio-mods-page.js. */
const { FolioAgents } = ChromeUtils.importESModule("resource:///modules/FolioAgents.sys.mjs");
const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"], DAYNAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const GLYPH = { custom: '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2M20 14h2M15 13v2M9 13v2"/>', left: '<path d="m15 18-6-6 6-6"/>' }; // Lucide, ISC
const aGlyph = (d) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.innerHTML = d; return s; };
const aLogo = (kind) => { if (kind === "custom") { const s = mk("span", "alogo", aGlyph(GLYPH.custom)); return s; } const s = el("span", "alogo brand"); s.dataset.kind = kind; return s; };
const btn = (cls, text, on) => { const b = mk("button", cls, text); b.addEventListener("click", on); return b; };
const when = (t) => { const d = new Date(t), days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5), hm = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return days === 0 ? hm : days === 1 ? "tomorrow " + hm : days === -1 ? "yesterday " + hm : (Math.abs(days) < 7 ? DAYNAMES[d.getDay()] : d.toLocaleDateString()) + " " + hm; };

const agentsUi = {
  open: null, root: null, sig: "",
  spaces() { try { return browserWin()?.FolioSidebar?.spaces() || []; } catch (e) { return []; } },
  /** Redraws, unless you are typing: then only the parts that change by themselves. */
  sync() {
    if (!this.root?.isConnected) return;
    const live = this.root.querySelector(".alive"); if (live) live.replaceWith(this.live());
    const ask = this.root.querySelector(".aasks"); if (ask) ask.replaceWith(this.asks());
    const a = FolioAgents.get(this.open);
    const sig = JSON.stringify([this.open, FolioAgents.claude === null, FolioAgents.models.map(m => m.id), FolioAgents.agents.map(x => [x.id, x.name, x.space, x.folder, x.posts, x.brain, x.jobs.map(j => [j.id, j.on, j.days, j.time])]), a?.reports.length, FolioAgents.running?.id, FolioAgents.queue.length]);
    if (sig === this.sig) return;
    if (this.root.contains(document.activeElement) && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName) && this.sig) return;
    this.sig = sig; this.draw();
  },
  draw() {
    const a = FolioAgents.get(this.open); if (!a) this.open = null;
    this.root.classList.toggle("one", !!a);
    this.root.replaceChildren(...(a ? this.one(a) : this.list()).filter(Boolean));
  },
  asks() {
    const box = el("div", "aasks");
    for (const w of FolioAgents.waiting) {
      const pic = w.picture ? el("img", "apic") : null; if (pic) { pic.src = w.picture; pic.alt = "What the page looks like right now"; }
      box.append(mk("section", "aask" + (w.kind === "danger" ? " danger" : ""), pic, mk("div", "aask-say",
        el("strong", null, `${w.name} is ready to press “${w.label}”`), el("span", "asub", w.host),
        mk("div", "abtns", btn("mcta", "Yes, " + (w.kind === "danger" ? "do it" : "go ahead"), () => FolioAgents.reply(w.id, true)), btn("mghost", "No", () => FolioAgents.reply(w.id, false)), btn("mghost", "Show me", () => FolioAgents.look(w))))));
    }
    return box;
  },
  live() {
    const box = el("section", "alive"), r = FolioAgents.running;
    box.hidden = !r || (this.open && r.agent.id !== this.open);
    if (box.hidden) return box;
    box.append(mk("div", "alive-head", el("span", "adot"), mk("div", "agrow", el("strong", null, r.paused ? "It's your turn" : r.agent.name + " is working"), el("span", "asub", r.task)),
      btn("mghost", r.paused ? "Give back" : "Take over", () => { FolioAgents.pause(!r.paused); if (r.paused) FolioAgents.look({ tab: [...r.tabs].at(-1) }); }), btn("mghost", "Stop", () => FolioAgents.stop())));
    const ol = el("ol", "asteps"); for (const s of r.steps.slice(-5)) ol.append(el("li", null, s.why));
    if (!r.steps.length) ol.append(el("li", null, "Starting…"));
    box.append(ol); return box;
  },
  missing() {
    if (!FolioAgents.looked || FolioAgents.claude || FolioAgents.models.length) return null;
    const get = (name, url) => btn("mghost", name, () => browserWin()?.openTrustedLinkIn(url, "tab"));
    return mk("section", "amiss", mk("div", "agrow", el("strong", null, "Agents need an AI to think with"), el("span", "asub", "Claude Code with your own account, or a model on this computer. Folio found neither running.")),
      btn("mcta", "Look again", async () => { await FolioAgents.findBrains(); this.sig = ""; this.sync(); }), get("Claude Code", "https://claude.com/claude-code"), get("Ollama", "https://ollama.com/download"), get("LM Studio", "https://lmstudio.ai"));
  },
  make(kind) { const a = FolioAgents.add(kind); this.open = a.id; this.sig = ""; this.sync(); },
  list() {
    const pick = (kind, name, text) => { const b = btn("anew", "", () => this.make(kind)); b.append(aLogo(kind), el("strong", null, name), el("span", "asub", text)); return b; };
    const rows = FolioAgents.agents.map(a => {
      const next = a.jobs.map(j => FolioAgents.next(j)).filter(Boolean).sort((x, y) => x - y)[0], last = a.reports[0];
      const b = btn("arow", "", () => { this.open = a.id; this.sig = ""; this.sync(); });
      b.append(aLogo(a.kind), mk("span", "agrow", el("strong", null, a.name), el("span", "asub", next ? "Next: " + when(next) : last ? "Last: " + when(last.at) : "Nothing planned yet")));
      return b;
    });
    return [this.missing(), this.asks(), this.live(), rows.length ? mk("div", "alist", ...rows) : null, rows.length ? el("h3", "anewhead", "New agent") : null,
      mk("div", "anews", pick("youtube", "YouTube", "Schedules videos, answers comments, reports the numbers"), pick("instagram", "Instagram", "Schedules posts, writes captions, answers comments"), pick("custom", "Another site", "Tell it where and what"))];
  },
  field(label, node) { const l = mk("label", "afield", el("span", null, label), node); return l; },
  text(tag, value, on, props = {}) { const n = el(tag, "ain"); Object.assign(n, props); n.value = value; n.addEventListener("change", () => { on(n.value.trim()); FolioAgents.save(); }); return n; },
  one(a) {
    const back = btn("aback", "", () => { this.open = null; this.sig = ""; this.sync(); }); back.append(aGlyph(GLYPH.left), "Agents");
    const name = this.text("input", a.name, v => { a.name = v || "Agent"; }, { ariaLabel: "Name" }); name.classList.add("aname");
    const spaces = el("select", "ain"); spaces.append(new Option("The space I'm in", "")); for (const s of this.spaces()) spaces.append(new Option(s.name + (s.separate ? " (its own sign-ins)" : ""), s.id)); spaces.value = a.space;
    spaces.addEventListener("change", () => { a.space = spaces.value; FolioAgents.save(); });
    const brain = el("select", "ain"), now = FolioAgents.brainOf(a);
    if (FolioAgents.claude || !now) brain.append(new Option("Claude Code", ""));
    for (const m of FolioAgents.models) brain.append(new Option(m.name + " (on this computer)", m.id));
    if (now && !FolioAgents.models.some(m => m.id === now)) brain.append(new Option(now.split("|").pop() + " (not running)", now));
    brain.value = now; brain.addEventListener("change", () => { a.brain = brain.value; FolioAgents.save(); });
    // Folio only sees a model whose app is open, so say when none is (2026-12-23: "or only claude code?!")
    const off = now ? !FolioAgents.models.some(m => m.id === now) : !!FolioAgents.claude && !FolioAgents.models.length;
    const again = btn("mghost", "Look again", async () => { again.disabled = true; again.textContent = "Looking…"; await FolioAgents.findBrains(); this.sig = ""; this.sync(); });
    const think = mk("div", "abrain", brain, FolioAgents.looked && off ? mk("div", "abrain-off", el("span", null, "Local AI: not running"), again) : null);
    const folder = mk("div", "afolder", el("span", "apath", a.folder ? a.folder.split(/[\\/]/).filter(Boolean).slice(-2).join(" / ") : "None yet"), btn("mghost", a.folder ? "Change" : "Choose folder", () => {
      const fp = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker); fp.init(window.browsingContext, "The folder with what to post", Ci.nsIFilePicker.modeGetFolder);
      fp.open(r => { if (r === Ci.nsIFilePicker.returnOK) { a.folder = fp.file.path; FolioAgents.save(); } }); }));
    const seg = mk("div", "mseg"); for (const [v, t] of [["ask", "Ask me first"], ["auto", "Post by itself"]]) { const b = btn("", t, () => { a.posts = v; FolioAgents.save(); }); b.setAttribute("aria-pressed", String(a.posts === v)); seg.append(b); }
    return [back, mk("div", "ahead", aLogo(a.kind), name), this.missing(), this.asks(), this.live(),
      el("h2", "mh", "Jobs"), mk("div", "ajobs", ...a.jobs.map(j => this.job(a, j)), btn("mghost aadd", "Add a job", () => { a.jobs.push({ id: "j" + Date.now().toString(36), task: "", on: false, days: [0, 1, 2, 3, 4, 5, 6], time: "10:00", last: 0 }); FolioAgents.save(); })),
      el("h2", "mh", "About the account"),
      mk("div", "aform", a.kind === "custom" ? this.field("Website", this.text("input", a.site, v => { a.site = v; }, { type: "url" })) : null, this.field("Thinks with", think), this.field("Signed in with", spaces), this.field("Folder with what to post", folder),
        this.field("What it should know", this.text("textarea", a.about, v => { a.about = v; }, { rows: 4 })), mk("div", "afield", el("span", null, "Posting"), seg)),
      a.reports.length ? el("h2", "mh", "Reports") : null,
      a.reports.length ? mk("div", "areports", ...a.reports.slice(0, 10).map((r, i) => { const d = mk("details", "areport" + (r.ok ? "" : " bad"), mk("summary", null, el("strong", null, r.task), el("span", "asub", when(r.at))), el("p", null, r.text)); d.open = i === 0; return d; })) : null,
      btn("aremove", "Remove this agent", (e) => { const b = e.currentTarget; if (b.dataset.sure) { this.open = null; this.sig = ""; FolioAgents.remove(a.id); } else { b.dataset.sure = "1"; b.textContent = "Press again to remove it and its reports"; } })];
  },
  job(a, j) {
    const task = this.text("textarea", j.task, v => { j.task = v; }, { rows: 2, ariaLabel: "What to do" });
    const sw = btn("mtog", "", () => { j.on = !j.on; j.since = Date.now(); FolioAgents.save(); }); sw.setAttribute("role", "switch"); sw.setAttribute("aria-checked", String(j.on)); sw.append(el("span", "msw"), j.on ? "On" : "Off");
    const days = mk("div", "adays", ...DAYS.map((d, i) => { const b = btn("", d, () => { j.days = j.days.includes(i) ? j.days.filter(x => x !== i) : [...j.days, i].sort(); j.since = Date.now(); FolioAgents.save(); }); b.setAttribute("aria-pressed", String(j.days.includes(i))); mLabel(b, DAYNAMES[i]); return b; }));
    const time = this.text("input", j.time, v => { j.time = v || "10:00"; j.since = Date.now(); }, { type: "time", ariaLabel: "Time" });
    const busy = FolioAgents.running?.job?.id === j.id || FolioAgents.queue.some(q => q.jobId === j.id);
    const now = btn("mghost", busy ? "Running" : "Run now", () => { j.task = task.value.trim(); FolioAgents.save(); if (j.task) FolioAgents.enqueue(a.id, j.id); else task.focus(); }); now.disabled = busy;
    const x = mLabel(btn("ax", "", () => { a.jobs = a.jobs.filter(y => y !== j); FolioAgents.save(); }), "Remove this job"); x.append(aGlyph('<path d="M18 6 6 18M6 6l12 12"/>'));
    return mk("section", "ajob" + (j.on ? " on" : ""), mk("div", "atop", task, x), mk("div", "aline", sw, days, time, el("span", "agrow"), now));
  },
};
function agentsCard() {
  const root = agentsUi.root = el("div", "mods agents"); agentsUi.sig = "";
  const obs = () => agentsUi.sync();
  Services.obs.addObserver(obs, "folio-agents-changed");
  addEventListener("unload", () => Services.obs.removeObserver(obs, "folio-agents-changed"), { once: true });
  Promise.all([FolioAgents.load(), FolioAgents.findBrains()]).then(() => { agentsUi.draw(); agentsUi.sync(); });
  return root;
}
