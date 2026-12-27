/* Folio: drag any UI item anytime, like Vivaldi.
 * Grab a button anywhere (top toolbar, sidebar, bookmarks bar, overflow menu), move it a few pixels:
 * it lifts and follows the pointer, a magenta line shows where it lands, the area it lands in glows.
 * Drop in an area to move it there; drop away from every area to remove it (with Undo).
 * Drag the address bar to the far window edge to move the whole toolbar there.
 * Uses Firefox's own layout API (CustomizableUI), so layouts are saved like any customization. */
(function () {
  const THRESHOLD = 6;        // px before a press becomes a drag
  const SLOP = 10;            // px around an area that still counts as inside it
  const EDGE = 90;            // px from the window's top/bottom edge for the toolbar-move zone
  const BOTTOM_PREF = "folio.toolbar.bottom";
  const SIDEBAR_PREF = "folio.toolbar.sidebar"; // Zen/Vivaldi layout: the toolbar lives in the sidebar
  const SIDEBAR_BOTTOM_PREF = "folio.toolbar.sidebarBottom"; // ...at the sidebar's bottom instead of its top
  const ACCENT = "#ce5caa";
  const NEVER_DRAG = new Set(["tabbrowser-tabs"]); // the tab list itself has its own dragging
  const style = (n, css) => { for (const [k, v] of Object.entries(css)) n.style.setProperty(k, v, "important"); return n; };
  const layer = () => document.body || document.documentElement;

  let press = null;  // { node, id, x, y }
  let drag = null;   // { node, id, ghost, marker, edge, toEdge, drop, remove, glow, offsetX, offsetY }
  let swallowClick = false;

  // ---- Areas -------------------------------------------------------------------
  function areas() {
    const list = [];
    for (const id of CustomizableUI.areas) {
      let target = null;
      try { target = CustomizableUI.getCustomizeTargetForArea(id, window); } catch (e) { continue; }
      if (!target || !target.isConnected) continue;
      const r = target.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue; // hidden area (closed panel, hidden toolbar)
      const vertical = id === CustomizableUI.AREA_VERTICAL_TABSTRIP || id === CustomizableUI.AREA_FIXED_OVERFLOW_PANEL;
      list.push({ id, target, rect: r, vertical });
    }
    return list;
  }

  function areaOf(node) {
    for (const a of areas()) if (a.target.contains(node)) return a;
    return null;
  }

  function widgetFor(node, area) {
    while (node && node.parentNode !== area.target) node = node.parentNode;
    if (!node || !node.id || NEVER_DRAG.has(node.id)) return null;
    if (!CustomizableUI.getPlacementOfWidget(node.id)) return null;
    return node;
  }

  function areaAt(x, y) {
    for (const a of areas()) {
      const r = a.rect;
      if (x >= r.left - SLOP && x <= r.right + SLOP && y >= r.top - SLOP && y <= r.bottom + SLOP) return a;
    }
    return null;
  }

  function skipPress(node) {
    return !!node.closest?.("input, textarea, .tabbrowser-tab, #tabbrowser-tabs, [contenteditable]");
  }

  // ---- Island layout: the top bar is a floating pill over the page (CSS: ":root[folio-island]") ----
  // The pill sits centered over the PAGE (not the window: the sidebar is beside it), small while idle and wide while
  // it is used (focus, hover, or for a moment after a tab switch / navigation). The wide state is a root attribute so
  // the CSS can animate left + width together.
  let islandObs = null, islandTimer = 0, islandPeekTimer = 0, islandEdge = null;
  // The pill hides itself when idle (2026-12-01, Sammy: it sat over a WhatsApp chat's name). It comes back when the pointer
  // touches the top-centre edge (an invisible strip) or the pill, when the address bar gets focus (Ctrl+L / Ctrl+T), and for
  // ~2 s after a tab switch or navigation. folio-island-peek is the pointer part; the rest is CSS (:has focus / hover).
  function islandPeek(on) {
    const root = document.documentElement;
    clearTimeout(islandPeekTimer);
    if (on) root.setAttribute("folio-island-peek", "");
    else islandPeekTimer = setTimeout(() => root.removeAttribute("folio-island-peek"), 300);
  }
  function applyIsland() {
    const root = document.documentElement;
    const on = Services.prefs.getBoolPref("folio.island", false);
    root.toggleAttribute("folio-island", on);
    islandObs?.disconnect(); islandObs = null;
    clearTimeout(islandTimer);
    root.removeAttribute("folio-island-awake");
    root.removeAttribute("folio-island-peek");
    islandWinbar(on && !tilingDesktop());
    if (!on) { root.style.removeProperty("--folio-island-cx"); islandEdge?.remove(); islandEdge = null; return; }
    if (!islandEdge) {
      islandEdge = document.createXULElement("box");
      islandEdge.id = "folio-island-edge";
      islandEdge.addEventListener("mouseenter", () => islandPeek(true));
      islandEdge.addEventListener("mouseleave", () => islandPeek(false));
      const tb = document.getElementById("navigator-toolbox");
      tb?.addEventListener("mouseenter", () => islandPeek(true));
      tb?.addEventListener("mouseleave", () => islandPeek(false));
      document.documentElement.append(islandEdge);
    }
    const box = document.getElementById("tabbrowser-tabbox");
    const place = () => {
      const r = box?.getBoundingClientRect();
      if (r && r.width) { root.style.setProperty("--folio-island-cx", (r.left + r.width / 2) + "px"); root.style.setProperty("--folio-island-pw", r.width + "px"); }
    };
    islandObs = new ResizeObserver(place);
    if (box) islandObs.observe(box);
    islandObs.observe(document.getElementById("folio-sidebar") || document.documentElement);
    place();
    window.folioIslandPlace = place;
  }
  // Island on a floating desktop (Windows, GNOME, KDE; 2026-12-14 Windows test): the window buttons live in the top bar,
  // which Island turns into a hidden pill, and on Windows the sidebar is not a drag area (it must keep right-click and
  // double-click). So the window could not be moved, minimized or closed with the mouse. A slim bar at the top of the
  // sidebar fixes both: drag it to move the window (double-click maximizes, like any title bar), plus its own buttons.
  // Tiling window managers (folio-tiling) manage windows themselves and keep the clean look.
  // Same test as folio-window.js (which may run after this), read directly so the order doesn't matter.
  function tilingDesktop() {
    const env = Services.env;
    const desk = `${env.get("XDG_CURRENT_DESKTOP")}:${env.get("XDG_SESSION_DESKTOP")}:${env.get("DESKTOP_SESSION")}`;
    return ["HYPRLAND_INSTANCE_SIGNATURE", "SWAYSOCK", "I3SOCK", "NIRI_SOCKET"].some(v => env.exists(v)) ||
      /hyprland|sway|i3|river|niri|bspwm|dwm|qtile|awesome|xmonad|herbstluft|leftwm|spectrwm/i.test(desk);
  }
  function islandWinbar(on) {
    let bar = document.getElementById("folio-winbar");
    if (!on) { bar?.remove(); return; }
    const side = document.getElementById("folio-sidebar");
    if (bar || !side) return;
    bar = document.createXULElement("hbox");
    bar.id = "folio-winbar";
    const mk = (cls, title, act) => {
      const b = document.createXULElement("toolbarbutton");
      b.className = "folio-winbar-button " + cls;
      b.setAttribute("tooltiptext", title);
      b.addEventListener("command", act);
      return b;
    };
    bar.append(
      mk("folio-winbar-min", "Minimize", () => window.minimize()),
      mk("folio-winbar-max", "Maximize", () => (window.windowState === window.STATE_MAXIMIZED ? window.restore() : window.maximize())),
      mk("folio-winbar-close", "Close", () => window.close()),
    );
    side.prepend(bar);
  }

  // A short wake-up after a tab switch or navigation, so the pill shows where you are, then shrinks again.
  function islandWake() {
    const root = document.documentElement;
    if (!root.hasAttribute("folio-island")) return;
    root.setAttribute("folio-island-awake", "");
    clearTimeout(islandTimer);
    islandTimer = setTimeout(() => root.removeAttribute("folio-island-awake"), 1200); // was 2200: felt like a delayed reaction (2026-12-14)
  }

  // ---- Toolbar in the sidebar (like Zen and Vivaldi) ----------------------------------
  // The toolbar stays where Firefox expects it (moving the node scrambles its button list);
  // CSS only draws it over the top of the sidebar, at the sidebar's width, and the sidebar
  // content starts below it. Observers keep both sizes in step.
  let sizeObserver = null;
  function applySidebarToolbar() {
    // The address bar can't live in a 56 px icons-only sidebar: then it goes to the top bar.
    const on = Services.prefs.getBoolPref(SIDEBAR_PREF, false) && !Services.prefs.getBoolPref("folio.sidebar.hidden", false) &&
      !Services.prefs.getBoolPref("folio.sidebar.icons", false) && !Services.prefs.getBoolPref("folio.island", false);
    const root = document.documentElement;
    const nav = document.getElementById("nav-bar");
    const main = document.getElementById("folio-sidebar"); // our own sidebar (folio-sidebar.js)
    const toolbox = document.getElementById("navigator-toolbox");
    if (!nav || !main || !toolbox) return;
    root.toggleAttribute("folio-sidebar-toolbar", on);
    root.toggleAttribute("folio-sidebar-toolbar-bottom", on && Services.prefs.getBoolPref(SIDEBAR_BOTTOM_PREF, false));
    nav.overflowable?.folioSetOverflowEnabled?.(!on); // no "»" overflow menu in the sidebar: buttons wrap instead
    sizeObserver?.disconnect();
    sizeObserver = null;
    if (on) {
      const sync = () => {
        // Measure everything first, then write (2026-12-16): writing between reads forced a fresh layout per read at startup.
        const r = main.getBoundingClientRect();
        const toolbarH = toolbox.getBoundingClientRect().height;
        // Bottom placement sits just above the bookmarks / history icons, so measure that row.
        const tools = main.querySelector("#folio-sidebar-bottom");
        const toolsH = tools ? tools.getBoundingClientRect().height : 0;
        const set = (k, v) => { if (root.style.getPropertyValue(k) !== v) root.style.setProperty(k, v); };
        set("--folio-sidebar-left", r.left + "px");
        set("--folio-sidebar-width", r.width + "px");
        set("--folio-toolbar-height", toolbarH + "px");
        set("--folio-tools-height", toolsH + "px");
        // Spaces now sit at the top of the list, so the bottom address bar only clears the tool icons.
        set("--folio-spaces-height", "0px");
      };
      // A move without a size change (sidebar switched to the right, window resized) must re-measure too:
      // ResizeObserver only reports size, so the toolbar stayed on the left over the page (2026-11-25).
      if (!window.folioSidebarPosHooked) {
        window.folioSidebarPosHooked = true;
        const again = () => setTimeout(() => window.folioSidebarSync?.(), 60);
        Services.prefs.addObserver("folio.sidebar.right", again);
        window.addEventListener("resize", again);
        window.addEventListener("unload", () => Services.prefs.removeObserver("folio.sidebar.right", again), { once: true });
      }
      window.folioSidebarSync = sync;
      sizeObserver = new ResizeObserver(sync);
      sizeObserver.observe(main);
      sizeObserver.observe(toolbox);
      const tools = main.querySelector("#folio-sidebar-bottom");
      if (tools) sizeObserver.observe(tools);
      const spacesEl = main.querySelector("#folio-spaces");
      if (spacesEl) sizeObserver.observe(spacesEl);
      sync();
    } else {
      window.folioSidebarSync = null;
      for (const v of ["--folio-sidebar-left", "--folio-sidebar-width", "--folio-toolbar-height", "--folio-tools-height", "--folio-spaces-height"]) root.style.removeProperty(v);
    }
    // The address bar measures its own width with a script; make it measure again.
    setTimeout(() => window.dispatchEvent(new Event("resize")), 50);
  }
  const sidebarRect = () => document.getElementById("folio-sidebar")?.getBoundingClientRect();

  // ---- Sidebar tool icons (bookmarks, history, ...) -------------------------------
  // They live in <sidebar-main>'s shadow DOM and come from SidebarController.toolsAndExtensions,
  // shown in that Map's order. Firefox doesn't save an order, so Folio does.
  const TOOL_ORDER_PREF = "folio.sidebar.toolOrder";
  const toolsBox = () => document.querySelector("sidebar-main")?.shadowRoot?.querySelector(".tools-and-extensions");
  function toolButtonFrom(e) {
    for (const n of e.composedPath()) {
      if (n.localName === "moz-button" && n.getAttribute?.("view") && n.parentNode?.classList?.contains("tools-and-extensions")) return n;
    }
    return null;
  }
  function applyToolOrder(ids) {
    const map = window.SidebarController?.toolsAndExtensions;
    if (!map) return;
    const next = new Map();
    for (const k of ids) if (map.has(k)) next.set(k, map.get(k));
    for (const [k, v] of map) if (!next.has(k)) next.set(k, v);
    window.SidebarController._toolsAndExtensions = next;
    window.dispatchEvent(new CustomEvent("SidebarItemChanged"));
  }
  function moveTool(id, beforeId) {
    const ids = [...window.SidebarController.toolsAndExtensions.keys()].filter(k => k !== id);
    const i = beforeId ? ids.indexOf(beforeId) : -1;
    ids.splice(i < 0 ? ids.length : i, 0, id);
    applyToolOrder(ids);
    Services.prefs.setStringPref(TOOL_ORDER_PREF, ids.join(","));
  }

  // ---- Pointer ------------------------------------------------------------------
  function onPointerDown(e) {
    if (e.button !== 0 || CustomizationHandler.isCustomizing()) return;
    const tool = toolButtonFrom(e);
    if (tool) { press = { node: tool, id: tool.getAttribute("view"), tool: true, x: e.screenX, y: e.screenY }; return; }
    if (skipPress(e.target)) return;
    const area = areaOf(e.target);
    if (!area) return;
    const node = widgetFor(e.target, area);
    if (!node) return;
    press = { node, id: node.id, x: e.screenX, y: e.screenY };
  }

  function onPointerMove(e) {
    if (!press) return;
    if (!drag) {
      if (Math.hypot(e.screenX - press.x, e.screenY - press.y) < THRESHOLD) return;
      startDrag(e);
    }
    moveDrag(e);
  }

  function startDrag(e) {
    const node = press.node;
    const rect = node.getBoundingClientRect();
    const ghost = node.cloneNode(true);
    ghost.removeAttribute("id");
    style(ghost, { position: "fixed", "z-index": "2147483647", "pointer-events": "none", margin: "0",
      width: rect.width + "px", height: rect.height + "px", "border-radius": "8px",
      background: "rgba(40, 38, 44, 0.95)", "box-shadow": "0 8px 24px rgba(0,0,0,0.45)",
      transition: "opacity 0.15s ease, scale 0.15s ease", scale: "1.06" });
    const marker = style(document.createElement("div"), {
      position: "fixed", "z-index": "2147483646", "border-radius": "2px", "pointer-events": "none",
      background: ACCENT, "box-shadow": "0 0 8px " + ACCENT, display: "none" });
    layer().append(ghost, marker);

    let edge = null;
    if (press.id === "urlbar-container" && !Services.prefs.getBoolPref(SIDEBAR_PREF, false)) {
      const bottom = Services.prefs.getBoolPref(BOTTOM_PREF, false);
      edge = style(document.createElement("div"), {
        position: "fixed", left: "8px", right: "8px", height: "6px", "border-radius": "3px",
        [bottom ? "top" : "bottom"]: "6px", "z-index": "2147483646", "pointer-events": "none",
        background: ACCENT, opacity: "0.35", transition: "opacity 0.15s ease, height 0.15s ease" });
      edge.dataset.toBottom = String(!bottom);
      layer().append(edge);
    }
    node.classList.add("folio-dragging");
    document.documentElement.setAttribute("folio-dragging", "true");
    drag = { node, id: press.id, tool: !!press.tool, ghost, marker, edge, toEdge: false, drop: null, remove: false, glow: null,
             offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top };
  }

  function setGlow(area) {
    const node = area ? (area.target.closest("toolbar, #vertical-tabs, panelview") || area.target) : null;
    if (drag.glow === node) return;
    drag.glow?.removeAttribute("folio-drop-target");
    node?.setAttribute("folio-drop-target", "true");
    drag.glow = node;
  }

  function moveDrag(e) {
    const { ghost, marker } = drag;
    ghost.style.setProperty("left", (e.clientX - drag.offsetX) + "px", "important");
    ghost.style.setProperty("top", (e.clientY - drag.offsetY) + "px", "important");
    drag.drop = null;
    drag.toEdge = false;

    // Address bar over the sidebar: put the whole toolbar at the top of the sidebar (and back).
    if (drag.id === "urlbar-container") {
      const inSidebar = Services.prefs.getBoolPref(SIDEBAR_PREF, false);
      const sr = sidebarRect();
      const overSidebar = sr && e.clientX < sr.right && e.clientX > sr.left;
      // Upper half of the sidebar = toolbar at its top, lower half = at its bottom.
      const wantBottom = sr ? e.clientY > sr.top + sr.height / 2 : false;
      drag.sidebarBottom = wantBottom;
      const sameSpot = inSidebar && overSidebar && wantBottom === Services.prefs.getBoolPref(SIDEBAR_BOTTOM_PREF, false);
      drag.toSidebar = inSidebar ? ((!overSidebar && e.clientY < EDGE) || (overSidebar && !sameSpot)) : overSidebar;
      drag.leaveSidebar = inSidebar && !overSidebar;
      if (drag.toSidebar) {
        setGlow(null);
        drag.glow = inSidebar ? document.getElementById("tabbrowser-tabbox") : document.getElementById("folio-sidebar");
        drag.glow?.setAttribute("folio-drop-target", "true");
        drag.edge && drag.edge.style.setProperty("opacity", "0.35", "important");
        marker.style.setProperty("display", "none", "important");
        drag.remove = false;
        return;
      }
    }
    // Address bar over the far edge: move the whole toolbar there.
    if (drag.edge) {
      const toBottom = drag.edge.dataset.toBottom === "true";
      drag.toEdge = toBottom ? e.clientY > window.innerHeight - EDGE : e.clientY < EDGE;
      drag.edge.style.setProperty("opacity", drag.toEdge ? "1" : "0.35", "important");
      drag.edge.style.setProperty("height", drag.toEdge ? "10px" : "6px", "important");
    }

    if (drag.tool) { moveTool_(e); return; }
    const area = drag.toEdge ? null : areaAt(e.clientX, e.clientY);
    setGlow(area);
    drag.remove = !area && !drag.toEdge && CustomizableUI.isWidgetRemovable(drag.id);
    ghost.style.setProperty("opacity", drag.remove ? "0.45" : "1", "important");
    ghost.style.setProperty("scale", drag.remove ? "0.9" : "1.06", "important");
    if (!area) { marker.style.setProperty("display", "none", "important"); return; }

    // Insert before the first item past the pointer, along the area's direction.
    const items = [...area.target.children].filter(c => c !== drag.node && !c.hidden && c.id && c.getBoundingClientRect().width);
    let before = null;
    for (const c of items) {
      const r = c.getBoundingClientRect();
      if (area.vertical ? e.clientY < r.top + r.height / 2 : e.clientX < r.left + r.width / 2) { before = c; break; }
    }
    drag.drop = { area: area.id, beforeId: before ? before.id : null };

    const R = area.rect;
    if (area.vertical) {
      const y = before ? before.getBoundingClientRect().top - 2 : (items.length ? items.at(-1).getBoundingClientRect().bottom + 1 : R.top + 4);
      style(marker, { display: "block", left: (R.left + 4) + "px", top: y + "px", width: Math.max(R.width - 8, 16) + "px", height: "3px" });
    } else {
      const x = before ? before.getBoundingClientRect().left - 2 : (items.length ? items.at(-1).getBoundingClientRect().right + 1 : R.left + 4);
      style(marker, { display: "block", left: x + "px", top: (R.top + 4) + "px", width: "3px", height: Math.max(R.height - 8, 16) + "px" });
    }
  }

  // Sidebar tools: reorder inside their own row, or drop away to remove.
  function moveTool_(e) {
    const { ghost, marker } = drag;
    const box = toolsBox();
    const R = box?.getBoundingClientRect();
    const inside = R && e.clientX >= R.left - SLOP && e.clientX <= R.right + SLOP && e.clientY >= R.top - SLOP && e.clientY <= R.bottom + SLOP;
    drag.remove = !inside;
    ghost.style.setProperty("opacity", drag.remove ? "0.45" : "1", "important");
    ghost.style.setProperty("scale", drag.remove ? "0.9" : "1.06", "important");
    if (!inside) { drag.drop = null; marker.style.setProperty("display", "none", "important"); return; }
    const horizontal = R.width >= R.height;
    const items = [...box.children].filter(c => c.localName === "moz-button" && c !== drag.node && c.getBoundingClientRect().width);
    let before = null;
    for (const c of items) {
      const r = c.getBoundingClientRect();
      if (horizontal ? e.clientX < r.left + r.width / 2 : e.clientY < r.top + r.height / 2) { before = c; break; }
    }
    drag.drop = { tool: true, beforeId: before ? before.getAttribute("view") : null };
    if (horizontal) {
      const x = before ? before.getBoundingClientRect().left - 2 : (items.length ? items.at(-1).getBoundingClientRect().right + 1 : R.left + 4);
      style(marker, { display: "block", left: x + "px", top: (R.top + 2) + "px", width: "3px", height: Math.max(R.height - 4, 16) + "px" });
    } else {
      const y = before ? before.getBoundingClientRect().top - 2 : (items.length ? items.at(-1).getBoundingClientRect().bottom + 1 : R.top + 4);
      style(marker, { display: "block", left: (R.left + 2) + "px", top: y + "px", width: Math.max(R.width - 4, 16) + "px", height: "3px" });
    }
  }

  function finishDrag(cancel) {
    const d = drag;
    drag = null;
    d.ghost.remove(); d.marker.remove(); d.edge?.remove();
    d.glow?.removeAttribute("folio-drop-target");
    d.node.classList.remove("folio-dragging");
    document.documentElement.removeAttribute("folio-dragging");
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 0);
    if (cancel) return;

    if (d.tool) {
      if (d.remove) {
        window.SidebarController.toggleTool(d.id);
        showUndo("Icon removed", () => window.SidebarController.toggleTool(d.id));
      } else if (d.drop) {
        moveTool(d.id, d.drop.beforeId);
      }
      return;
    }
    const old = CustomizableUI.getPlacementOfWidget(d.id);
    if (d.toSidebar) {
      if (d.leaveSidebar) { Services.prefs.setBoolPref(SIDEBAR_PREF, false); return; }
      Services.prefs.setBoolPref(SIDEBAR_BOTTOM_PREF, !!d.sidebarBottom);
      Services.prefs.setBoolPref(BOTTOM_PREF, false);
      Services.prefs.setBoolPref(SIDEBAR_PREF, true);
      return;
    }
    if (d.toEdge) { Services.prefs.setBoolPref(BOTTOM_PREF, d.edge.dataset.toBottom === "true"); return; }
    if (d.remove) {
      CustomizableUI.removeWidgetFromArea(d.id);
      showUndo("Button removed", () => { if (old) CustomizableUI.addWidgetToArea(d.id, old.area, old.position); });
      return;
    }
    if (!d.drop) return; // dropped nowhere and can't be removed: snap back
    const pos = d.drop.beforeId ? CustomizableUI.getPlacementOfWidget(d.drop.beforeId)?.position : undefined;
    try {
      if (old && old.area === d.drop.area) CustomizableUI.moveWidgetWithinArea(d.id, pos);
      else CustomizableUI.addWidgetToArea(d.id, d.drop.area, pos);
    } catch (e) {
      console.error("folio-drag: that item can't go there", e); // some items only fit certain areas
    }
  }

  function onPointerUp() { if (drag) finishDrag(false); press = null; }
  function onClick(e) { if (swallowClick) { e.stopPropagation(); e.preventDefault(); } }
  function onKey(e) { if (e.key === "Escape" && drag) { finishDrag(true); press = null; } }

  // ---- Undo after removing --------------------------------------------------------
  let toast = null;
  function showUndo(text, undoFn) {
    toast?.remove();
    toast = document.createElement("div");
    toast.className = "folio-toast";
    const label = document.createElement("span");
    label.textContent = text;
    const undo = document.createElement("button");
    undo.textContent = "Undo";
    undo.addEventListener("click", () => {
      undoFn();
      toast?.remove(); toast = null;
    });
    toast.append(label, undo);
    layer().append(toast);
    setTimeout(() => { toast?.remove(); toast = null; }, 6000);
  }

  window.addEventListener("load", () => {
    // ARCHIVED 2026-11-28 (Sammy): drag-anywhere is off until it's rebuilt together with a Customize Toolbar palette
    // (add/replace items, Flexible Space for the right corner). folio.drag.enabled = true brings it back.
    // (Only the drag listeners are skipped: applySidebarToolbar below must always run, it places the toolbar.)
    if (Services.prefs.getBoolPref("folio.drag.enabled", false)) {
      // Capture presses anywhere in the browser chrome; areaOf() decides if it's a draggable item.
      window.addEventListener("pointerdown", onPointerDown, true);
      window.addEventListener("pointermove", onPointerMove, true);
      window.addEventListener("pointerup", onPointerUp, true);
      window.addEventListener("click", onClick, true);
      window.addEventListener("keydown", onKey, true);
    }
    setTimeout(applySidebarToolbar, 0);
    if (!Services.prefs.getBoolPref("folio.defaults.reloadAdded", false)) {
      Services.prefs.setBoolPref("folio.defaults.reloadAdded", true);
      if (!CustomizableUI.getPlacementOfWidget("stop-reload-button")) {
        const fwd = CustomizableUI.getPlacementOfWidget("forward-button");
        CustomizableUI.addWidgetToArea("stop-reload-button", "nav-bar", fwd && fwd.area === "nav-bar" ? fwd.position + 1 : undefined);
      }
      // A new profile came out as forward, reload, back (the placements got reversed on the way in). Put the
      // navigation buttons first in the usual order: back, forward, reload. Only on a new profile: an existing
      // one keeps whatever the user dragged.
      ["back-button", "forward-button", "stop-reload-button"].forEach((id, i) => {
        const p = CustomizableUI.getPlacementOfWidget(id);
        if (p && p.area === "nav-bar") CustomizableUI.moveWidgetWithinArea(id, i);
      });
    }

    Services.prefs.addObserver(SIDEBAR_PREF, applySidebarToolbar);
    Services.prefs.addObserver("folio.island", applySidebarToolbar);
    Services.prefs.addObserver("folio.island", applyIsland);
    applyIsland();
    gBrowser.tabContainer.addEventListener("TabSelect", islandWake);
    gBrowser.addTabsProgressListener({ onLocationChange(b, wp, req, loc, flags) { if (b === gBrowser.selectedBrowser && wp.isTopLevel) islandWake(); } });
    Services.prefs.addObserver(SIDEBAR_BOTTOM_PREF, applySidebarToolbar);
    Services.prefs.addObserver("sidebar.verticalTabs", applySidebarToolbar);
    Services.prefs.addObserver("folio.sidebar.hidden", applySidebarToolbar);
    Services.prefs.addObserver("folio.sidebar.icons", applySidebarToolbar);
    window.addEventListener("unload", () => {
      Services.prefs.removeObserver(SIDEBAR_PREF, applySidebarToolbar);
      Services.prefs.removeObserver("folio.island", applySidebarToolbar);
      Services.prefs.removeObserver("folio.island", applyIsland);
      Services.prefs.removeObserver(SIDEBAR_BOTTOM_PREF, applySidebarToolbar);
      Services.prefs.removeObserver("sidebar.verticalTabs", applySidebarToolbar);
      Services.prefs.removeObserver("folio.sidebar.hidden", applySidebarToolbar);
      Services.prefs.removeObserver("folio.sidebar.icons", applySidebarToolbar);
    }, { once: true });
    const saved = Services.prefs.getStringPref(TOOL_ORDER_PREF, "");
    if (saved) {
      let tries = 0;
      const wait = setInterval(() => {
        if (window.SidebarController?.toolsAndExtensions?.size || ++tries > 40) {
          clearInterval(wait);
          applyToolOrder(saved.split(","));
        }
      }, 250);
    }
  }, { once: true });
})();

