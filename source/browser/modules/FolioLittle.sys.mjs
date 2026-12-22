/* Little Folio (0.5.2b, planned with Sammy 2026-12-16 as a "link inbox", better than Little Arc / Little Zen): a link from another
 * app opens in ONE small window. More links become more cards in it, not more windows. Each card is a real tab of that window, so
 * blocking, passwords, sign-ins and right-click all work. Per link: Keep (moves into the space Folio suggests, no reload),
 * Later (Archived tabs) or close. The space: a route wins, then the space this site was kept in last time, then the one you are in.
 * This module opens the window; folio-little.js is the window's own part.
 * Prefs: folio.routes.external = "little" (default) | "" (the space you're in) | a space id; folio.little.learned = {host: space}. */
const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AppConstants: "resource://gre/modules/AppConstants.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
});
const PREF = "folio.routes.external", LEARNED = "folio.little.learned";

export const FolioLittle = {
  win: null,
  pending: [], // cards for the window that is still opening

  /** Should this link from another app open small? */
  wants(uri) { return Services.prefs.getStringPref(PREF, "") === "little" && (uri.schemeIs("http") || uri.schemeIs("https")); },

  open(url, { opener = lazy.BrowserWindowTracker.getTopWindow({ private: false }), principal = null, userContextId = 0 } = {}) {
    const card = { url, principal: principal || Services.scriptSecurityManager.createNullPrincipal({ userContextId }), userContextId };
    const w = this.win;
    if (w && !w.closed) {
      if (w.FolioLittleWindow?.ready) w.FolioLittleWindow.add(card); else this.pending.push(card);
      return w;
    }
    const bag = Cc["@mozilla.org/hash-property-bag;1"].createInstance(Ci.nsIWritablePropertyBag2);
    bag.setPropertyAsBool("fromExternal", true);
    bag.setPropertyAsBool("folio-little", true);
    // A tiling desktop floats a window that belongs to another one; elsewhere it stands alone (Windows hides owned windows with their owner)
    const float = lazy.AppConstants.platform === "linux" && opener.document.documentElement.hasAttribute("folio-tiling") ? ",dependent" : "";
    this.pending = [];
    this.win = opener.openDialog("chrome://browser/content/browser.xhtml", "_blank", "all,dialog=no,centerscreen,width=980,height=740" + float,
      url, bag, null, null, null, userContextId || null, null, null, card.principal);
    return this.win;
  },

  learned() { try { return JSON.parse(Services.prefs.getStringPref(LEARNED, "{}")) || {}; } catch (e) { return {}; } },
  learn(host, space) {
    if (!host) return;
    const m = this.learned();
    delete m[host]; m[host] = space; // newest last
    const all = Object.entries(m);
    Services.prefs.setStringPref(LEARNED, JSON.stringify(Object.fromEntries(all.slice(-200))));
  },
  hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; } },
  /** The space this link belongs to, asked of the big window. */
  spaceFor(url, main) {
    const spaces = main.FolioSidebar.spaces(), has = id => spaces.find(s => s.id === id);
    return has(main.FolioRouting?.routeFor(url)?.space) || has(this.learned()[this.hostOf(url)]) || has(main.FolioSidebar.currentSpaceId()) || spaces[0];
  },
};
