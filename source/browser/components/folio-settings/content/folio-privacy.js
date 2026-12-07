/* Folio: privacy kill switches that have no settings toggle (they must stay off).
   An older profile can hold a user value that beats Folio's default (e.g. showSponsored=true was saved by Firefox
   before Folio existed), so these are written at every start. */
(() => {
  const FORCED = {
    "datareporting.healthreport.uploadEnabled": false,
    "datareporting.policy.dataSubmissionEnabled": false,
    "app.shield.optoutstudies.enabled": false,
    "browser.newtabpage.activity-stream.showSponsored": false,
    "browser.newtabpage.activity-stream.showSponsoredTopSites": false,
    "browser.urlbar.quicksuggest.enabled": false,
    "browser.urlbar.suggest.quicksuggest.sponsored": false,
    "browser.urlbar.suggest.quicksuggest.nonsponsored": false,
    "browser.urlbar.suggest.trending": false,
    "browser.safebrowsing.malware.enabled": false,
    "browser.safebrowsing.phishing.enabled": false,
    "browser.safebrowsing.downloads.enabled": false,
    "browser.safebrowsing.downloads.remote.enabled": false,
    "browser.tabs.crashReporting.sendReport": false,
  };
  const prefs = Services.prefs;
  for (const [name, value] of Object.entries(FORCED)) {
    try { if (prefs.getBoolPref(name, !value) !== value) prefs.setBoolPref(name, value); } catch (e) { /* pref missing in this build */ }
  }
})();


// ---- DRM, ask first (2026-11-27) ----
// With DRM off, Firefox's plugin downloader is blocked (firefox.js: media.gmp-manager.url = data:, updateEnabled = false):
// left on, it asked Mozilla's server for a plugin list on every profile. When DRM is turned on (Firefox's "Enable DRM" bar
// on Netflix and the like, or Settings > Privacy and security), the downloader gets Mozilla's real address back and fetches
// Google's Widevine (the only plugin left visible); turned off, it is blocked again. Idempotent, so every window may run it.
var FolioDRM = {
  URL: "https://aus5.mozilla.org/update/3/GMP/%VERSION%/%BUILD_ID%/%BUILD_TARGET%/%LOCALE%/%CHANNEL%/%OS_VERSION%/%DISTRIBUTION%/%DISTRIBUTION_VERSION%/update.xml",
  sync() {
    const P = Services.prefs;
    if (P.getBoolPref("media.eme.enabled", false)) {
      if (P.getStringPref("media.gmp-manager.url", "") !== FolioDRM.URL) P.setStringPref("media.gmp-manager.url", FolioDRM.URL);
      if (!P.getBoolPref("media.gmp-manager.updateEnabled", false)) P.setBoolPref("media.gmp-manager.updateEnabled", true);
    } else {
      if (P.prefHasUserValue("media.gmp-manager.url")) P.clearUserPref("media.gmp-manager.url");
      if (P.prefHasUserValue("media.gmp-manager.updateEnabled")) P.clearUserPref("media.gmp-manager.updateEnabled");
    }
  },
};
FolioDRM.sync();
Services.prefs.addObserver("media.eme.enabled", FolioDRM.sync);
window.addEventListener("unload", () => Services.prefs.removeObserver("media.eme.enabled", FolioDRM.sync));


// ---- Settings never wait for a clean quit (2026-11-27, Sammy: "I changed see-through, closed Folio, and it came back
// changed"). Firefox keeps pref changes in memory and writes prefs.js at shutdown; a quit that is cut short (a kill key,
// a crash, power loss) lost them. Any Folio setting change is now written to disk within a second (each window may
// trigger it; a second save is harmless).
{
  const FolioPrefSaver = window.FolioPrefSaver = {
    _t: 0,
    observe(subject, topic, name) {
      if (FolioPrefSaver._t) return;
      FolioPrefSaver._t = setTimeout(() => {
        FolioPrefSaver._t = 0;
        try { Services.prefs.savePrefFile(null); } catch (e) { /* shutting down: Firefox saves them itself */ }
      }, 800);
    },
  };
  for (const branch of ["folio.", "browser.startup.", "layout.css.prefers-color-scheme.", "media.eme.", "extensions.update.", "privacy.", "dom.security."]) {
    Services.prefs.addObserver(branch, FolioPrefSaver);
  }
  window.addEventListener("unload", () => {
    for (const branch of ["folio.", "browser.startup.", "layout.css.prefers-color-scheme.", "media.eme.", "extensions.update.", "privacy.", "dom.security."]) Services.prefs.removeObserver(branch, FolioPrefSaver);
    clearTimeout(FolioPrefSaver._t);
  }, { once: true });
}
