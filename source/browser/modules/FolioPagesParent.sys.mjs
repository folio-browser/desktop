/* Folio Pages actor, main-process half: answers each page's questions from FolioPages.sys.mjs. */
const { FolioMods } = ChromeUtils.importESModule("resource:///modules/FolioMods.sys.mjs");
const { FolioPages } = ChromeUtils.importESModule("resource:///modules/FolioPages.sys.mjs");

export class FolioPagesParent extends JSWindowActorParent {
  actorCreated() { FolioPages.track(this); }
  didDestroy() { FolioPages.untrack(this); }
  // A mod that is a whole look (replaces) takes the place of Folio's own theme for that site; any other mod goes on top.
  async #init(href) {
    const mod = await FolioMods.forPage(href);
    const base = mod?.replaces ? { mode: "off" } : await FolioPages.initFor(href);
    return mod ? { ...base, mod: mod.css } : base;
  }
  receiveMessage(msg) {
    switch (msg.name) {
      case "Pages:Init": return this.#init(msg.data.href);
      case "Pages:Fetch": return FolioPages.fetchBytes(msg.data.url);
    }
    return undefined;
  }
}
