// Folio Pages, native (2026-12-01): the site-style compiler. It runs inside a short-lived windowless browser that
// FolioPages.sys.mjs opens in the main process and closes again, with less.js, mcu.js and folio-palette.js loaded first.
// This is the old add-on background page's compile logic (pages/background.js), moved here with no extension APIs.
// Everything it returns is a JSON string, so nothing from this window is kept alive after it is closed.
(() => {
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const hex = a => "#" + a.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, t) => hex(rgb(a).map((x, i) => x + (rgb(b)[i] - x) * t));
  function hsl(h, s, l) {
    const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return hex([f(0) * 255, f(8) * 255, f(4) * 255]);
  }
  // Catppuccin's flavor made from the wallpaper palette.
  function flavor(p) {
    const base = p.surface, text = mix(p.on_surface, "#ffffff", 0.4);
    const n = t => mix(base, text, t);
    const hue = { rosewater: 10, flamingo: 0, pink: 320, red: 355, maroon: 350, peach: 25, yellow: 45, green: 125, teal: 170, sky: 195, sapphire: 205, blue: 215, lavender: 250 };
    const c = { mauve: mix(p.primary, base, 0.28) };
    for (const [k, h] of Object.entries(hue)) c[k] = hsl(h, 0.36, 0.58);
    Object.assign(c, {
      text, subtext1: n(0.82), subtext0: n(0.70), overlay2: n(0.55), overlay1: n(0.46), overlay0: n(0.38),
      surface2: n(0.24), surface1: n(0.16), surface0: n(0.09), base, mantle: mix(base, "#000000", 0.25), crust: mix(base, "#000000", 0.45),
    });
    return c;
  }
  function stdLib(src, c) {
    const body = Object.entries(c).map(([k, v]) => `@${k}: ${v};`).join(" ");
    src = src.replace("@catppuccin: {", `@catppuccin: {\n  @matugen: { ${body} };`);
    const mocha = src.match(/@catppuccin-filters: \{[\s\S]*?\n  @mocha: (\{[^\n]*\})/)[1];
    return src.replace("@catppuccin-filters: {", `@catppuccin-filters: {\n  @matugen: ${mocha};`);
  }
  function defaults(header) {
    const out = { lightFlavor: "matugen", darkFlavor: "matugen", accentColor: "mauve" };
    for (const m of header.matchAll(/^@var\s+(\w+)\s+(\w+)\s+"[^"]*"\s+(.+)$/gm)) {
      const [, type, name, rest] = m;
      if (name in out) continue;
      if (type === "select") {
        const opts = [...rest.matchAll(/"([^":]*):[^"]*?(\*?)"/g)];
        const pick = opts.find(o => o[2]) || opts[0]; if (pick) out[name] = pick[1];
      } else if (type === "checkbox") out[name] = rest.trim().split(/\s+/).pop();
      else { const q = rest.match(/"([^"]*)"\s*$/); if (q) out[name] = `"${q[1]}"`; else out[name] = rest.trim(); }
    }
    return Object.entries(out).map(([k, v]) => `@${k}: ${v};`).join("\n");
  }
  // @-moz-document blocks -> { matchers, css }
  function unwrap(css) {
    const out = []; let i = 0;
    while ((i = css.indexOf("@-moz-document", i)) !== -1) {
      const open = css.indexOf("{", i); let depth = 1, j = open + 1;
      while (depth && j < css.length) { const ch = css[j++]; if (ch === "{") depth++; else if (ch === "}") depth--; }
      const head = css.slice(i + 14, open), body = css.slice(open + 1, j - 1);
      const matchers = [...head.matchAll(/(domain|url-prefix|url|regexp)\(\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*\)/g)]
        .map(m => ({ t: m[1], v: m[2].slice(1, -1).replace(/\\([\s\S])/g, "$1") }));
      out.push({ matchers, css: body }); i = j;
    }
    return out;
  }

  window.__folio = {
    // Folio's palette ({accent, sidebarBg}) -> Material-style roles, as JSON.
    roles: colors => JSON.stringify(FolioPal.roles(colors)),
    // One site's userstyle for palette p (roles JSON). Returns JSON [{matchers, css}]; [] when it fails.
    async site(pJson, stdSrc, mwSrc, src) {
      try {
        const p = JSON.parse(pJson);
        const std = stdLib(stdSrc, flavor(p));
        const header = src.match(/==UserStyle==([\s\S]*?)==\/UserStyle==/)[1];
        src = src.replace(/@import\s+"https:\/\/userstyles\.catppuccin\.com\/lib\/std\/v1\.less";?/, '@import (reference) "std-lib";');
        src = src.replace(/@import\s+"https:\/\/userstyles\.catppuccin\.com\/lib\/mediawiki\/v1\.less";?/, '@import "mw-lib";');
        class FM extends less.AbstractFileManager {
          supports(f) { return f === "std-lib" || f === "mw-lib"; }
          supportsSync() { return false; }
          loadFile(f) { return Promise.resolve({ filename: f, contents: f === "std-lib" ? std : mwSrc }); }
        }
        const plugins = [{ install(_, pm) { pm.addFileManager(new FM()); } }];
        const res = await less.render(defaults(header) + "\n" + src, { filename: "site.less", plugins });
        return JSON.stringify(unwrap(res.css));
      } catch (e) { return "[]"; }
    },
    // ChatGPT has its own theme engine: its native variable block from accent / surface / ink.
    chatgpt(pJson, recipeJson) {
      const p = JSON.parse(pJson), GPT = JSON.parse(recipeJson);
      const R = { A: rgb(p.primary), S: rgb(p.surface), I: rgb(p.on_surface), W: [255, 255, 255], K: [0, 0, 0] };
      const col = c => {
        let v = c.r ? R[c.r] : R[c.m[0]].map((x, i) => x + (R[c.m[1]][i] - x) * c.t);
        v = v.map(x => Math.max(0, Math.min(255, Math.round(x))));
        return "a" in c ? `rgba(${v[0]}, ${v[1]}, ${v[2]}, ${c.a})` : hex(v);
      };
      const body = GPT.map(g => `${g.v}:${g.t.replace(/\x01(\d+)\x02/g, (_, i) => col(g.c[+i]))};`).join("");
      return `html[data-theme="dark"]{--codex-base-accent:${p.primary};--codex-base-ink:${p.on_surface};--codex-base-surface:${p.surface};${body}}`;
    },
    // The wallpaper as a JPEG data URL, at most 1920 px wide (what the WhatsApp skin paints behind the app).
    async image(bytes) {
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }));
      const k = Math.min(1, 1920 / bmp.width), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      cv.getContext("2d").drawImage(bmp, 0, 0, w, h);
      return cv.toDataURL("image/jpeg", 0.86);
    },
  };
})();
