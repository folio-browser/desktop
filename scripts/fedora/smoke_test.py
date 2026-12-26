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
        return {present: true, visible: r.width > 0 && r.height > 0 && s.display !== 'none',
                width: Math.round(r.width), height: Math.round(r.height)};
        """
    )

    results["spaces"] = client.execute_script(
        """
        const el = document.getElementById('folio-spaces');
        if (!el) return {present: false};
        return {present: true, count: el.querySelectorAll('button').length,
                visible: el.getBoundingClientRect().height > 0};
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

    checks = {
        "startup": results.get("windowAlive", False),
        "tabs": results.get("tabs", {}).get("after", 0) > results.get("tabs", {}).get("before", 0),
        "settings": results.get("settings", {}).get("url") == "about:folio"
        and results.get("settings", {}).get("hasFolio", False),
        "sidebar": results.get("sidebar", {}).get("visible", False),
        "spaces": results.get("spaces", {}).get("present", False)
        and results.get("spaces", {}).get("count", 0) > 0,
        "webgl": results.get("webgl", {}).get("available", False),
        "gpu": results.get("webgl", {}).get("available", False)
        and not results.get("gpu", {}).get("webrenderSoftware", True)
        and (
            "nvidia" in str(results.get("webgl", {}).get("renderer", "")).lower()
            or "angle" in str(results.get("webgl", {}).get("renderer", "")).lower()
        ),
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
