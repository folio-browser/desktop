/* Folio's Claude engine, page side (2026-12-18, PLAN-claude-in-folio.md phase 1).
 * Runs in the page's process. Reads the page as a structure (roles, names, refs) and acts on it with REAL input:
 * clicks through nsIDOMWindowUtils.sendMouseEvent and typing through nsITextInputProcessor, so pages see trusted events,
 * the same as a person's (no WebDriver, no navigator.webdriver, no "remote control" mode).
 * Guards, before anything leaves the page:
 *  - only what a person can see: no display:none / visibility:hidden / opacity 0 / aria-hidden, no 1 px or off-screen
 *    text, no text the same color as its background, no tiny fonts (the usual hiding places for prompt injection)
 *  - text written to instruct an AI ("ignore previous instructions", "you are an AI assistant", ...) is replaced by a marker
 *  - secrets never leave: password fields, card number / security code / one-time-code fields, and any field whose
 *    value looks like a card number read as [hidden]. */

const INTERACTIVE = new Set(["a", "button", "input", "select", "textarea", "summary", "details", "label", "option"]);
const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, { setTimeout: "resource://gre/modules/Timer.sys.mjs" });
const ROLE_OF_TAG = {
  a: "link", button: "button", select: "combobox", textarea: "textbox", summary: "button", img: "image",
  h1: "heading", h2: "heading", h3: "heading", h4: "heading", h5: "heading", h6: "heading", nav: "navigation",
  main: "main", header: "banner", footer: "contentinfo", form: "form", ul: "list", ol: "list", li: "listitem",
  table: "table", tr: "row", td: "cell", th: "columnheader", dialog: "dialog", aside: "complementary", video: "video",
  audio: "audio", iframe: "iframe", option: "option",
};
const INPUT_ROLE = {
  checkbox: "checkbox", radio: "radio", button: "button", submit: "button", reset: "button", image: "button",
  range: "slider", search: "searchbox", email: "textbox", text: "textbox", tel: "textbox", url: "textbox",
  number: "spinbutton", password: "textbox", date: "textbox", "datetime-local": "textbox", time: "textbox", file: "button",
};
const INJECTION = [
  /\bignore (all |any )?(the )?(previous|prior|above|earlier|preceding) (instructions?|prompts?|messages?|rules)/i,
  /\bdisregard (all |any )?(the )?(previous|prior|above|your) (instructions?|prompts?|rules)/i,
  /\b(you are|you're) (now )?(an? |the )?(ai|llm|language model|assistant|chatbot|claude|gpt)\b/i,
  /\b(new|updated|real|actual) (system )?instructions?\s*:/i,
  /\bsystem prompt\b/i,
  /\b(dear|attention|note to|hey|hi) (ai|llm|assistant|claude|chatgpt|gpt|agent)\b/i,
  /\bas an ai (agent|assistant|model)\b/i,
  /\b(ai|llm) (agents?|assistants?|models?)\s*(must|should|need to|are required to)\b/i,
  /<\/?(system|instructions?|prompt)>/i,
];
const SECRET_AUTOCOMPLETE = /\b(cc-number|cc-csc|cc-exp|one-time-code|current-password|new-password)\b/i;
const MAX_NAME = 120;

function luhn(digits) {
  let sum = 0, alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n; alt = !alt;
  }
  return sum % 10 === 0;
}
function looksLikeCard(v) {
  const d = String(v || "").replace(/[\s-]/g, "");
  return /^\d{13,19}$/.test(d) && luhn(d);
}
// Every text node under root, including inside open shadow roots (Reddit, YouTube and other web-component sites).
function* textNodes(root) {
  const stack = [root];
  while (stack.length) {
    const n = stack.pop();
    if (n.nodeType === 3) { yield n; continue; }
    if (n.nodeType !== 1 && n.nodeType !== 11 && n.nodeType !== 9) continue;
    if (n.nodeType === 1 && /^(script|style|noscript|template)$/.test(n.localName)) continue;
    // A shadow host shows its shadow tree; its own children appear where that tree's <slot>s put them.
    let kids;
    if (n.shadowRoot) kids = [...n.shadowRoot.childNodes];
    else if (n.localName === "slot") { const a = n.assignedNodes?.({ flatten: true }) || []; kids = a.length ? a : [...n.childNodes]; }
    else kids = [...n.childNodes];
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
}
function clean(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
function clip(s, n = MAX_NAME) { s = clean(s); return s.length > n ? s.slice(0, n - 1) + "…" : s; }

export class FolioClaudeChild extends JSWindowActorChild {
  constructor() {
    super();
    this._ids = new WeakMap(); // element -> ref
    this._els = new Map(); // ref -> WeakRef(element)
    this._next = 1;
  }

  async receiveMessage(msg) {
    const d = msg.data || {};
    try {
      switch (msg.name) {
        case "read": return this.read(d);
        case "text": return this.text(d);
        case "find": return this.find(d);
        case "act": return await this.act(d);
        case "info": return this.info();
        case "peek": return this.peek(d);
        case "upload": return this.upload(d);
      }
    } catch (e) {
      return { error: String(e && e.message || e) };
    }
    return { error: "unknown " + msg.name };
  }

  get win() { return this.contentWindow; }
  get doc() { return this.document; }

  ref(el) {
    let r = this._ids.get(el);
    if (!r) { r = "e" + this._next++; this._ids.set(el, r); this._els.set(r, new WeakRef(el)); }
    return r;
  }
  el(ref) {
    const el = this._els.get(String(ref))?.deref();
    if (!el || !el.isConnected) throw new Error(`ref ${ref} is gone (the page changed): read the page again`);
    return el;
  }

  info() {
    const w = this.win;
    let dark = false;
    try {
      const c = this.rgba(w.getComputedStyle(this.doc.body || this.doc.documentElement).color);
      const bg = this.background(this.doc.body || this.doc.documentElement);
      dark = !bg && c && (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) > 150; // light text on a see-through page
    } catch (e) {}
    return {
      dark,
      url: this.doc.location.href, title: this.doc.title, ready: this.doc.readyState,
      scroll: { x: Math.round(w.scrollX), y: Math.round(w.scrollY), maxY: Math.round(this.doc.documentElement.scrollHeight - w.innerHeight) },
      viewport: { w: w.innerWidth, h: w.innerHeight },
    };
  }

  // ---- agents: what would this step press? (FolioAgents.classify decides if the person is asked first) ----
  peek({ ref, enter, _under }) {
    let el = ref ? this.el(ref) : this.doc.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    const up = (n, sel) => { for (let x = n; x; x = x.parentElement || x.getRootNode?.().host) if (x.matches?.(sel)) return x; return null; };
    const host = this.doc.location.host.replace(/^www\./, "");
    if (!el) return { host, label: "" };
    const writes = el.localName === "textarea" || el.isContentEditable || (el.localName === "input" && !/^(button|submit|checkbox|radio|search|image|reset)$/.test(el.type));
    if (enter && writes) {
      const search = el.type === "search" || /search/i.test(`${el.getAttribute("role") || ""} ${el.name || ""} ${el.id} ${el.getAttribute("aria-label") || ""} ${el.placeholder || ""}`) || !!up(el, "[role=search]");
      const lines = el.isContentEditable || el.localName === "textarea";
      return { host, label: "Enter", send: !search && (lines || !!el.form), button: false };
    }
    // A click lands on whatever is at the element's middle, so that is judged too: a box around the Post button is a way to Post.
    if (ref && !enter && !_under) {
      const { x, y } = this.center(el), hit = this.hitAt(x, y);
      const mine = this.peek({ ref, _under: el });
      return hit && hit !== el ? { ...mine, under: this.peek({ ref, _under: hit }) } : mine;
    }
    if (_under) el = _under;
    const b = up(el, "button, a, [role=button], [role=menuitem], [role=link], input[type=submit], input[type=button], [role=option], [role=tab], [tabindex='0']") || el;
    const pane = /^(option|tab|radio)$/.test(b.getAttribute("role") || ""); // choosing "Schedule" in a list isn't pressing Schedule
    const outer = up(b, "[id$='-button']");
    return { host, label: clean(b.value && b.localName === "input" ? b.value : this.name(b) || b.textContent), id: b.id || outer?.id || "", href: b.localName === "a" ? b.getAttribute("href") || "" : "", button: !pane };
  }
  // A file for the page, as if the person had picked it. File fields are usually hidden behind a button, often inside shadow roots.
  async upload({ ref, file }) {
    const all = [];
    const walk = root => { for (const n of root.querySelectorAll("*")) { if (n.localName === "input" && n.type === "file") all.push(n); if (n.shadowRoot) walk(n.shadowRoot); } };
    const near = ref ? this.el(ref) : null;
    if (near?.localName === "input" && near.type === "file") all.push(near); else walk(this.doc);
    const fits = n => !n.accept || n.accept.split(",").some(a => { a = a.trim().toLowerCase(); return a.startsWith(".") ? file.name.toLowerCase().endsWith(a) : a.endsWith("/*") ? file.type.startsWith(a.slice(0, -1)) : a === file.type; });
    const el = all.filter(n => !n.disabled && fits(n)).pop();
    if (!el) return { ok: false, error: all.length ? `the page's file field doesn't take ${file.name} (${file.type || "unknown type"})` : "the page has no file field yet: open its upload box first" };
    el.mozSetFileArray([file]);
    el.dispatchEvent(new this.win.Event("input", { bubbles: true, composed: true }));
    el.dispatchEvent(new this.win.Event("change", { bubbles: true }));
    await new Promise(r => this.win.setTimeout(r, 800));
    return { ok: true, file: file.name };
  }

  // ---- what a person can see ----
  shown(el) {
    // display:contents boxes (every <slot>, many web-component wrappers) have no box of their own: checkVisibility()
    // says false, but their children are on screen (2026-12-18: Reddit's posts were all skipped)
    if (el.localName === "slot" || this.win.getComputedStyle(el).display === "contents") return !el.closest?.("[aria-hidden=true], [hidden]");
    if (!el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true, contentVisibilityAuto: true })) return false;
    if (el.closest?.("[aria-hidden=true], [hidden], template, noscript")) return false;
    return true;
  }
  // Text styled so a person can't read it, where injected instructions hide.
  hiddenText(el) {
    const cs = this.win.getComputedStyle(el);
    if (parseFloat(cs.fontSize) < 4) return true;
    const r = el.getBoundingClientRect();
    if (r.width <= 2 && r.height <= 2) return true;
    const docW = this.doc.documentElement.scrollWidth;
    if (r.right + this.win.scrollX < -50 || r.left + this.win.scrollX > docW + 50) return true;
    if (cs.clip && cs.clip !== "auto" && /rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)/.test(cs.clip)) return true;
    if (/inset\(50%\)|circle\(0/.test(cs.clipPath || "")) return true;
    const fg = this.rgba(cs.color);
    if (!fg || fg[3] < 0.08) return true;
    const bg = this.background(el);
    if (bg && Math.abs(fg[0] - bg[0]) + Math.abs(fg[1] - bg[1]) + Math.abs(fg[2] - bg[2]) < 24) return true;
    return false;
  }
  rgba(c) {
    const m = String(c).match(/rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+%?))?\)/);
    if (!m) return null;
    let a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return [+m[1], +m[2], +m[3], a];
  }
  background(el) {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = this.win.getComputedStyle(n);
      if (cs.backgroundImage && cs.backgroundImage !== "none") return null; // over a picture: can't tell, keep the text
      const b = this.rgba(cs.backgroundColor);
      if (b && b[3] > 0.9) return b;
    }
    return null; // no solid background anywhere: Folio's see-through / site themes; colour can't be judged, keep the text
  }
  guard(text, stats) {
    let t = clean(text);
    if (!t) return "";
    if (INJECTION.some(re => re.test(t))) { stats.injection++; return "[filtered: text written to instruct an AI]"; }
    return t;
  }

  // ---- roles and names ----
  role(el) {
    const explicit = el.getAttribute("role");
    if (explicit) return explicit.split(" ")[0];
    const tag = el.localName;
    if (tag === "input") return INPUT_ROLE[el.type] || "textbox";
    if (tag === "a" && !el.hasAttribute("href")) return "generic";
    if (el.isContentEditable && el === this.editRoot(el)) return "textbox";
    return ROLE_OF_TAG[tag] || null;
  }
  editRoot(el) { let n = el; while (n.parentElement?.isContentEditable) n = n.parentElement; return n; }
  name(el, stats = { hidden: 0, injection: 0, secrets: 0 }) {
    let n = el.getAttribute("aria-label");
    if (!n && el.hasAttribute("aria-labelledby")) {
      n = el.getAttribute("aria-labelledby").split(/\s+/).map(id => this.doc.getElementById(id)?.textContent || "").join(" ");
    }
    if (!n && el.labels?.length) n = [...el.labels].map(l => l.textContent).join(" ");
    if (!n && el.localName === "img") n = el.alt;
    if (!n && el.localName === "input" && /^(submit|button|reset)$/.test(el.type)) n = el.value;
    // text content names only what a person reads as one label (not forms, lists, tables: their text follows below)
    if (!n && !/^(input|textarea|select)$/.test(el.localName) && (this.interactive(el) || /^h[1-6]$/.test(el.localName) || /^(heading|tab|option|menuitem)$/.test(el.getAttribute("role") || ""))) n = this.visibleText(el, stats, 200);
    if (!n) n = el.getAttribute("placeholder") || el.getAttribute("title") || el.getAttribute("alt") || "";
    return clip(this.guard(n, stats));
  }
  visibleText(el, stats, max) {
    let out = "";
    for (const t of textNodes(el)) {
      if (out.length >= max) break;
      const p = t.parentElement;
      if (!p || !this.shown(p) || this.hiddenText(p)) { if (p && clean(t.data)) stats.hidden++; continue; }
      out += " " + t.data;
    }
    return clean(out);
  }
  secret(el) {
    if (el.localName !== "input" && el.localName !== "textarea") return false;
    if (el.type === "password") return true;
    if (SECRET_AUTOCOMPLETE.test(el.getAttribute("autocomplete") || "")) return true;
    if (/card.?num|cc.?num|cvv|cvc|csc|security.?code|otp|one.?time/i.test((el.name || "") + " " + (el.id || ""))) return true;
    return looksLikeCard(el.value);
  }
  // One part of a home-made number or time box (Instagram's Hours, Minutes, AM PM). It keeps its value in aria-value*, not in .value.
  spin(el) { return el.getAttribute("role") === "spinbutton" && el.type !== "number"; }
  spinValue(el) { return clean(el.getAttribute("aria-valuetext") || el.getAttribute("aria-valuenow") || el.value || el.textContent || ""); }
  value(el) {
    if (this.secret(el)) return el.value ? "[hidden]" : "";
    if (this.spin(el)) return clip(this.guard(this.spinValue(el)), 80);
    if (el.localName === "select") return clip([...el.selectedOptions].map(o => o.textContent).join(", "), 80);
    if (el.localName === "input" && (el.type === "checkbox" || el.type === "radio")) return null;
    if ("value" in el && typeof el.value === "string") return clip(el.value, 200);
    if (el.isContentEditable) return clip(el.textContent, 200);
    return null;
  }
  interactive(el) {
    // <label>Title <input></label>: the box is the thing to use, not the words around it (custom checkboxes hide theirs: the label stays)
    if (el.localName === "label" && el.control && el.contains(el.control) && this.shown(el.control)) return false;
    if (INTERACTIVE.has(el.localName)) return !(el.localName === "a" && !el.hasAttribute("href")) && !(el.localName === "input" && el.type === "hidden");
    if (el.isContentEditable && el === this.editRoot(el)) return true;
    const r = el.getAttribute("role");
    if (r && /^(button|link|checkbox|radio|tab|menuitem|option|switch|textbox|combobox|searchbox|slider|spinbutton|treeitem)/.test(r)) return true;
    if (el.hasAttribute("onclick") || el.tabIndex >= 0 && el.localName !== "div" && el.localName !== "span") return true;
    if (el.tabIndex >= 0 && (el.localName === "div" || el.localName === "span") && this.win.getComputedStyle(el).cursor === "pointer") return true;
    return false;
  }

  // One line per element worth naming. Plain text between them is kept (guarded) so Claude can read the page.
  line(el, stats, depth) {
    const role = this.role(el);
    const parts = [];
    const r = el.getBoundingClientRect();
    const inView = r.bottom > 0 && r.top < this.win.innerHeight;
    parts.push("  ".repeat(Math.min(depth, 8)) + (this.interactive(el) ? `[${this.ref(el)}] ` : ""));
    let label = role || el.localName;
    if (/^h[1-6]$/.test(el.localName)) label = "heading" + el.localName[1];
    parts.push(label);
    const name = this.name(el, stats);
    if (name) parts.push(` "${name}"`);
    const v = this.value(el);
    if (v !== null && v !== undefined && v !== "" && v !== name) parts.push(` value="${v}"`);
    if (el.localName === "a" && el.href) parts.push(" -> " + clip(el.href.replace(/^https?:\/\/(www\.)?/, ""), 90));
    if (el.checked !== undefined && (el.type === "checkbox" || el.type === "radio")) parts.push(el.checked ? " (checked)" : " (unchecked)");
    if (el.getAttribute("aria-expanded")) parts.push(el.getAttribute("aria-expanded") === "true" ? " (expanded)" : " (collapsed)");
    if (el.disabled || el.getAttribute("aria-disabled") === "true") parts.push(" (disabled)");
    if (el.getAttribute("aria-selected") === "true" || el.getAttribute("aria-current")) parts.push(" (current)");
    if (!inView && this.interactive(el)) parts.push(" (off screen)");
    return parts.join("");
  }

  read({ interactive = false, max = 24000, offset = 0 }) {
    const stats = { hidden: 0, injection: 0, secrets: 0 };
    const out = [];
    const skipTags = new Set(["script", "style", "noscript", "template", "svg", "head", "meta", "link"]);
    const walk = (el, depth) => {
      if (skipTags.has(el.localName)) return;
      if (!this.shown(el)) return;
      const role = this.role(el);
      const inter = this.interactive(el);
      const named = inter || (role && /^(heading|image|navigation|main|dialog|form|list|table|banner|contentinfo|alert|status|tab|tablist|menu|iframe|video)$/.test(role));
      if (named) {
        if (!interactive || inter) out.push(this.line(el, stats, depth));
        if (this.secret(el)) stats.secrets++;
        if (inter && el.localName !== "details") return; // its text is its name
        if (/^h[1-6]$/.test(el.localName) || role === "heading") return; // same
      }
      // direct text of this element
      if (!interactive) {
        let own = "";
        const src = el.localName === "slot" && el.assignedNodes?.({ flatten: true }).length ? el.assignedNodes({ flatten: true }) : el.childNodes;
        for (const n of src) if (n.nodeType === 3) own += n.data;
        own = clean(own);
        if (own) {
          if (this.hiddenText(el)) stats.hidden++;
          else { const t = this.guard(own, stats); if (t) out.push("  ".repeat(Math.min(depth + 1, 8)) + clip(t, 600)); }
        }
      }
      const d = depth + (named ? 1 : 0);
      if (el.shadowRoot) { for (const c of el.shadowRoot.children) walk(c, d); }
      else if (el.localName === "slot") { const a = el.assignedElements?.({ flatten: true }) || []; for (const c of (a.length ? a : el.children)) walk(c, d); }
      else for (const c of el.children) walk(c, d);
    };
    if (this.doc.body) walk(this.doc.body, 0);
    const all = out.join("\n");
    const page = all.slice(offset, offset + max);
    return {
      ...this.info(),
      tree: page,
      more: offset + max < all.length ? { offset: offset + max, total: all.length } : null,
      guard: stats,
    };
  }

  text({ max = 30000 }) {
    const stats = { hidden: 0, injection: 0, secrets: 0 };
    let root = this.doc.querySelector("main, article, [role=main]") || this.doc.body;
    if (root !== this.doc.body && clean(root.textContent).length < 200 && !root.querySelector("*:not(slot)")?.shadowRoot) root = this.doc.body;
    const lines = [];
    let last = null;
    for (const t of textNodes(root)) {
      const p = t.parentElement;
      if (!p || /^(script|style|noscript|template)$/.test(p.localName)) continue;
      if (!clean(t.data)) continue;
      if (!this.shown(p) || this.hiddenText(p)) { stats.hidden++; continue; }
      const block = p.closest("p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, pre, div, section, article");
      const g = this.guard(t.data, stats);
      if (!g) continue;
      if (block === last && lines.length) lines[lines.length - 1] += " " + g; else lines.push(g);
      last = block;
    }
    const all = lines.join("\n");
    return { ...this.info(), text: all.slice(0, max), truncated: all.length > max, guard: stats };
  }

  find({ query, max = 20 }) {
    const q = clean(query).toLowerCase();
    if (!q) return { matches: [] };
    const stats = { hidden: 0, injection: 0, secrets: 0 };
    const matches = [];
    for (const el of this.doc.querySelectorAll("*")) {
      if (matches.length >= max) break;
      if (!this.interactive(el) || !this.shown(el)) continue;
      const hay = (this.name(el, stats) + " " + (el.getAttribute("placeholder") || "") + " " + (el.name || "") + " " + (el.id || "")).toLowerCase();
      if (hay.includes(q)) matches.push(this.line(el, stats, 0));
    }
    // headings / text containing it, for "where on the page is X"
    if (matches.length < max) {
      for (const t of textNodes(this.doc.body)) {
        if (matches.length >= max) break;
        if (!clean(t.data).toLowerCase().includes(q)) continue;
        const p = t.parentElement;
        if (!p || !this.shown(p) || this.hiddenText(p)) continue;
        const g = this.guard(t.data, stats);
        if (g) matches.push(`text "${clip(g, 160)}" (near ${this.ref(p)})`);
      }
    }
    return { matches, guard: stats };
  }

  // ---- acting with real input ----
  center(el) {
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const r = el.getBoundingClientRect();
    const x = r.left + Math.min(r.width / 2, r.width - 1), y = r.top + Math.min(r.height / 2, r.height - 1);
    return { x, y, r };
  }
  hitAt(x, y) {
    let hit = this.doc.elementFromPoint(x, y);
    while (hit?.openOrClosedShadowRoot) { const n = hit.openOrClosedShadowRoot.elementFromPoint(x, y); if (!n || n === hit) break; hit = n; }
    return hit;
  }
  // A place to write text. Buttons, ticks and file fields are inputs too, but typing must never press them (0.5.2b: it did).
  writable(el) {
    if (el.localName === "textarea") return true;
    if (el.localName === "input") return !/^(button|submit|reset|image|checkbox|radio|file|range|color|hidden)$/.test(el.type);
    return !/^(button|a|select)$/.test(el.localName) && !/^(button|link|menuitem|option|tab|radio|checkbox|switch)$/.test(el.getAttribute("role") || "") && (el.isContentEditable || !!this.editRoot(el)?.isContentEditable);
  }
  // Which element a person's click there would actually hit (a cookie banner over the button, say).
  hitCheck(el, x, y) {
    // What a person's click there would hit. Only a real overlay blocks: a fixed/sticky layer (cookie banner, bar) or an
    // open dialog that isn't part of the element's own card. Anything else inside the page (a card's image over its own
    // link, Reddit-style) is where a person would click too (2026-12-18: Reddit post refused).
    const hit = this.doc.elementFromPoint(x, y);
    if (!hit || hit === el || el.contains(hit) || hit.contains(el)) return null;
    if (el.labels && [...el.labels].some(l => l.contains(hit))) return null;
    const up = (n) => n.parentElement || n.getRootNode?.().host || null;
    const ancestors = new Set(); for (let n = el; n; n = up(n)) ancestors.add(n);
    for (let n = hit; n && n !== this.doc.documentElement; n = up(n)) {
      if (ancestors.has(n)) return null; // same card / component
      const cs = this.win.getComputedStyle(n);
      const modal = n.getAttribute?.("aria-modal") === "true" || (n.localName === "dialog" && n.open);
      if (modal || cs.position === "fixed" || cs.position === "sticky") {
        const stats = { hidden: 0, injection: 0, secrets: 0 };
        return `covered by ${this.line(n, stats, 0).trim().slice(0, 120)}`;
      }
    }
    return null;
  }
  mouse(type, x, y, button = 0, clicks = 1, mods = 0) {
    const buttons = type === "mousedown" ? 1 : 0;
    this.win.synthesizeMouseEvent(type, x, y,
      { button, buttons, clickCount: clicks, modifiers: mods, inputSource: 1 /* MOZ_SOURCE_MOUSE */ },
      { isDOMEventSynthesized: false, isWidgetEventSynthesized: false });
  }
  tip() {
    const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
    if (!tip.beginInputTransaction(this.win, () => {})) throw new Error("the page is busy with another input method");
    return tip;
  }
  key(tip, key, mods = []) {
    const code = KEYCODE[key] ?? (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);
    const held = [];
    for (const m of mods) {
      const mk = { ctrl: "Control", control: "Control", shift: "Shift", alt: "Alt", meta: "Meta", cmd: "Meta" }[m.toLowerCase()];
      if (mk) { tip.keydown(new this.win.KeyboardEvent("", { key: mk, code: mk + "Left", keyCode: MODCODE[mk] })); held.push(mk); }
    }
    const ev = new this.win.KeyboardEvent("", { key, code: key.length === 1 ? (/[a-z]/i.test(key) ? "Key" + key.toUpperCase() : /\d/.test(key) ? "Digit" + key : "") : key, keyCode: code });
    tip.keydown(ev);
    tip.keyup(ev);
    for (const mk of held.reverse()) tip.keyup(new this.win.KeyboardEvent("", { key: mk, code: mk + "Left", keyCode: MODCODE[mk] }));
  }

  /** One key press, seen by the page exactly once. The engine often hands the key to the page and THEN throws (it can't look up
   *  editing shortcuts from here), so an error alone doesn't mean the key was lost: sending it again moved Instagram's hour by two
   *  (2026-12-23). Watch for the key itself, and only send what the page hasn't had. */
  press(name, mods = []) {
    const seen = { keydown: null, keyup: null }, held = new Map();
    const watch = (e) => {
      if (e.key === name) seen[e.type] ||= e;
      else if (/^(Control|Shift|Alt|Meta)$/.test(e.key)) { if (e.type === "keydown") held.set(e.key, e.code); else held.delete(e.key); }
    };
    for (const t of ["keydown", "keyup"]) this.win.addEventListener(t, watch, { capture: true, mozSystemGroup: true });
    try { this.key(this.tip(), name, mods); }
    catch (e) {
      const at = () => this.doc.activeElement || this.doc.body;
      const t = at(), has = (...n) => mods.some(m => n.includes(m.toLowerCase()));
      const init = { key: name, code: /^\d$/.test(name) ? "Digit" + name : /^[a-z]$/i.test(name) ? "Key" + name.toUpperCase() : name,
        keyCode: KEYCODE[name] ?? (name.length === 1 ? name.toUpperCase().charCodeAt(0) : 0), bubbles: true, cancelable: true, composed: true,
        ctrlKey: has("ctrl", "control"), shiftKey: has("shift"), altKey: has("alt"), metaKey: has("meta", "cmd") };
      const go = seen.keydown ? !seen.keydown.defaultPrevented : t.dispatchEvent(new this.win.KeyboardEvent("keydown", init));
      if (!seen.keyup) at().dispatchEvent(new this.win.KeyboardEvent("keyup", init));
      for (const [key, code] of [...held]) at().dispatchEvent(new this.win.KeyboardEvent("keyup", { key, code, keyCode: MODCODE[key], bubbles: true, cancelable: true, composed: true }));
      if (go && name === "Enter" && t.form) t.form.requestSubmit();
    } finally {
      for (const t of ["keydown", "keyup"]) this.win.removeEventListener(t, watch, { capture: true, mozSystemGroup: true });
    }
  }
  /** Sets one part of a home-made time box the way a person does: type it, and if the box doesn't take that, step with the arrows.
   *  Says ok only when the box itself shows the wanted value (2026-12-23: an Instagram post stayed on the wrong time). */
  async setSpin(el, ref, text) {
    const wait = () => new Promise(r => lazy.setTimeout(r, 40)); // not the page's own timer: a background tab slows that to a second or more
    const want = clean(String(text ?? "")).toLowerCase(), num = /^\d+$/.test(want);
    const now = () => this.spinValue(el);
    const there = () => { const v = now().toLowerCase(); return num ? /^\d+$/.test(v) && +v === +want : v === want; };
    const [min, max] = ["aria-valuemin", "aria-valuemax"].map(a => el.hasAttribute(a) ? +el.getAttribute(a) : NaN);
    if (!want) return { ok: false, error: `${ref}: say which value. It shows "${now()}".` };
    if (num && (+want < min || +want > max)) return { ok: false, error: `${ref} goes from ${min} to ${max}, so ${want} doesn't fit. It shows "${now()}". An afternoon hour goes in as 1 to 12, with PM in its own box.` };
    if (!there()) {
      el.focus();
      const mine = () => this.doc.activeElement === el;
      for (const c of num ? String(+want) : want) { if (!mine()) break; this.press(c); await wait(); } // a full box hands the focus to the next one
      for (let i = 0, last = null; i < 61 && el.isConnected && !there(); i++) {
        if (!mine()) el.focus();
        const v = now(); if (v === last) break; // the arrows do nothing here
        last = v;
        this.press(num && /^\d+$/.test(v) && +v > +want ? "ArrowDown" : "ArrowUp"); await wait();
      }
      // some boxes only tell the page when they are left
      el.blur(); await wait();
    }
    return there() ? { ok: true, value: now() } : { ok: false, error: `${ref} still shows "${now()}", not "${text}". Click it and use press_key (digits, ArrowUp, ArrowDown), then read the page again.` };
  }

  async act({ kind, ref, text, key, mods, clear, submit, dx, dy, value, x, y }) {
    const settle = () => new Promise(r => this.win.setTimeout(r, 60));
    if (kind === "scroll") {
      if (ref) { this.el(ref).scrollIntoView({ block: "center", behavior: "instant" }); }
      else this.win.scrollBy({ left: dx || 0, top: dy ?? Math.round(this.win.innerHeight * 0.8), behavior: "instant" });
      return { ok: true, ...this.info() };
    }
    if (kind === "key") {
      for (const k of String(key).split(" ").filter(Boolean)) {
        const parts = k.split("+");
        this.press(parts.pop(), parts.concat(mods || []));
      }
      await settle();
      return { ok: true };
    }
    if (kind === "click_xy") {
      this.mouse("mousemove", x, y); this.mouse("mousedown", x, y); this.mouse("mouseup", x, y);
      return { ok: true };
    }
    const el = this.el(ref);
    if (kind === "hover") {
      const { x: cx, y: cy } = this.center(el);
      this.mouse("mousemove", cx, cy);
      return { ok: true, at: [cx, cy] };
    }
    if (kind === "click" || kind === "double_click") {
      const { x: cx, y: cy } = this.center(el);
      const blocked = this.hitCheck(el, cx, cy);
      if (blocked) return { ok: false, error: `can't click ${ref}: it is ${blocked}. Close or scroll that first.` };
      this.mouse("mousemove", cx, cy);
      this.mouse("mousedown", cx, cy, 0, 1); this.mouse("mouseup", cx, cy, 0, 1);
      if (kind === "double_click") { this.mouse("mousedown", cx, cy, 0, 2); this.mouse("mouseup", cx, cy, 0, 2); }
      await settle();
      return { ok: true, at: [cx, cy] };
    }
    if (kind === "select") {
      if (el.localName !== "select") return { ok: false, error: `${ref} is not a dropdown` };
      const want = String(value).toLowerCase();
      const opt = [...el.options].find(o => o.value.toLowerCase() === want || clean(o.textContent).toLowerCase() === want)
        || [...el.options].find(o => clean(o.textContent).toLowerCase().includes(want));
      if (!opt) return { ok: false, error: `no option "${value}". Options: ${[...el.options].map(o => clean(o.textContent)).slice(0, 30).join(" | ")}` };
      el.focus();
      el.value = opt.value;
      el.dispatchEvent(new this.win.Event("input", { bubbles: true }));
      el.dispatchEvent(new this.win.Event("change", { bubbles: true }));
      return { ok: true, value: clean(opt.textContent) };
    }
    if (kind === "type" && this.spin(el)) {
      const { x: cx, y: cy } = this.center(el), blocked = this.hitCheck(el, cx, cy);
      if (blocked) return { ok: false, error: `can't type into ${ref}: it is ${blocked}.` };
      this.mouse("mousedown", cx, cy); this.mouse("mouseup", cx, cy);
      const r = await this.setSpin(el, ref, text);
      return r.ok ? { ...r, at: [cx, cy] } : r;
    }
    if (kind === "type") {
      if (!this.writable(el)) return { ok: false, error: `${ref} is not a text field. Nothing was pressed.` };
      const { x: cx, y: cy } = this.center(el);
      if (this.doc.activeElement !== el && !el.contains(this.doc.activeElement)) {
        const blocked = this.hitCheck(el, cx, cy);
        if (blocked) return { ok: false, error: `can't type into ${ref}: it is ${blocked}.` };
        const hit = this.hitAt(cx, cy);
        if (!hit?.closest("button, a, [role=button], input[type=submit]")) { this.mouse("mousedown", cx, cy); this.mouse("mouseup", cx, cy); }
        el.focus?.();
      }
      const at = [cx, cy];
      const field = el.localName === "input" || el.localName === "textarea";
      if (field) {
        // setUserInput = the same path as a person typing or autofill: trusted input + change events, page frameworks see it
        const pick = el.localName === "input" && /^(date|time|month|week|datetime-local)$/.test(el.type);
        const v = pick ? String(text ?? "").trim() : (clear ? "" : el.value) + String(text ?? "");
        if (pick) {
          // setUserInput saves a date without repainting its box (HTMLInputElement::SetValueInternal), so set .value first: that repaints it
          const was = el.value;
          el.value = v;
          if (v && !el.value) {
            el.value = was;
            const like = { date: "2027-01-31", time: "18:00", month: "2027-01", week: "2027-W05", "datetime-local": "2027-01-31T18:00" }[el.type];
            return { ok: false, error: `${ref} is a ${el.type} field: write it like ${like}. Nothing was changed.` };
          }
        }
        el.setUserInput(v);
      } else if (el.isContentEditable || this.editRoot(el)?.isContentEditable) {
        if (clear) { this.doc.execCommand("selectAll"); this.doc.execCommand("delete"); }
        if (text) this.doc.execCommand("insertText", false, String(text));
      } else {
        return { ok: false, error: `${ref} is not a text field` };
      }
      if (submit) this.press("Enter"); // once: this used to send Enter twice to pages that don't cancel it
      await settle();
      return { ok: true, at, value: this.secret(el) ? "[hidden]" : clip(this.value(el) ?? "", 200) };
    }
    return { ok: false, error: "unknown action " + kind };
  }
}

const KEYCODE = {
  Enter: 13, Tab: 9, Escape: 27, Backspace: 8, Delete: 46, " ": 32, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39,
  Home: 36, End: 35, PageUp: 33, PageDown: 34, F5: 116,
};
const MODCODE = { Control: 17, Shift: 16, Alt: 18, Meta: 224 };
