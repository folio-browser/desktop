// The Pulsoicon icons Folio uses (ISC license, see LICENSE.txt). Add an icon: copy its file into icons/ and list it here + in jar.mn.
import { Settings } from "./icons/settings.mjs";
import { Download } from "./icons/download.mjs";
import { Clock } from "./icons/clock.mjs";
import { Plus } from "./icons/plus.mjs";
import { X } from "./icons/x.mjs";
import { Check } from "./icons/check.mjs";
import { Palette } from "./icons/palette.mjs";
import { PanelLeft } from "./icons/panel-left.mjs";
import { Keyboard } from "./icons/keyboard.mjs";
import { Blocks } from "./icons/blocks.mjs";
import { User } from "./icons/user.mjs";
import { Search } from "./icons/search.mjs";
import { Lock } from "./icons/lock.mjs";
import { KeyRound } from "./icons/key-round.mjs";
import { Eye } from "./icons/eye.mjs";
import { MousePointer2 } from "./icons/mouse-pointer-2.mjs";
import { Gauge } from "./icons/gauge.mjs";
import { Accessibility } from "./icons/accessibility.mjs";
import { Languages } from "./icons/languages.mjs";
import { SlidersHorizontal } from "./icons/sliders-horizontal.mjs";
import { Info } from "./icons/info.mjs";
import { Puzzle } from "./icons/puzzle.mjs";
// Sound icons (2026-11-27, Sammy: "grab the animated icons from the library"): kept here, not as icons/*.mjs, so no jar.mn
// change (and no full PGO rebuild) was needed. Same Pulsoicon data (ISC), copied from pulsoicon-core 6.2.0 dist/icons.
import { icon } from "./icon.mjs";
const Volume2 = icon("Volume2", "volume-2", {
    nodes: [
        [
            "path",
            {
                d: "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z",
            },
            { r: "press", a: 0.06, o: [6, 12] },
        ],
        ["path", { d: "M16 9a5 5 0 0 1 0 6" }, { r: "draw", d: 0.1, o: [16.5, 12] }],
        ["path", { d: "M19.364 18.364a9 9 0 0 0 0-12.728" }, { r: "draw", d: 0.2, o: [20.682, 12] }],
    ],
});
const ListMusic = icon("ListMusic", "list-music", {
    nodes: [
        ["path", { d: "M16 5H3" }, { r: "growX", o: [3, 12] }],
        ["path", { d: "M11 12H3" }, { r: "growX", d: 0.05, o: [3, 12] }],
        ["path", { d: "M11 19H3" }, { r: "growX", d: 0.1, o: [3, 12] }],
        ["path", { d: "M21 16V5" }, { r: "bounce", d: 0.15, y: -1, a: 2, o: [18, 12] }],
        ["circle", { cx: "18", cy: "16", r: "3" }, { r: "bounce", d: 0.15, y: -1, a: 2, o: [18, 12] }],
    ],
});
// Solid from Tabler Icons "player-play" filled (MIT, Copyright (c) 2020-2026 Paweł Kuna).
const Play = icon("Play", "play", {
    nodes: [["path", { d: "M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" }, { r: "pop", a: 0.3, o: [13.001, 12] }]],
    solid: [["path", { d: "M6 4v16a1 1 0 0 0 1.524 .852l13 -8a1 1 0 0 0 0 -1.704l-13 -8a1 1 0 0 0 -1.524 .852z", stroke: "none" }, { r: "pop", a: 0.3, o: [13.001, 12] }]],
});
const Pause = icon("Pause", "pause", {
    nodes: [
        ["rect", { x: "14", y: "3", width: "5", height: "18", rx: "1" }, { r: "grow", d: 0.08, o: [16.5, 21] }],
        ["rect", { x: "5", y: "3", width: "5", height: "18", rx: "1" }, { r: "grow", o: [7.5, 21] }],
    ],
});
const SkipForward = icon("SkipForward", "skip-forward", {
    nodes: [
        ["path", { d: "M21 4v16" }, { r: "jelly", d: 0.1, o: [21, 12] }],
        ["path", { d: "M6.029 4.285A2 2 0 0 0 3 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z" }, { r: "slide", x: 1, a: 2, o: [10, 12] }],
    ],
});
const SkipBack = icon("SkipBack", "skip-back", {
    nodes: [
        ["path", { d: "M17.971 4.285A2 2 0 0 1 21 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z" }, { r: "slide", x: -1, a: 2, o: [14, 12] }],
        ["path", { d: "M3 20V4" }, { r: "jelly", d: 0.1, o: [3, 12] }],
    ],
});
const Shuffle = icon("Shuffle", "shuffle", {
    nodes: [
        ["path", { d: "m18 14 4 4-4 4" }, { r: "slide", x: 1, a: 1.5, o: [17.15, 18] }],
        ["path", { d: "m18 2 4 4-4 4" }, { r: "slide", d: 0.1, x: 1, a: 1.5, o: [12, 10] }],
        ["path", { d: "M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22" }, { r: "slide", d: 0.1, x: 1, a: 1.5, o: [12, 10] }],
        ["path", { d: "M2 6h1.972a4 4 0 0 1 3.6 2.2" }, { r: "slide", d: 0.1, x: 1, a: 1.5, o: [12, 10] }],
        ["path", { d: "M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45" }, { r: "slide", x: 1, a: 1.5, o: [17.15, 18] }],
    ],
});

