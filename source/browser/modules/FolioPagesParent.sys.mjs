/* Folio Pages actor, main-process half: answers each page's questions from FolioPages.sys.mjs. */
const { FolioPages } = ChromeUtils.importESModule("resource:///modules/FolioPages.sys.mjs");

export class FolioPagesParent extends JSWindowActorParent {
  actorCreated() { FolioPages.track(this); }
  didDestroy() { FolioPages.untrack(this); }
  receiveMessage(msg) {
    switch (msg.name) {
      case "Pages:Init": return FolioPages.initFor(msg.data.href);
      case "Pages:Fetch": return FolioPages.fetchBytes(msg.data.url);
    }
    return undefined;
  }
}
