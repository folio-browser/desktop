/* Folio typing sounds, the browser half: hands the page's "a key of this kind" to the window that shows the page,
   which plays the sound (folio-typing.js, FolioTyping.play). Only { kind, up } ever arrives here. */
const KINDS = new Set(["key", "space", "enter", "back"]);

export class FolioTypingParent extends JSWindowActorParent {
  receiveMessage(msg) {
    if (msg.name === "Folio:ReopenTab") {
      // At most once a second, whatever a page sends.
      const now = Date.now();
      if (now - (FolioTypingParent.lastReopen || 0) < 1000) return;
      FolioTypingParent.lastReopen = now;
      const win = this.browsingContext?.topChromeWindow;
      try { win?.SessionWindowUI?.undoCloseTab(win); } catch (e) {}
      return;
    }
    if (msg.name !== "Folio:Type") return;
    const { kind, up } = msg.data || {};
    if (!KINDS.has(kind)) return;
    this.browsingContext?.topChromeWindow?.FolioTyping?.play(kind, !!up);
  }
}