const SunMoon = icon("SunMoon", "sun-moon", {
    nodes: [
        ["path", { d: "M12 2v2" }, { r: "spin", d: 0.05, a: 45, o: [12, 12] }],
        ["path", { d: "M14.837 16.385a6 6 0 1 1-7.223-7.222c.624-.147.97.66.715 1.248a4 4 0 0 0 5.26 5.259c.589-.255 1.396.09 1.248.715" }, { r: "swing", a: 14, o: [9, 15] }],
        ["path", { d: "M16 12a4 4 0 0 0-4-4" }, { r: "swing", a: 14, o: [9, 15] }],
        ["path", { d: "m19 5-1.256 1.256" }, { r: "spin", d: 0.05, a: 45, o: [12, 12] }],
        ["path", { d: "M20 12h2" }, { r: "spin", d: 0.05, a: 45, o: [12, 12] }],
    ],
});
const LayoutList = icon("LayoutList", "layout-list", {
    nodes: [
        ["rect", { width: "7", height: "7", x: "3", y: "3", rx: "1" }, { r: "press", o: [6.5, 6.5] }],
        ["rect", { width: "7", height: "7", x: "3", y: "14", rx: "1" }, { r: "press", d: 0.08, o: [6.5, 17.5] }],
        ["path", { d: "M14 4h7" }, { r: "growX", d: 0.1, o: [14, 12] }],
        ["path", { d: "M14 9h7" }, { r: "growX", d: 0.15, o: [14, 12] }],
        ["path", { d: "M14 15h7" }, { r: "growX", d: 0.2, o: [14, 12] }],
        ["path", { d: "M14 20h7" }, { r: "growX", d: 0.25, o: [14, 12] }],
    ],
});

const Sparkles = icon("Sparkles", "sparkles", {
    nodes: [
        [
            "path",
            {
                d: "M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z",
            },
            { r: "twinkle", a: 20, o: [12, 12] },
        ],
        ["path", { d: "M20 2v4" }, { r: "twinkle", d: 0.1, o: [20, 4] }],
        ["path", { d: "M22 4h-4" }, { r: "twinkle", d: 0.1, o: [20, 4] }],
        ["circle", { cx: "4", cy: "20", r: "2" }, { r: "pop", d: 0.2, o: [4, 20] }],
    ],
});

export const ICONS = {
  "sparkles": Sparkles,
  "sun-moon": SunMoon,
  "layout-list": LayoutList,
  "volume-2": Volume2,
  "list-music": ListMusic,
  "play": Play,
  "pause": Pause,
  "skip-forward": SkipForward,
  "skip-back": SkipBack,
  "shuffle": Shuffle,
  "puzzle": Puzzle,
  "settings": Settings,
  "download": Download,
  "clock": Clock,
  "plus": Plus,
  "x": X,
  "check": Check,
  "palette": Palette,
  "panel-left": PanelLeft,
  "keyboard": Keyboard,
  "blocks": Blocks,
  "user": User,
  "search": Search,
  "lock": Lock,
  "key-round": KeyRound,
  "eye": Eye,
  "mouse-pointer-2": MousePointer2,
  "gauge": Gauge,
  "accessibility": Accessibility,
  "languages": Languages,
  "sliders-horizontal": SlidersHorizontal,
  "info": Info,
};