/* Folio: floating address bar (0.4.1b, 2026-12-19; Discord ad0_fan "address bar like Spotlight", modeled on Zen's floating URL bar).
 * folio.urlbar.float = "off" (default, the bar stays where it is) | "typing" (click, Ctrl+L and the new tab page leave it in
 * place; the first character you type or paste lifts it) | "always" (floats as soon as it has the focus, however it got it).
 * Until 0.4.1b "typing" was Zen's rule (everything but a click floats), which looked the same as "always" (Sammy, 2026-12-20).
 * folio.urlbar.float.newtab (default true): while floating is on, Ctrl+T and the + button don't open an empty tab first;
 * the bar floats over the page you're on and Enter opens the result in a new tab (Esc or a click outside: no tab made).
 * The bar itself is lifted into the top layer (popover="manual"), so it sits above the sidebar, the page and Island alike;
 * its slot keeps its size, so nothing in the sidebar moves. The results list follows it (it is anchored to the input). */
(function () {
  const MODE = "folio.urlbar.float", NEWTAB = "folio.urlbar.float.newtab";
  const mode = () => { const m = Services.prefs.getStringPref(MODE, "off"); return m === "typing" || m === "always" ? m : "off"; };
  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let floating = false, session = null, scrim = null, closeTimer = 0, ignoreFocus = false;

  function place() {
    const root = document.documentElement;
    const box = document.getElementById("tabbrowser-tabbox");
    const r = box?.getBoundingClientRect();
    const W = window.innerWidth, H = window.innerHeight;
    const left = r && r.width > 200 ? r.left : 0, width = r && r.width > 200 ? r.width : W;
    const top = r && r.height > 200 ? r.top : 0, height = r && r.height > 200 ? r.height : H;
    const w = Math.round(Math.min(720, width - 48, W - 24));
    root.style.setProperty("--folio-float-w", w + "px");
    root.style.setProperty("--folio-float-x", Math.round(left + (width - w) / 2) + "px");
    // Like Spotlight: a little above the middle, so the results have room to drop under it.
    root.style.setProperty("--folio-float-y", Math.round(top + Math.max(56, height * 0.24)) + "px");
  }

  function open(why) {
    const bar = window.gURLBar;
    if (!bar || floating || document.documentElement.hasAttribute("customizing") || document.fullscreenElement) return false;
    if (window.FolioZen?.active || document.documentElement.hasAttribute("folio-zen")) { /* still fine: the bar floats over Zen too */ }
    clearTimeout(closeTimer);
    const root = document.documentElement;
    const slot = document.getElementById("urlbar-container");
    if (slot) { const h = slot.getBoundingClientRect().height; if (h) root.style.setProperty("--folio-float-slot", h + "px"); }
    place();
    if (!scrim) {
      scrim = document.createXULElement("box");
      scrim.id = "folio-float-scrim";
      scrim.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); dismiss(); });
      root.append(scrim);
    }
    floating = true;
    root.removeAttribute("folio-float-closing");
    root.setAttribute("folio-float", why);
    try { if (!bar.hasAttribute("popover")) bar.setAttribute("popover", "manual"); if (!bar.matches(":popover-open")) bar.showPopover(); } catch (e) {}
    return true;
  }

  function finish() {
    const root = document.documentElement, bar = window.gURLBar;
    root.removeAttribute("folio-float"); root.removeAttribute("folio-float-closing");
    try { if (bar?.matches(":popover-open")) bar.hidePopover(); } catch (e) {}
    bar?.removeAttribute("popover");
  }

  function close() {
    if (!floating) return;
    floating = false;
    const s = session; session = null;
    if (s) {
      if (window.FolioSidebar) FolioSidebar._newTabFolder = "";
      // Nothing was opened: the tab you were on shows its own address again, not what you typed for the new tab.
      if (s.tab && !s.tab.closing) {
        try { s.tab.linkedBrowser.userTypedValue = null; } catch (e) {}
        if (gBrowser.selectedTab === s.tab) { try { window.gURLBar.handleRevert(); } catch (e) {} }
      }
    }
    if (reduced()) { finish(); return; }
    document.documentElement.setAttribute("folio-float-closing", "");
    closeTimer = setTimeout(finish, 160);
  }

  // Esc, a click on the dimmed page: put the bar back and give the page its focus again.
  function dismiss() {
    const bar = window.gURLBar;
    try { bar.view.close(); } catch (e) {}
    const s = session;
    close();
    if (!s) { try { bar.handleRevert(); } catch (e) {} }
    ignoreFocus = true;
    try { gBrowser.selectedBrowser.focus(); } catch (e) {}
    setTimeout(() => { ignoreFocus = false; }, 50);
  }

  function startNewTab() {
    const sel = gBrowser.selectedTab;
    if (!open("newtab")) return false;
    const fid = window.FolioSidebar?.tabFolder?.(sel);
    session = { tab: sel };
    // Enter opens in a new tab; that tab joins the folder you were in, like Ctrl+T does (folio-sidebar.js).
    if (window.FolioSidebar) FolioSidebar._newTabFolder = fid && FolioSidebar.folders?.().some(f => f.id === fid) ? fid : "";
    const bar = window.gURLBar;
    bar.focus();
    // An empty bar, like a fresh new tab (Firefox refills it with this page's address on focus, so clear it after that).
    const clear = () => { if (session && floating) { bar.value = ""; try { bar.setPageProxyState("invalid"); } catch (e) {} } };
    clear();
    requestAnimationFrame(() => { clear(); try { bar.view.autoOpen({}); } catch (e) {} });
    return true;
  }

  function isNewTabPage() {
    const u = gBrowser.selectedBrowser?.currentURI?.spec || "";
    return u === "about:newtab" || u === "about:home" || u === "about:blank" || u.startsWith("about:folio-newtab") || u.startsWith("chrome://browser/content/folio-settings/folio-newtab");
  }

  // The engine menu is a separate XUL popup. Its panel-list scrolls, so fit
  // whole rows below the floating bar, including headings and separators.
  function fitSearchMenu(list) {
    if (!floating || !list?.hasAttribute("open")) return;
    const panel = list.parentElement;
    const bounds = list.getBoundingClientRect();
    const popup = panel.state === "open" && panel.getOuterScreenRect();
    const top = popup?.height ? popup.top - window.mozInnerScreenY : gURLBar.getBoundingClientRect().bottom;
    const available = window.innerHeight - top - 10;
    const padding = parseFloat(getComputedStyle(list).paddingBottom);
    let height = 0;
    for (const item of list.querySelectorAll("panel-item")) {
      const row = item.getBoundingClientRect();
      if (!row.height) continue;
      const end = Math.ceil(row.bottom - bounds.top + list.scrollTop + padding);
      if (end > available) break;
      height = end;
    }
    list.style.maxHeight = height ? height + "px" : "";
  }

  function init() {
    const bar = window.gURLBar;
    if (!bar || bar.folioFloat) return;
    bar.folioFloat = true;

    const menu = bar.querySelector(".searchmode-switcher-panel-list");
    if (menu) {
      const fit = () => fitSearchMenu(menu);
      menu.addEventListener("rebuild", fit);
      menu.parentElement.addEventListener("popupshown", fit);
      menu.addEventListener("hidden", () => { menu.style.maxHeight = ""; });
    }

    // Ctrl+L, Alt+D, F6 (and Folio's own "Open location") all go through openLocation().
    const origOpenLocation = window.openLocation;
    window.openLocation = function (event) {
      if (mode() === "always" && window.location.href === AppConstants.BROWSER_CHROME_URL) open("key");
      return origOpenLocation.apply(this, arguments);
    };

    // Ctrl+T and the + button: the bar floats over this page; Enter opens a new tab. Ctrl+T again closes it (like Zen).
    const wrapOpenTab = () => {
      if (!window.BrowserCommands?.openTab || BrowserCommands.openTab.folioFloat) return;
      const orig = BrowserCommands.openTab;
      BrowserCommands.openTab = function (opts = {}) {
        const plain = !opts?.url && !(opts?.event && (opts.event.button === 1 || opts.event.shiftKey || opts.event.ctrlKey && opts.event.type === "click"));
        if (plain && mode() !== "off" && Services.prefs.getBoolPref(NEWTAB, true)) {
          if (floating && session) { dismiss(); return; }
          if (startNewTab()) return;
        }
        return orig.apply(this, arguments);
      };
      BrowserCommands.openTab.folioFloat = true;
    };
    wrapOpenTab();
    setTimeout(wrapOpenTab, 2000); // folio-sidebar.js wraps it too; whichever runs last, both stay in the chain

    // In a new-tab session, Enter and a click on a result open in a new tab instead of replacing this page.
    const ctl = bar.controller;
    if (ctl?.whereToOpen && !ctl.folioFloat) {
      const origWhere = ctl.whereToOpen.bind(ctl);
      ctl.whereToOpen = (event) => { const w = origWhere(event); return session && w === "current" ? "tab" : w; };
      ctl.folioFloat = true;
    }

    // "Always": any focus floats it, the new tab page's own focus too (the bar in the middle of an empty page).
    bar.inputField?.addEventListener("focus", () => {
      if (ignoreFocus || floating || mode() !== "always") return;
      open(isNewTabPage() ? "page" : "click");
    });
    // "Typing": the first character lifts it. On `input`, not `beforeinput`: lifting rebuilds the field's frame, which would
    // drop the character being inserted. For the same reason an IME composition (Japanese, Chinese...) finishes first.
    const typed = () => { if (!floating && mode() === "typing" && bar.focused && bar.value) open(isNewTabPage() ? "page" : "typing"); };
    bar.inputField?.addEventListener("input", (e) => { if (e.isTrusted && !e.isComposing && e.inputType?.startsWith("insert")) typed(); });
    bar.inputField?.addEventListener("compositionend", () => setTimeout(typed, 0));
    bar.inputField?.addEventListener("blur", () => {
      // Picking a result moves the focus to the page; a right-click menu or the engine menu must not close it.
      setTimeout(() => {
        if (!floating) return;
        const a = document.activeElement;
        if (a && bar.contains(a)) return;
        if (bar.view?.isOpen && bar.view.panel?.contains(document.activeElement)) return;
        if (menu?.open) return;
        close();
      }, 0);
    });
    bar.inputField?.addEventListener("keydown", (e) => {
      if (floating && e.key === "Escape" && !e.shiftKey && !e.ctrlKey && !e.altKey) {
        // One Esc puts it all back (like Zen and Spotlight), typed text or not.
        e.preventDefault(); e.stopPropagation(); dismiss();
      }
    }, true);

    gBrowser.tabContainer.addEventListener("TabSelect", () => {
      if (floating && !session) close();
      // A new tab page focuses the bar before the switch is done, so the focus check above saw the old page.
      setTimeout(() => { if (mode() === "always" && !floating && bar.focused && isNewTabPage()) open("page"); }, 0);
    });
    window.addEventListener("resize", () => {
      if (!floating) return;
      place();
      fitSearchMenu(menu);
    });
    Services.prefs.addObserver(MODE, onPref);
    window.addEventListener("unload", () => Services.prefs.removeObserver(MODE, onPref), { once: true });
  }
  function onPref() { if (mode() === "off" && floating) { session = null; close(); } }

  window.FolioFloat = { open, close: dismiss, get floating() { return floating; }, newTab: startNewTab };
  if (document.readyState === "complete") init();
  else window.addEventListener("load", () => setTimeout(init, 0), { once: true });
})();
