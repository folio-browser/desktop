<div align="center">

<img src=".github/assets/icon.png" width="96" alt="Folio">

# Folio

**The last browser you'll try.** A Firefox-based browser with a sidebar, spaces,
a built-in ad blocker, and a whole interface that takes its colors from your wallpaper.

[![Latest release](https://img.shields.io/github/v/release/folio-browser/desktop?include_prereleases&label=latest&color=8fb4e8&style=for-the-badge)](https://github.com/folio-browser/desktop/releases)
[![Downloads](https://img.shields.io/github/downloads/folio-browser/desktop/total?color=7fd8a8&style=for-the-badge)](https://github.com/folio-browser/desktop/releases)
[![License: MPL 2.0](https://img.shields.io/badge/license-MPL%202.0-f0c36b?style=for-the-badge)](LICENSE)
[![Windows and Linux](https://img.shields.io/badge/Windows%20%7C%20Linux-14151c?style=for-the-badge)](https://folio-browser.github.io/#download)

[**Download**](https://folio-browser.github.io/#download) · [**Website**](https://folio-browser.github.io) · [**Changelog**](https://folio-browser.github.io/changelog) · [**Community**](https://www.reddit.com/r/FolioBrowser/) · [**Discord**](https://discord.gg/NCdM68y3Xa) · [**Support ♥**](https://ko-fi.com/sammynashed)

<br>

<img src=".github/assets/hero.webp" alt="Folio's new tab: a calm F and the time over your wallpaper, the sidebar tinted to match" width="100%">

</div>

## Why Folio

Folio came out of months of browser hopping. Helium is minimal, Zen is gorgeous, Brave is private, Arc is productive, Vivaldi lets
you change everything, but each nails only one or two of those. Folio puts the best of them into one browser and fixes the
things that always bugged me.

- **Your wallpaper is the theme.** The sidebar, borders, accents and even websites (WhatsApp Web included) take their colors
  from it. Every space can have its own.
- **See-through built in.** Your desktop shows through the browser, no mods or Pywalfox needed.
- **Spaces and separate logins.** Keep uni and personal apart, down to the accounts on the same site.
- **Essentials are launchers.** Click one and you get a fresh tab, like a dock in your sidebar.
- **A new tab that stays out of the way.** No most visited, no shortcuts, no news: a calm F, the time, your wallpaper.
- **Blockers built in.** Ads, cookie popups and (optional) adult sites, with no extension needed.
- **Cozy extras.** Real mechanical keyboard typing sounds and calm background music, both off until you want them.

<table>
<tr>
<td width="50%"><img src=".github/assets/spaces.webp" alt="Spaces in Folio's sidebar"><br><b>Spaces</b>: one sidebar, many worlds, each with its own wallpaper and colors.</td>
<td width="50%"><img src=".github/assets/essentials.webp" alt="Essentials as launchers"><br><b>Essentials</b>: your favorite sites as launchers at the top of the sidebar.</td>
</tr>
<tr>
<td width="50%"><img src=".github/assets/glance.webp" alt="Peek at a link"><br><b>Peek</b>: open a link in a floating preview without leaving the page.</td>
<td width="50%"><img src=".github/assets/split.webp" alt="Split view"><br><b>Split view</b>: up to four pages side by side.</td>
</tr>
</table>

## Agents

Give your YouTube channel, your Instagram page or any site a helper that works while you browse.

<img src=".github/assets/agents.webp" alt="An agent has filled in a post and Folio asks before it presses Schedule" width="100%">

- **Plans your posts.** It takes the next picture or video from a folder you pick, on the days you pick.
- **Answers comments** and reports how the page is doing.
- **Asks before it posts.** Folio stops it at the button. You press Yes, or it waits.
- **Your choice of AI.** Claude Code, or a model running on your own computer.

## Light by design

Measured on the same 8 websites, 5 rounds each, every browser in its default setup on the same laptop
(Folio with its ad blocker, dark pages and see-through on). Lower is better.

| Browser | Memory (PSS, mean) | CPU time |
| --- | ---: | ---: |
| **Folio** | **1185 MB** | **19.0 s** |
| Waterfox | 1229 MB | 32.0 s |
| LibreWolf | 1266 MB | 22.4 s |
| Floorp | 1312 MB | 31.1 s |
| Firefox 161 | 1379 MB | 33.8 s |
| Zen 1.26 | 1557 MB | 48.2 s |

Method, raw data and scripts: [folio-browser.github.io/benchmarks](https://folio-browser.github.io/benchmarks.html).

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

## Made by one person

No company, no ads, no tracking, no investors. If Folio made your browser feel like home, you can
[help keep it going on Ko-fi](https://ko-fi.com/sammynashed) ♥. Bugs and ideas are welcome in
[Issues](https://github.com/folio-browser/desktop/issues) on [r/FolioBrowser](https://www.reddit.com/r/FolioBrowser/) or the [Discord](https://discord.gg/NCdM68y3Xa).

## Licenses

Folio's code is under the [Mozilla Public License 2.0](LICENSE). Its ad blocker uses uBlock Origin's filter lists and runs
uBlock Origin's scriptlets (converted in `source/browser/components/folio-settings/blocker/`); uBlock Origin is GPLv3, source
at https://github.com/gorhill/uBlock. Folio also ships Proton VPN's extension (GPLv3, off until you enable it). The typing sounds
are recordings from [Mechvibes](https://github.com/hainguyents13/mechvibes) (MIT; the license ships next to them in
`source/browser/components/folio-settings/sounds/`).

Folio is not made by or affiliated with Mozilla. Firefox is a trademark of the Mozilla Foundation.
