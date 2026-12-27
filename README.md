<div align="center">

<img src=".github/assets/icon.png" width="104" alt="Folio browser logo">

# Folio browser

**The last browser you'll try.**<br>
The best of every browser. Private by default. Colored by your wallpaper.

[![Latest release](https://img.shields.io/github/v/release/folio-browser/desktop?include_prereleases&label=latest&color=8fb4e8&style=for-the-badge)](https://github.com/folio-browser/desktop/releases)
[![Built on Firefox 162](https://img.shields.io/badge/built%20on-Firefox%20162-7fd8a8?style=for-the-badge)](https://folio-browser.github.io/#privacy)
[![License: MPL 2.0](https://img.shields.io/badge/license-MPL%202.0-f0c36b?style=for-the-badge)](LICENSE)

[**Download**](https://folio-browser.github.io/#download) · [**Website**](https://folio-browser.github.io) · [**Changelog**](https://folio-browser.github.io/changelog) · [**Discord**](https://discord.gg/NCdM68y3Xa) · [**Reddit**](https://www.reddit.com/r/FolioBrowser/) · [**Support ♥**](https://ko-fi.com/sammynashed)

<br>

<img src=".github/assets/hero.webp" alt="Folio browser on Linux: a new tab with the time over red mountains at sunset, and a sidebar with essentials and tabs in the same red" width="100%">

</div>

<br>

Folio is a free, open-source web browser built on Firefox 162, for **Windows**, **Linux** and **Android**. Tabs live in a
sidebar, work and home live in separate spaces, ads are blocked from the first minute, and everything takes its colors from
your wallpaper.

| Get Folio | |
| --- | --- |
| **Windows** 10 and 11 | [Folio-Setup.exe](https://github.com/folio-browser/desktop/releases/download/v0.5.4b/Folio-Setup.exe) |
| **Linux** 64-bit | [Folio-linux-x86_64.tar.xz](https://github.com/folio-browser/desktop/releases/download/v0.5.4b/Folio-linux-x86_64.tar.xz) |
| **Android** 8 and newer, early beta | [Folio-android.apk](https://github.com/folio-browser/android/releases/download/v0.3b/Folio-android.apk) |

Folio is in beta and updates itself. The Windows installer isn't signed with a paid certificate yet, so SmartScreen shows a
warning the first time: choose **More info**, then **Run anyway**.

## Spaces

Work, study and home, each with its own tabs, wallpaper, colors and sign-ins. One click, and the whole window changes with you.

<img src=".github/assets/spaces.webp" alt="Three Folio windows: Personal in blue, Work in red and Study in green, each colored by its own wallpaper" width="100%">

## Less clicking

<table>
<tr>
<td width="50%"><img src=".github/assets/peek.webp" alt="A Wikipedia link open in a floating card above the page it came from"><br><b>Peek</b><br>Alt-click a link. It floats; your page stays.</td>
<td width="50%"><img src=".github/assets/split.webp" alt="Two Wikipedia pages side by side in one Folio window"><br><b>Split view</b><br>Drag a tab onto the page. Up to four, side by side.</td>
</tr>
<tr>
<td width="50%"><img src=".github/assets/command.webp" alt="Folio's command bar listing actions and open tabs for the letters spl"><br><b>Command bar</b><br>Ctrl+K finds any tab, space or action.</td>
<td width="50%"><img src=".github/assets/mods.webp" alt="The Mods page in Folio's settings with the Wikipedia Reader mod"><br><b>Mods</b><br>Restyle websites and Folio itself. <a href="https://github.com/folio-browser/mods">Make your own</a>.</td>
</tr>
</table>

## Everything else you'd want

- **Blockers built in.** Ads, trackers, cookie popups and adult sites, with no extension. Each one has its own switch.
- **Websites in your colors.** Sites take the wallpaper's colors too, WhatsApp Web included.
- **See-through.** Your desktop shows through the browser and the page.
- **Four layouts.** Vertical, Horizontal, Compact, and Island, where the address bar floats over the page.
- **Little Folio.** A link from another app opens in one small window. Keep it, or save it for later.
- **Folders and essentials.** Group tabs by dropping one on another, and keep your favorite sites at the top.
- **Folio Sync.** Scan a code, and spaces, bookmarks, history and open tabs follow you. No account, encrypted before they leave.
- **Your keys.** Every shortcut can be changed.
- **Firefox add-ons work,** straight from addons.mozilla.org.
- **Bring your things.** Import bookmarks, history and passwords from your old browser, and spaces and folders from Arc.
- **No telemetry.** [See what Folio contacts, and what it never does](https://folio-browser.github.io/#privacy).

## Claude in Folio, and agents

Switch it on in Settings › AI, and Claude Code can use Folio in tabs of its own: real clicks, no passwords or card numbers, and a
Stop button. Agents go further and look after a YouTube channel, an Instagram page or any site while you browse.

<img src=".github/assets/agents.webp" alt="An agent has filled in a post, and Folio asks before it presses Schedule" width="100%">

- **Plans your posts** from a folder you pick, on the days you pick.
- **Answers comments** and reports the numbers.
- **Asks before it posts,** unless you let it post by itself. Deleting always asks.
- **Your choice of AI:** Claude Code, or a model running on your own computer.

Both are off until you turn them on.

## On your phone

<img src=".github/assets/phone.webp" align="right" width="360" alt="Folio for Android: the sidebar with spaces and tabs, and a Wikipedia page in the wallpaper's colors">

The sidebar, spaces, folders and blockers, in your pocket. Folio for Android is an early beta, and it syncs with your computer.

[Folio for Android](https://github.com/folio-browser/android)

<br clear="right">

## Memory

Six Firefox-based browsers opened the same 8 sites, 5 rounds each, on the same Linux laptop on December 16, 2026. Every browser
ran its default setup. Folio 0.3b used the least memory of the six.

| Browser | Memory (PSS, mean) | CPU time |
| --- | ---: | ---: |
| **Folio 0.3b** | **1185 MB** | **19.0 s** |
| Waterfox 153.9 | 1229 MB | 32.0 s |
| LibreWolf 160.0.1 | 1266 MB | 22.4 s |
| Floorp 12.21.5 | 1312 MB | 31.1 s |
| Firefox 161.0.1 | 1379 MB | 33.8 s |
| Zen 1.26b | 1557 MB | 48.2 s |

Chrome and other Chromium browsers used less in a separate test. Both tests, with the method, raw data and scripts:
[folio-browser.github.io/benchmarks](https://folio-browser.github.io/benchmarks).

## Fork it, build it

Folio is free and open source under the [Mozilla Public License 2.0](LICENSE), like Firefox. You're welcome to fork it.
If you ship your own browser from it, give it its own name and logo: "Folio" and the F mark identify this project.

This repository holds **Folio's changes**, not all of Firefox:

| Path | What it is |
| --- | --- |
| `source/` | Folio's own code (sidebar, settings, new tab, theming, welcome tour, branding, blocker), copied into the Firefox tree as-is. |
| `patches/` | Every change Folio makes to Firefox's own files, one patch per file. |
| `folio-upstream-changes.patch` | The same patches as one file. |
| `build/` | The build config (`mozconfig`) and the scripts that apply everything to a Firefox release. `build/BASE` names the Firefox version. |

**To build:**

1. Download the Firefox source for the version in `build/BASE` from
   `https://archive.mozilla.org/pub/firefox/releases/<version>/source/` and unpack it.
2. Copy `source/` over the unpacked tree, then apply the patches: `patch -p1 < folio-upstream-changes.patch`
3. Copy `build/mozconfig` to the tree as `mozconfig` and run `./mach build`
   ([Firefox's build docs](https://firefox-source-docs.mozilla.org/setup/)).

`build/rebase.sh` and `build/release.sh` automate this when moving Folio onto a new Firefox release; change the paths at the
top of each script for your machine.

## Contributors

- Sanjai M S — UI fixes and testing.

## About Folio

No company, no ads, no investors. If Folio made your browser feel like home, you can
[help keep it going on Ko-fi](https://ko-fi.com/sammynashed) ♥. Bugs and ideas are welcome in
[Issues](https://github.com/folio-browser/desktop/issues), on [r/FolioBrowser](https://www.reddit.com/r/FolioBrowser/) and in the
[Discord](https://discord.gg/NCdM68y3Xa).

## Licenses

Folio's code is under the [Mozilla Public License 2.0](LICENSE). Its ad blocker uses uBlock Origin's filter lists and runs
uBlock Origin's scriptlets (converted in `source/browser/components/folio-settings/blocker/`); uBlock Origin is GPLv3, source
at https://github.com/gorhill/uBlock. The typing sounds are recordings from [Mechvibes](https://github.com/hainguyents13/mechvibes)
(MIT; the license ships next to them in `source/browser/components/folio-settings/sounds/`).

Folio is not made by or affiliated with Mozilla. Firefox is a trademark of the Mozilla Foundation.

<details>
<summary>Picture credits</summary>

- [Misty morning by Bohinj lake](https://commons.wikimedia.org/wiki/File:Misty_morning_by_Bohinj_lake.jpg) by ufoncz, CC BY 2.0
- [Verkhoyansk Range, Republic of Sakha (Yakutia), Russia - 2019](https://commons.wikimedia.org/wiki/File:Verkhoyansk_Range,_Republic_of_Sakha_(Yakutia),_Russia_-_2019.jpg) by Ilya Varlamov, CC BY-SA 3.0
- [Wooden staircase steps in the forest of Hallasan Park Eorimok Trail at dusk on Jeju Island in South Korea](https://commons.wikimedia.org/wiki/File:Wooden_staircase_steps_in_the_forest_of_Hallasan_Park_Eorimok_Trail_at_dusk_on_Jeju_Island_in_South_Korea.jpg) by Basile Morin, CC BY-SA 4.0
- [Lake Tahoe at morning - 7-2023](https://commons.wikimedia.org/wiki/File:Lake_Tahoe_at_morning_-_7-2023.jpg) by John D., CC BY 2.0
- [Lake Geneva from Chillon Castle](https://commons.wikimedia.org/wiki/File:Lake_Geneva_from_Chillon_Castle.jpg) by Dmitry A. Mottl, CC BY-SA 4.0
- [Baumsilhouetten am Uetliberg mit Novembernebel und Sonnenstrahlen](https://commons.wikimedia.org/wiki/File:Baumsilhouetten_am_Uetliberg_mit_Novembernebel_und_Sonnenstrahlen.jpg) by Kuhnmi, CC BY-SA 4.0
- [Lake Lesina at sunset](https://commons.wikimedia.org/wiki/File:Lake_Lesina_at_sunset.jpg) by Albus65, CC BY-SA 4.0
- [Schenna (IT), Abenddämmerung -- 2026 -- 4135](https://commons.wikimedia.org/wiki/File:Schenna_(IT),_Abendd%C3%A4mmerung_--_2026_--_4135.jpg) by Dietmar Rabich, CC BY-SA 4.0

The pictures are cropped by the window; the Wikipedia pages shown are CC BY-SA 4.0.

</details>
