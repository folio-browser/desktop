/* Folio typing sounds, the page half (2026-11-27, Sammy: "keyboard sounds like Opera GX", off by default).
   Tells the browser WHAT KIND of key was pressed (letter / space / enter / back, down or up) while typing in a text field,
   so it can play the matching sound. It never sends which key, never anything you type, and stays silent in password
   fields (nobody can count a password by ear). The sound itself is played by the browser window (folio-typing.js). */
const PREF = "folio.typing.enabled";

export class FolioTypingChild extends JSWindowActorChild {
  handleEvent(e) {
    if (e.type !== "keydown" && e.type !== "keyup") return;
    if (!Services.prefs.getBoolPref(PREF, false)) return;
    if (e.repeat || e.ctrlKey || e.metaKey || (e.altKey && e.key.length === 1)) return; // held keys and shortcuts: silent
    if (!FolioTypingChild.#typingField(e.composedTarget || e.target)) return;
    let kind;
    if (e.key === "Backspace" || e.key === "Delete") kind = "back";
    else if (e.key === "Enter") kind = "enter";
    else if (e.key === " ") kind = "space";
    else if (e.key.length === 1) kind = "key";
    else return; // Shift, arrows, Tab...: no sound
    this.sendAsyncMessage("Folio:Type", { kind, up: e.type === "keyup" });
  }

  // Anything editable at all (password fields included): Ctrl+Shift+Z there is Redo.
  static #editing(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.isContentEditable || el.ownerDocument?.designMode === "on") return true;
    return ["input", "textarea", "select"].includes(el.localName);
  }

  // A place where you type text, and not a password.
  static #typingField(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.isContentEditable || el.ownerDocument?.designMode === "on") return true;
    const tag = el.localName;
    if (tag === "textarea") return true;
    if (tag !== "input") return false;
    const type = (el.getAttribute("type") || "text").toLowerCase();
    if (type === "password") return false;
    return ["text", "search", "email", "url", "tel", "number", ""].includes(type);
  }
}
