// Folio Pages, native: the Dark Reader half of the old pages/content.js. Runs inside the page sandbox (FolioPagesChild.sys.mjs)
// right after lib/darkreader.js. Globals set by the actor: __roles (palette roles), __fetchBytes(url, cb) (the browser fetches
// cross-origin stylesheets for Dark Reader; the page's own fetch would hit CORS).
(() => {
  DarkReader.setFetchMethod(url => new Promise((res, rej) => __fetchBytes(url, r => {
    if (!r || r.error) { rej(new Error((r && r.error) || "no reply for " + url)); return; }
    const bytes = Uint8Array.from(atob(r.b64), c => c.charCodeAt(0));
    res(new Response(bytes, { status: r.status, headers: { "content-type": r.type } }));
  })));
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => "#" + rgb(a).map((x, i) => Math.round(x + (rgb(b)[i] - x) * t).toString(16).padStart(2, "0")).join("");
  const p = __roles;
  const bg = p.surface, fg = p.on_surface, acc = p.primary;
  const text = mix(fg, "#ffffff", 0.4), link = mix(acc, "#ffffff", 0.3), sel = mix(bg, acc, 0.3);
  DarkReader.enable({
    mode: 1, brightness: 100, contrast: 100, sepia: 0, grayscale: 0,
    darkSchemeBackgroundColor: bg, darkSchemeTextColor: text,
    scrollbarColor: "auto", selectionColor: "auto", styleSystemControls: true,
  }, { css: `
      ::selection { background: ${sel} !important; color: ${mix(text, "#ffffff", 0.3)} !important; }
      :root { accent-color: ${acc}; caret-color: ${acc}; }
      a:link, a:visited { color: ${link} !important; }
      *:focus-visible { outline-color: ${acc} !important; }`,
    invert: [], ignoreInlineStyle: [], ignoreImageAnalysis: [] });
  this.__disable = () => { try { DarkReader.disable(); } catch (e) {} };
})();
