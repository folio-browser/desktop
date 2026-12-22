/* Folio: See-through window, the page half. A window actor: lives in each web page's process, asks nothing of any add-on.
   With folio.seethrough on, big opaque page backgrounds are made transparent so the window's glass shows through
   (idea from the Transparent Zen add-on, MIT: github.com/frostybiscuit/transparent-zen; this is our own small version).
   Inline !important styles are used because they beat every site rule and Dark Reader's. */
const PREF = "folio.seethrough.active"; // effective state (OS can blur AND the user wants it), set by folio-seethrough.js
const SKIP_HOSTS = ["web.whatsapp.com"]; // themed by the built-in site skin

export class FolioSeeThroughChild extends JSWindowActorChild {
  #on = false;
  #timer = 0;
  #obs = null;
  // Base-color sweep: one full pass per page, then only what the page adds (2026-12-16: re-walking 4000 elements on
  // every mutation cost Beta 3 ~45 MB and +11% CPU on busy pages vs Dec 4).
  #swept = false;
  #hasBase = false; // only pages with a page color to clear collect added nodes at all
  #cleared = 0;
  #added = new Set();
  #overflow = false;
  #lightSheet = false;

  handleEvent(event) {
    if (event.type === "fullscreenchange") { this.#unclearFullscreen(); return; }
    if (event.type === "DOMContentLoaded" || event.type === "pageshow") this.#sync();
  }

  // The browser sends this when the setting changes (pref observers do not reach web-content processes).
  receiveMessage(msg) {
    if (msg.name === "Folio:SeeThrough") this.#sync();
  }

  didDestroy() {
    this.#stop();
  }

  #eligible() {
    const doc = this.document;
    if (!doc || !doc.documentElement || !(doc.contentType === "text/html" || doc.contentType === "text/plain" || doc.contentType === "application/xhtml+xml")) return false;
    try { if (SKIP_HOSTS.includes(doc.location.hostname)) return false; } catch (e) { return false; }
    return true;
  }

  #sync() {
    const want = Services.prefs.getBoolPref(PREF, false) && this.#eligible();
    if (want === this.#on) { if (want) this.#queue(); return; }
    this.#on = want;
    if (want) {
      this.#scan();
      const win = this.contentWindow;
      this.#obs = new win.MutationObserver(list => {
        for (const m of list) {
          if (this.#overflow || !this.#hasBase) break;
          // A class/style change can repaint an element (Gmail swaps classes on scroll): re-check it like a new one.
          if (m.type === "attributes" && m.target.nodeType === 1 && !m.target.hasAttribute("data-folio-see")) this.#added.add(m.target);
          for (const n of m.addedNodes) {
            if (n.nodeType === 1) this.#added.add(n);
            // Busy pages add hundreds of nodes a second: keep the first 300, never fall back to a full 4000-element pass.
            if (this.#added.size >= 300) { this.#overflow = true; break; }
          }
        }
        // A few new elements (infinite scroll: Pinterest, feeds) are cleared NOW: the observer runs before the next
        // paint, so their own dark fill never reaches the screen (2026-12-16, Sammy: Pinterest flashed dark, then glass,
        // while scrolling; the 400 ms wait showed it). Big bursts still wait and are batched.
        if (!this.#overflow && this.#hasBase && this.#added.size && this.#added.size <= 40) {
          if (this.#timer) { this.contentWindow.clearTimeout(this.#timer); this.#timer = 0; }
          this.#scan();
          return;
        }
        this.#queue();
      });
      this.#obs.observe(this.document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
    } else {
      this.#stop();
      this.#restore();
    }
  }

  #stop() {
    if (this.#obs) { this.#obs.disconnect(); this.#obs = null; }
    if (this.#timer) { this.contentWindow?.clearTimeout(this.#timer); this.#timer = 0; }
  }

  #queue() {
    if (this.#timer || !this.contentWindow) return;
    this.#timer = this.contentWindow.setTimeout(() => { this.#timer = 0; this.#scan(); }, 400);
  }

  static #clear(el) {
    el.style.setProperty("background-color", "transparent", "important");
    el.style.setProperty("background-image", "none", "important");
    // A page's own frosted glass (backdrop-filter) over a cleared box tries to blur the desktop through the window and
    // flickers (2026-12-16, Sammy: Folio stats cards). Folio's glass already does that job. #restore puts it back.
    try { if (el.ownerDocument.defaultView.getComputedStyle(el).backdropFilter !== "none") el.style.setProperty("backdrop-filter", "none", "important"); } catch (e) {}
  }

  #big(el, win) {
    const r = el.getBoundingClientRect();
    return r.width >= win.innerWidth * 0.7 && r.height >= win.innerHeight * 0.55 && r.bottom > 0 && r.right > 0;
  }

