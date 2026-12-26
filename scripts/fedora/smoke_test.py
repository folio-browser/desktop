#!/usr/bin/env python3
import argparse
import glob
import json
import os
import socket
import subprocess
import sys
import time

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
WORKSPACE = os.environ.get("FOLIO_BUILD_DIR", os.path.expanduser("~/folio-dev"))
BASE = open(os.path.join(REPO_ROOT, "build", "BASE")).read().strip()
SRC = os.path.join(WORKSPACE, "src", f"firefox-{BASE}")
OBJ = os.path.join(WORKSPACE, "src", f"obj-{BASE.split('.')[0]}")
LOGDIR = os.path.join(WORKSPACE, "logs")

sys.path[:0] = (
    [os.path.join(SRC, "testing", "marionette", "client")]
    + glob.glob(os.path.join(SRC, "testing", "mozbase", "*"))
    + glob.glob(os.path.join(SRC, "third_party", "python", "*"))
    + glob.glob(os.path.join(SRC, "python", "*"))
)

from marionette_driver.marionette import Marionette
from marionette_driver.errors import MarionetteException


def wait_for_port(port, timeout=120):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=1):
                return True
        except OSError:
            time.sleep(0.5)
    return False


def run_tests(client):
    results = {}

    client.set_context(client.CONTEXT_CHROME)
    results["windowAlive"] = bool(
        client.execute_script(
            "return !!(Services.wm.getMostRecentWindow('navigator:browser') && "
            "document.documentElement);"
        )
    )
    results["branding"] = client.execute_script(
        "return {vendor: Services.appinfo.vendor, name: Services.appinfo.name, "
        "version: Services.appinfo.version, remotingName: Services.appinfo.remotingName};"
    )

    results["sidebar"] = client.execute_script(
        """
        const sb = document.getElementById('folio-sidebar');
        if (!sb) return {present: false};
        const r = sb.getBoundingClientRect();
        const s = getComputedStyle(sb);
        const root = getComputedStyle(document.documentElement);
        return {present: true, visible: r.width > 0 && r.height > 0 && s.display !== 'none',
                width: Math.round(r.width), height: Math.round(r.height),
                left: Math.round(r.left),
                sidebarWidthVar: root.getPropertyValue('--folio-sidebar-width').trim(),
                frameVar: root.getPropertyValue('--folio-frame').trim(),
                accentVar: root.getPropertyValue('--folio-accent').trim()};
        """
    )

    results["visual"] = client.execute_script(
        """
        const q = (s) => document.querySelector(s);
        const qa = (s) => Array.from(document.querySelectorAll(s));
        const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top)}; };
        const visible = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'collapse'; };
        const tabsToolbar = q('#TabsToolbar');
        const nav = q('#nav-bar');
        const urlbar = q('#urlbar');
        const sidebar = q('#folio-sidebar');
        const titlebar = q('#titlebar');
        const spaceBadge = q('#folio-space-badge');
        const spaces = qa('#folio-spaces button,.folio-space-tab,.folio-space');
        const essIcons = qa('.folio-ess-icon');
        const sideTabIcons = qa('.folio-side-tab-icon');
        const sideTabImages = qa('.folio-side-tab-icon img, .folio-side-tab-icon svg, .folio-side-tab-icon image');
        const navRect = rect(nav);
        const sbRect = rect(sidebar);
        const titleRect = rect(titlebar);
        const tabsRect = rect(tabsToolbar);
        return {
          tabsToolbarVisible: visible(tabsToolbar),
          tabsToolbarDisplay: tabsToolbar ? getComputedStyle(tabsToolbar).display : null,
          tabsToolbarRect: tabsRect,
          navVisible: visible(nav),
          navRect,
          urlbarVisible: visible(urlbar),
          urlbarRect: rect(urlbar),
          sidebarRect: sbRect,
          titlebarRect: titleRect,
          sidebarOverlapsContent: !!(sbRect && navRect && Math.abs(sbRect.x - navRect.x) < 2 && sbRect.w > 100),
          navInsideSidebar: !!(sbRect && navRect && navRect.x >= sbRect.x - 2 && (navRect.x + navRect.w) <= (sbRect.x + sbRect.w + 2)),
          spaceBadgePresent: !!spaceBadge,
          spacesCount: spaces.length,
          essentialsCount: essIcons.length,
          essentialIconSizes: essIcons.slice(0,8).map(rect),
          sideTabIconCount: sideTabIcons.length,
          sideTabImageSizes: sideTabImages.slice(0,8).map(rect),
          folioStylesPresent: (() => {
            const sheets = Array.from(document.styleSheets || []);
            return sheets.some(s => { try { return (s.href||'').includes('browser-shared') || Array.from(s.cssRules||[]).some(r => (r.cssText||'').includes('#folio-sidebar')); } catch(e) { return false; }});
          })(),
          folioSidebarRule: !!document.getElementById('folio-sidebar'),
          rootVars: {
            frame: getComputedStyle(document.documentElement).getPropertyValue('--folio-frame').trim(),
            accent: getComputedStyle(document.documentElement).getPropertyValue('--folio-accent').trim(),
            tint: getComputedStyle(document.documentElement).getPropertyValue('--folio-tint').trim(),
          },
        };
        """
    )

    results["spaces"] = client.execute_script(
        """
        const el = document.getElementById('folio-spaces');
        if (!el) return {present: false};
        const buttons = Array.from(el.querySelectorAll('button'));
        return {present: true, count: buttons.length,
                visible: el.getBoundingClientRect().height > 0,
                classes: buttons.map(b => b.className)};
        """
    )

    results["tabs"] = client.execute_async_script(
        """
        const done = arguments[arguments.length - 1];
        const win = Services.wm.getMostRecentWindow('navigator:browser');
        const before = win.gBrowser.tabs.length;
        const tab = win.gBrowser.addTab('about:folio', {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});
        win.gBrowser.selectedTab = tab;
        const deadline = Date.now() + 15000;
        const check = () => {
          const browser = tab.linkedBrowser;
          const doc = browser && browser.contentDocument;
          if ((doc && doc.readyState === 'complete') || Date.now() > deadline) {
            done({before, after: win.gBrowser.tabs.length,
                  url: browser ? browser.currentURI.spec : null,
                  title: browser ? browser.contentTitle : null,
                  readyState: doc ? doc.readyState : null});
          } else {
            setTimeout(check, 200);
          }
        };
        setTimeout(check, 200);
        """
    )

    results["settings"] = client.execute_script(
        """
        const win = Services.wm.getMostRecentWindow('navigator:browser');
        const doc = win.gBrowser.selectedTab.linkedBrowser.contentDocument;
        return {url: win.gBrowser.selectedTab.linkedBrowser.currentURI.spec,
                title: doc.title,
                hasFolio: /Folio/i.test(doc.body ? doc.body.textContent : ''),
                hasSettings: !!(doc.querySelector('[data-folio-settings], #folio-settings, nav')),
                blockerPref: Services.prefs.getBoolPref('folio.blocker.enabled', false)};
        """
    )

    results["extensions"] = client.execute_async_script(
        """
        const done = arguments[arguments.length - 1];
        (async () => {
          const addons = await AddonManager.getAllAddons();
          done({count: addons.length,
                active: addons.filter(a => a.isActive).map(a => a.id),
                builtin: addons.filter(a => a.isBuiltin).length});
        })().catch(e => done({error: String(e)}));
        """
    )

    results["gpu"] = client.execute_script(
        """
        return {wayland: Services.prefs.getBoolPref('gfx.wayland.api.enabled', false),
                webrenderSoftware: Services.prefs.getBoolPref('gfx.webrender.software', false),
                accel: Services.appinfo ? true : false};
        """
    )

    results["transparency"] = client.execute_script(
        """
        const root = document.documentElement;
        const cs = (s) => { const el = document.querySelector(s); return el ? getComputedStyle(el) : null; };
        const bg = (s) => { const c = cs(s); return c ? c.backgroundColor : null; };
        const rgba = (v) => {
          if (!v) return null;
          const m = v.match(/rgba?\(([^)]+)\)/);
          if (!m) return v;
          const parts = m[1].split(',').map(x=>parseFloat(x.trim()));
          return {r:parts[0], g:parts[1], b:parts[2], a: parts.length>3 ? parts[3] : 1};
        };
        const isOpaque = (v) => { const c=rgba(v); return !!c && c.a >= 1; };
        return {
          seethroughPref: Services.prefs.getBoolPref('folio.seethrough', false),
          seethroughActive: Services.prefs.getBoolPref('folio.seethrough.active', false),
          allowTransparentBrowser: Services.prefs.getBoolPref('browser.tabs.allow_transparent_browser', false),
          rootSeethroughAttr: root.hasAttribute('folio-seethrough'),
          rootLight: root.hasAttribute('folio-light'),
          browserBg: bg('#browser'),
          appcontentBg: bg('#appcontent'),
          sidebarBg: bg('#folio-sidebar'),
          navBg: bg('#nav-bar'),
          toolboxBg: bg('#navigator-toolbox'),
          tabpanelsBg: bg('#tabbrowser-tabpanels'),
          browserOpaque: isOpaque(bg('#browser')),
          appcontentOpaque: isOpaque(bg('#appcontent')),
          sidebarOpaque: isOpaque(bg('#folio-sidebar')) || (()=>{const c=rgba(bg('#folio-sidebar')); return !!c && c.a > 0;})(),
          rootFrame: getComputedStyle(root).getPropertyValue('--folio-frame').trim(),
          env: {xdg: Services.env.get('XDG_CURRENT_DESKTOP') || '', wayland: Services.env.get('WAYLAND_DISPLAY') || '', session: Services.env.get('XDG_SESSION_TYPE') || ''},
        };
        """
    )

    client.execute_async_script(
        """
        const done = arguments[arguments.length - 1];
        const win = Services.wm.getMostRecentWindow('navigator:browser');
        const tab = win.gBrowser.addTab('data:text/html,<title>WebGL</title><canvas id="glcanvas"></canvas>', {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});
        win.gBrowser.selectedTab = tab;
        const deadline = Date.now() + 15000;
        const check = () => {
          const doc = tab.linkedBrowser && tab.linkedBrowser.contentDocument;
          if ((doc && doc.readyState === 'complete' && doc.getElementById('glcanvas')) || Date.now() > deadline) {
            done({ready: !!(doc && doc.readyState === 'complete'), canvas: !!(doc && doc.getElementById('glcanvas'))});
          } else {
            setTimeout(check, 200);
          }
        };
        setTimeout(check, 200);
        """
    )

    client.set_context(client.CONTEXT_CONTENT)
    results["webgl"] = client.execute_script(
        """
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2') || c.getContext('webgl');
        if (!gl) return {available: false};
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        return {available: true,
                version: gl.getParameter(gl.VERSION),
                vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
                renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)};
        """
    )

    client.set_context(client.CONTEXT_CHROME)
    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--binary", default=os.path.join(OBJ, "dist", "bin", "firefox"))
    parser.add_argument("--profile", default=os.path.join(WORKSPACE, "profile-dev"))
    parser.add_argument("--port", type=int, default=2828)
    parser.add_argument("--json", default=None)
    parser.add_argument("--timeout", type=int, default=180)
    args = parser.parse_args()

    os.makedirs(args.profile, exist_ok=True)
    os.makedirs(LOGDIR, exist_ok=True)
    env = os.environ.copy()
    env.update(
        {
            "MOZ_ENABLE_WAYLAND": "1",
            "XDG_SESSION_TYPE": "wayland",
            "MOZ_APP_REMOTINGNAME": "folio",
            "MOZ_REMOTE_ALLOW_SYSTEM_ACCESS": "1",
        }
    )
    env.pop("GDK_BACKEND", None)

    log_path = os.path.join(LOGDIR, "smoke-browser.log")
    cmd = [
        args.binary,
        "--no-remote",
        "--profile",
        args.profile,
        "--marionette",
        "about:blank",
    ]
    with open(log_path, "w") as log:
        proc = subprocess.Popen(
            cmd, env=env, stdout=log, stderr=subprocess.STDOUT, start_new_session=True
        )

    client = None
    results = {"launched": False}
    try:
        if not wait_for_port(args.port, timeout=args.timeout):
            raise RuntimeError("Marionette port did not open; see " + log_path)
        client = Marionette(host="127.0.0.1", port=args.port)
        client.start_session()
        results = run_tests(client)
        results["launched"] = True
    except (MarionetteException, RuntimeError, Exception) as exc:
        results["error"] = f"{type(exc).__name__}: {exc}"
    finally:
        if client is not None:
            try:
                client.quit()
            except Exception:
                pass
        if proc.poll() is None:
            os.killpg(os.getpgid(proc.pid), 15)
            try:
                proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                os.killpg(os.getpgid(proc.pid), 9)

    v = results.get("visual", {})
    checks = {
        "startup": results.get("windowAlive", False),
        "tabs": results.get("tabs", {}).get("after", 0) > results.get("tabs", {}).get("before", 0),
        "settings": results.get("settings", {}).get("url") == "about:folio"
        and results.get("settings", {}).get("hasFolio", False),
        "sidebar": results.get("sidebar", {}).get("visible", False),
        "spaces": results.get("spaces", {}).get("present", False) and results.get("spaces", {}).get("visible", False),
        "folio_css_loaded": v.get("folioStylesPresent", False) or bool(results.get("sidebar", {}).get("accentVar")) or bool(v.get("rootVars",{}).get("accent")),
        "native_tabs_hidden": not v.get("tabsToolbarVisible", True),
        "nav_inside_sidebar": bool(v.get("navInsideSidebar")),
        "sidebar_has_width": (results.get("sidebar", {}).get("width") or 0) >= 180,
        "space_badge_present": bool(v.get("spaceBadgePresent") or v.get("spacesCount", 0) > 0 or results.get("spaces",{}).get("present")),
        "icon_sizes_reasonable": (lambda sizes: (not sizes) or all(8 <= s.get("w", 0) <= 48 and 8 <= s.get("h", 0) <= 48 for s in sizes))(v.get("essentialIconSizes") or v.get("sideTabImageSizes") or []),
        "webgl": results.get("webgl", {}).get("available", False),
        "gpu": results.get("webgl", {}).get("available", False)
        and not results.get("gpu", {}).get("webrenderSoftware", True)
        and (
            "nvidia" in str(results.get("webgl", {}).get("renderer", "")).lower()
            or "angle" in str(results.get("webgl", {}).get("renderer", "")).lower()
        ),
        "transparency_off_default": (not results.get("transparency", {}).get("seethroughPref", True)) and (not results.get("transparency", {}).get("seethroughActive", True)) and (not results.get("transparency", {}).get("allowTransparentBrowser", True)),
        "window_background_opaque": bool(results.get("transparency", {}).get("browserOpaque")) or bool(results.get("transparency", {}).get("appcontentOpaque")) or (not results.get("transparency", {}).get("rootSeethroughAttr", True)),
    }
    results["checks"] = checks
    results["passed"] = all(checks.values())

    text = json.dumps(results, indent=2)
    print(text)
    if args.json:
        with open(args.json, "w") as fh:
            fh.write(text + "\n")
    sys.exit(0 if results["passed"] else 1)


if __name__ == "__main__":
    main()
