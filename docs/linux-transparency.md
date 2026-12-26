# Linux transparency / see-through window

## Symptom
On GNOME Wayland (and other compositors without blur-behind), Folio could render as a fully/partially transparent window, exposing the desktop/apps behind the sidebar and page area.

## Root cause
- `pref("folio.seethrough", true)` was enabled by default on non-Windows builds.
- `source/browser/components/folio-settings/content/folio-seethrough.js` treated all non-Windows platforms as blur-capable (`osBlurOk()` returned `true`), so it activated `folio.seethrough.active` and set `browser.tabs.allow_transparent_browser=true`.
- Folio CSS makes the window/chrome/page containers transparent when `:root[folio-seethrough]` is present.

## Fix
- Default `folio.seethrough` to `false` on Linux (see-through remains an explicit opt-in).
- On Linux, only activate transparency when the desktop/compositor is known to support blur-behind (KDE/Plasma/Hyprland/Sway/River/Wayfire), or when `folio.seethrough.linux_force=true` is explicitly set.
- Keep `browser.tabs.allow_transparent_browser` managed by `folio-seethrough.js` only when see-through is actually active.

## Existing profiles
If an existing profile already has see-through enabled, set these prefs to `false` in `prefs.js` (or via about:config) and restart:
- `folio.seethrough`
- `folio.seethrough.active`
- `browser.tabs.allow_transparent_browser`

The Fedora RPM profile lives under `~/.local/share/folio-rpm/<profile>/prefs.js`.