  // Does the page's text read on dark glass? Sites without a dark mode keep dark text even when asked for dark; clearing
  // their background left dark text on dark glass (2026-11-26, Sammy: "the site is barely readable in Folio").
  // Majority vote over up to 40 visible text elements: light text (luminance > 0.45) = the page went dark = clear it.
  #readsDark() {
    const doc = this.document, win = this.contentWindow;
    const els = doc.querySelectorAll("p, li, h1, h2, h3, a, span, td, label");
    let light = 0, dark = 0, n = 0;
    for (const el of els) {
      if (n >= 40) break;
      if (!el.firstChild || el.firstChild.nodeType !== 3 || !el.textContent.trim()) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > win.innerHeight * 2) continue;
      n++;
      if (FolioSeeThroughChild.#lum(win.getComputedStyle(el)?.color) > 0.45) light++; else dark++;
    }
    if (n < 3) return FolioSeeThroughChild.#lum(win.getComputedStyle(doc.body)?.color) > 0.45; // too little text: the body's color decides
    return light >= dark;
  }

  // Our own style edits must not wake our own observer: on a light page with no background that re-scanned forever,
  // every 400 ms per page, extension background pages included (found 2026-12-03 with the profiler).
  #scan() {
    try { this.#rescan(); } finally { this.#obs?.takeRecords(); }
  }
  // A page can turn dark AFTER its first paint (2026-12-16, Sammy: a restored Google tab read light, then Google switched
  // to its dark theme when Folio set the tab's color scheme, and nothing re-checked: dark boxes until a refresh).
  // Re-check a few times, and whenever the page's color scheme changes.
  #rechecks = 0;
  #recheckLater() {
    const win = this.contentWindow;
    if (!win) return;
    if (!this.#mq) {
      try {
        this.#mq = win.matchMedia("(prefers-color-scheme: dark)");
        this.#mq.addEventListener("change", () => { this.#rechecks = 0; this.#recheckLater(); });
      } catch (e) {}
    }
    if (this.#rechecks >= 4) return;
    const wait = [400, 1200, 2500, 5000][this.#rechecks++];
    win.setTimeout(() => { try { if (this.#on) this.#scan(); } catch (e) {} }, wait);
  }
  #mq = null;
  #rescan() {
    if (!this.#on) return;
    const doc = this.document, win = this.contentWindow;
    if (!doc || !win || !doc.body) return;
    // Light-only site: keep its own background. But a page that paints NO background at all (extension welcome pages, plain
    // text, bare HTML) only looked white because the canvas was white; with a transparent browser that canvas is clear,
    // so its dark text sat on dark glass (2026-12-01, Sammy: Proton VPN welcome page "black and not clear"). Give those a
    // light backdrop.
    if (!this.#readsDark()) { this.#restore(); this.#ensureBackdrop(); this.#recheckLater(); return; }
    this.#dropBackdrop();
    // The site's own background color, read once before we clear it (2026-12-15, Sammy: Google under glass had dark
    // islands: header, AI Overview, image cards painted in the page color). Every box in THAT color is background too.
    const html = doc.documentElement;
    if (!html.hasAttribute("data-folio-base")) {
      let base = "";
      for (const el of [html, doc.body, ...doc.body.children]) {
        const c = win.getComputedStyle(el).backgroundColor;
        if (FolioSeeThroughChild.#alpha(c) > 0.9) { base = c; break; }
      }
      html.setAttribute("data-folio-base", base);
    }
    const base = FolioSeeThroughChild.#rgb(html.getAttribute("data-folio-base"));
    this.#hasBase = !!base;
    FolioSeeThroughChild.#clear(doc.documentElement);
    FolioSeeThroughChild.#clear(doc.body);
    let level = [doc.body], n = 0;
    for (let depth = 0; depth < 5 && level.length && n < 500; depth++) {
      const next = [];
      for (const parent of level) {
        for (const el of parent.children) {
          if (++n > 500) break;
          const cs = win.getComputedStyle(el);
          if (cs.display === "none") continue;
          if (!el.hasAttribute("data-folio-see") && cs.position !== "fixed" && this.#big(el, win) && !FolioSeeThroughChild.#isPlayer(el)) {
            const m = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor);
            const parts = m ? m[1].split(",") : [];
            const alpha = m ? (parts.length > 3 ? parseFloat(parts[3]) : 1) : 0;
            // Only opaque fills (2026-12-16): a translucent surface is already glass; clearing just the TALL ones made the
            // same cards look different down one page (Folio's own changelog).
            if (alpha >= 0.5) { el.setAttribute("data-folio-see", ""); FolioSeeThroughChild.#clear(el); }
          }
          next.push(el);
        }
      }
      level = next;
    }
    if (base) {
      if (!this.#swept) { this.#clearBaseColored(base, [doc.body], 4000); this.#swept = true; }
      // The 60-box limit is per batch, not per page: endless feeds (Pinterest) left new tiles dark after ~60 (2026-12-16).
      else if (this.#added.size) { this.#cleared = 0; this.#clearBaseColored(base, [...this.#added].filter(e => e.isConnected), 200); }
    }
    this.#added.clear();
    this.#overflow = false;
    // (Light-mode frosted page controls were tried and removed 2026-11-26: sites theme their own search bars and
    // buttons through their own settings; Folio leaves them alone. #restoreLight still clears any leftovers.)
    this.#restoreLight();
  }

  // Any box (any depth, up to 4000 elements) painted in the site's base color, or within a hair of it: clear. If it is
  // fixed or sticky (headers, toolbars), content scrolls under it, so it gets frosted glass instead of clear.
  #clearBaseColored(base, roots, cap) {
    const doc = this.document, win = this.contentWindow, C = FolioSeeThroughChild;
    let n = 0;
    for (const root of roots) {
    const w = doc.createTreeWalker(root, 1);
    for (let el = root === doc.body ? w.nextNode() : root; el && n < cap; el = w.nextNode(), n++) {
      if (el.hasAttribute("data-folio-see")) continue;
      const cs = win.getComputedStyle(el);
      const a = C.#alpha(cs.backgroundColor);
      if (a < 0.5) continue;
      const c = C.#rgb(cs.backgroundColor);
      // 30, not 18 (2026-12-16): site themes paint panels a hair off the page color (Gmail rgb 18,23,31 on 17,17,17 = 21 off).
      if (!c || Math.abs(c[0] - base[0]) + Math.abs(c[1] - base[1]) + Math.abs(c[2] - base[2]) > 30) continue;
      const r = el.getBoundingClientRect();
      // Only blocks big enough to read as "a dark patch" (headers, result columns, AI Overview, image cards): every cleared
      // box costs compositor memory, so small ones keep their color (2026-12-16: clearing everything cost ~37 MB / 8 tabs).
      // Full-width bars are page background too, however thin (2026-12-16: a dark line under Google's tabs).
      const wideBar = r.width >= win.innerWidth * 0.6 && r.height >= 2;
      if (!wideBar && (r.width < 160 || r.height < 60)) continue;
      if (++this.#cleared > 60) return;
      // A site's own picture (Gmail's theme image, hero photos) is never removed: only flat page-colored fills are.
      if (cs.backgroundImage.includes("url(")) continue;
      if (C.#isPlayer(el)) continue;
      // A site's own glass (backdrop-filter) is left as the site made it (2026-12-16, Sammy: Folio's changelog bar lost its blur).
      if (cs.backdropFilter && cs.backdropFilter !== "none") continue;
      el.setAttribute("data-folio-see", "");
      // A fixed layer the size of the window is the page's backdrop, not a header: frosting it covered everything behind
      // it (2026-12-16, Gmail's picture theme vanished under a dark blur). Clear it like any page background.
      const pageLayer = r.width >= win.innerWidth * 0.8 && r.height >= win.innerHeight * 0.8;
      if (!pageLayer && (cs.position === "fixed" || cs.position === "sticky")) {
        // No backdrop-filter: each blurred box became its own compositor layer, ~23 MB over 8 tabs (bench 2026-12-16).
        el.style.setProperty("background-color", `rgba(${base[0]}, ${base[1]}, ${base[2]}, 0.82)`, "important");
        el.style.setProperty("background-image", "none", "important");
      } else C.#clear(el);
      // Google draws its result-card borders as a box-shadow in the PAGE color: invisible on the solid page, a visible
      // outline around every result once the page is glass (2026-12-16). Drop shadows painted in the page color.
      const sh = cs.boxShadow;
      if (sh && sh !== "none") {
        const sc = C.#rgb(sh);
        if (sc && Math.abs(sc[0] - base[0]) + Math.abs(sc[1] - base[1]) + Math.abs(sc[2] - base[2]) <= 30) {
          el.style.setProperty("box-shadow", "none", "important");
        }
      }
    }
    }
  }
  // Video players keep their own (black) background: cleared, the letterbox bars around a video showed the wallpaper,
  // worst in fullscreen (2026-12-16, YouTube). Anything that holds a <video>, or is fullscreen, is left alone.
  static #isPlayer(el) {
    try {
      if (el.localName === "video" || el.matches?.(":fullscreen") || el.closest?.(":fullscreen")) return true;
      // Popups and dialogs keep their own background (2026-12-16, Sammy: Bing's and Google's sign-in popups turned to
      // glass and their text vanished into the page behind). Also a box INSIDE one, and the page-dimming backdrop.
      if (el.closest?.('dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"]')) return true;
      if (el.querySelector?.(':scope > dialog, :scope > [role="dialog"], :scope > [aria-modal="true"]')) return true;
      const v = el.querySelector?.("video");
      if (!v) return false;
      // Only the player itself (the video fills most of the box), not the page wrappers around it.
      const a = el.getBoundingClientRect(), b = v.getBoundingClientRect();
      return b.width * b.height >= 0.5 * a.width * a.height;
    } catch (e) { return false; }
  }
  static #rgb(c) {
    const m = /rgba?\(([^)]+)\)/.exec(c || "");
    return m ? m[1].split(",").slice(0, 3).map(x => parseFloat(x)) : null;
  }

  #ensureBackdrop() {
    const doc = this.document, win = this.contentWindow;
    const html = doc.documentElement, body = doc.body;
    const C = FolioSeeThroughChild;
    if (C.#alpha(win.getComputedStyle(html).backgroundColor) > 0.05 || C.#alpha(win.getComputedStyle(body).backgroundColor) > 0.05) return;
    html.setAttribute("data-folio-backdrop", "");
    html.style.setProperty("background-color", "rgb(250, 250, 252)", "important");
  }
  #dropBackdrop() {
    const html = this.document?.documentElement;
    if (!html?.hasAttribute("data-folio-backdrop")) return;
    html.removeAttribute("data-folio-backdrop");
    html.style.removeProperty("background-color");
  }

  // Light chosen (folio.seethrough.lightLook): the glass stays clear like dark, but search bars, text fields and solid
  // buttons become white frosted glass with dark text, so Light still looks like Light (2026-11-26).
  static #alpha(c) {
    const m = /rgba?\(([^)]+)\)/.exec(c || "");
    if (!m) return 0;
    const p = m[1].split(",").map(x => parseFloat(x));
    return p.length > 3 ? p[3] : 1;
  }
  static #lum(c) {
    const m = /rgba?\(([^)]+)\)/.exec(c || "");
    if (!m) return 0;
    const [r, g, b] = m[1].split(",").map(x => parseFloat(x) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  static #frost(el) {
    el.setAttribute("data-folio-lightctl", "");
    // Frosted, not paint: thin white + blur of what is behind + a bright hairline edge (2026-11-26, Sammy).
    el.style.setProperty("background-color", "rgba(255, 255, 255, 0.46)", "important");
    el.style.setProperty("backdrop-filter", "blur(18px) saturate(1.6)", "important");
    el.style.setProperty("box-shadow", "inset 0 1px 0 rgba(255, 255, 255, 0.35)", "important");
    el.style.setProperty("color", "#17141f", "important");
    el.style.setProperty("border-color", "rgba(255, 255, 255, 0.35)", "important");
  }
  #lightControls() {
    const doc = this.document, win = this.contentWindow;
    const light = Services.prefs.getBoolPref("folio.seethrough.lightLook", false);
    if (!light) { this.#restoreLight(); return; }
    // Pseudo-element fades (dark gradients drawn by ::before/::after inside a now-white pill) need a stylesheet.
    if (!this.#lightSheet) {
      this.#lightSheet = true;
      try {
        win.windowUtils.loadSheetUsingURIString("data:text/css," + encodeURIComponent(
          "[data-folio-lightctl]::before,[data-folio-lightctl]::after,[data-folio-lightctl] *::before,[data-folio-lightctl] *::after{background-image:none!important}"),
          Ci.nsIDOMWindowUtils.USER_SHEET);
      } catch (e) {}
    }
    const C = FolioSeeThroughChild;
    let n = 0;
    const fields = doc.querySelectorAll('input:not([type]), input[type=text], input[type=search], input[type=email], input[type=url], input[type=password], input[type=tel], input[type=number], textarea, [role=searchbox], [role=combobox][contenteditable]');
    for (const input of fields) {
      if (++n > 60) break;
      const r = input.getBoundingClientRect();
      if (r.width < 120 || r.height < 14) continue;
      // The visible pill: the field itself, or the nearest wrapper (up to 4 levels) that paints a background.
      let pill = null, el = input;
      for (let i = 0; i < 5 && el && el !== doc.body; i++, el = el.parentElement) {
        const cs = win.getComputedStyle(el);
        if (C.#alpha(cs.backgroundColor) > 0.15) {
          const er = el.getBoundingClientRect();
          if (er.height <= Math.max(r.height * 2.6, 72)) pill = el;
          break;
        }
      }
      if (pill && !pill.hasAttribute("data-folio-lightctl")) {
        C.#frost(pill);
        // Inside the pill: dark-theme fades (gradients) go, light icons and text turn dark.
        let k = 0;
        for (const d of pill.querySelectorAll("*")) {
          if (++k > 60) break;
          const ds = win.getComputedStyle(d);
          let touched = false;
          if (ds.backgroundImage.includes("gradient")) { d.style.setProperty("background-image", "none", "important"); touched = true; }
          if (C.#alpha(ds.backgroundColor) > 0.3 && C.#lum(ds.backgroundColor) < 0.4 && d.getBoundingClientRect().height < r.height * 1.5) {
            d.style.setProperty("background-color", "transparent", "important"); touched = true;
          }
          if (C.#lum(ds.color) > 0.55) { d.style.setProperty("color", "#3a3644", "important"); touched = true; }
          if (touched) d.setAttribute("data-folio-lightctl", "");
        }
      }
      if (!input.hasAttribute("data-folio-lightctl")) {
        input.setAttribute("data-folio-lightctl", "");
        if (!pill || pill !== input) input.style.setProperty("background-color", "transparent", "important");
        input.style.setProperty("color", "#17141f", "important");
        input.style.setProperty("caret-color", "#17141f", "important");
      }
    }
    n = 0;
    for (const b of doc.querySelectorAll("button, [role=button], input[type=submit], input[type=button]")) {
      if (++n > 300) break;
      if (b.hasAttribute("data-folio-lightctl")) continue;
      const r = b.getBoundingClientRect();
      if (r.height < 24 || r.height > 64 || r.width < 40) continue;
      const cs = win.getComputedStyle(b);
      if (C.#alpha(cs.backgroundColor) < 0.5 || C.#lum(cs.backgroundColor) > 0.6) continue; // clear or already light
      C.#frost(b);
    }
  }
  #restoreLight() {
    for (const el of this.document?.querySelectorAll("[data-folio-lightctl]") || []) {
      el.removeAttribute("data-folio-lightctl");
      for (const p of ["background-color", "background-image", "color", "border-color", "caret-color", "backdrop-filter", "box-shadow"]) el.style.removeProperty(p);
    }
  }

  #unclearFullscreen() {
    const doc = this.document, fs = doc?.fullscreenElement;
    if (!fs) return;
    for (const el of [fs, ...fs.querySelectorAll("[data-folio-see]")]) {
      if (!el.hasAttribute?.("data-folio-see")) continue;
      el.removeAttribute("data-folio-see");
      for (const p of ["background-color", "background-image", "backdrop-filter", "box-shadow"]) el.style.removeProperty(p);
    }
    // Walk up too: the page behind a fullscreen player must not show through its letterbox either.
    for (let e = fs.parentElement; e; e = e.parentElement) {
      if (e.hasAttribute("data-folio-see")) { e.removeAttribute("data-folio-see"); for (const p of ["background-color", "background-image", "backdrop-filter"]) e.style.removeProperty(p); }
    }
  }

  #restore() {
    this.#swept = false;
    this.#cleared = 0;
    const doc = this.document;
    if (!doc) return;
    this.#restoreLight();
    this.#dropBackdrop();
    doc.documentElement?.removeAttribute("data-folio-base");
    for (const el of doc.querySelectorAll("[data-folio-see]")) {
      el.removeAttribute("data-folio-see");
      el.style.removeProperty("backdrop-filter");
      el.style.removeProperty("background-color");
      el.style.removeProperty("background-image");
      el.style.removeProperty("box-shadow");
    }
    for (const el of [doc.documentElement, doc.body]) {
      if (!el) continue;
      el.style.removeProperty("background-color");
      el.style.removeProperty("background-image");
    }
  }
}
