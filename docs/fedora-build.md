# Folio Browser on Fedora 45 (native build and RPM packaging)

## Prerequisites

- Fedora 45 x86_64 (GNOME/Wayland; NVIDIA proprietary driver is supported but untouched by these scripts)
- 8+ CPU threads, 16+ GiB RAM (8 GiB zram swap recommended), 60+ GiB free disk
- Trusted Fedora repositories (`fedora`, `updates`) plus Rust crates.io for `cbindgen` and GitHub releases for WASI SDK 34.0
- Firefox base version: `build/BASE` (162.0.1)

Install dependencies (uses `sudo` or `pkexec`; builds themselves never use sudo):

```bash
scripts/fedora/setup.sh
source ~/folio-dev/env.sh
```

This installs minimal Fedora development packages, `cbindgen >= 0.29.4` in `~/.cargo/bin`, and WASI SDK 34.0 in `~/folio-dev/wasi/`. WASI SDK 34 ships clang 23.1, matching Fedora 45's clang 23 and Rust 1.100 (LLVM 23.1.8). Fedora's own clang lacks `wasm32` compiler-rt builtins, so `mozconfig.fedora` points `WASM_CC`/`WASM_CXX` at the SDK clang while host compilation uses Fedora clang.

## Paths

| Path | Purpose |
| --- | --- |
| `~/folio-dev/src/firefox-162.0.1` | Firefox source tree with Folio overlay and patches applied |
| `~/folio-dev/src/obj-162` | `mach` object directory and `dist/bin/firefox` |
| `~/folio-dev/wasi/wasi-sdk-34.0-x86_64-linux` | WASI SDK sysroot and wasm clang |
| `~/folio-dev/profile-dev` | Dedicated development profile (never touches existing browser profiles) |
| `~/folio-dev/logs` | Build, patch, RPM and smoke-test logs |
| `~/folio-dev/packages` | `mach package` archive, RPM and SHA-256 checksums |
| `~/folio-dev/rpmbuild` | `rpmbuild` workspace |

Generated trees, objects, logs and packages live outside the Git repository.

## Initial source build

```bash
scripts/fedora/prepare.sh
scripts/fedora/build.sh build
scripts/fedora/run.sh
```

`prepare.sh` downloads the exact Firefox version from `build/BASE`, unpacks it, copies `source/` over the tree and applies `folio-upstream-changes.patch`, recording a `.folio-applied` marker so subsequent runs are idempotent. It aborts on any unexpected rejected or failed hunk; the already-upstream reversed hunks in `browser/themes/shared/browser-shared.css` are logged and skipped.

`build/mozconfig.fedora` replaces the maintainer's `/mnt/ssd/firefox-build/` paths with `$HOME`-relative paths, sets `--with-libclang-path=/usr/lib64` for Fedora's libclang layout, disables PGO/cross-LTO and production auto-updates (`--disable-updater`), keeps Folio branding/WebWayland app id, and scales `-j6` to available RAM.

## Incremental development

```bash
scripts/fedora/rebuild.sh          # sync Folio source/patches/mozconfig, then mach build
scripts/fedora/build.sh build      # rebuild without re-syncing
scripts/fedora/run.sh --new-window https://example.com
scripts/fedora/package.sh          # mach package + SHA-256
scripts/fedora/smoke_test.py       # automated Marionette smoke tests
```

To run manual smoke tests in the dev profile under Wayland:

```bash
MOZ_ENABLE_WAYLAND=1 scripts/fedora/run.sh about:folio
```

`smoke_test.py` checks startup, tabs, `about:folio` settings, sidebar visibility, spaces, built-in extensions, WebGL and GPU acceleration.

## Troubleshooting

- **`Cannot find libclang`**: Fedora installs `libclang.so` in `/usr/lib64`; ensure `--with-libclang-path=/usr/lib64` is in `mozconfig`.
- **WASM linker cannot find `libclang_rt.builtins.a`**: install `lld` and point `WASM_CC`/`WASM_CXX` to WASI SDK 34's clang.
- **`Cannot find cbindgen`**: `cargo install cbindgen --locked` and ensure `~/.cargo/bin` is on `PATH`.
- **`Package 'ice'/'sm' not found`**: install `libICE-devel` and `libSM-devel`.
- **Patch failures after updating `build/BASE`**: inspect `~/folio-dev/logs/patch.log` and `patch-rejects.log`; resolve rejects, regenerate `folio-upstream-changes.patch` with `build/make-patchset.sh` (adjust paths first), then re-run `prepare.sh` on a fresh tree.
- **OOM during link**: lower `MOZ_MAKE_FLAGS` to `-j4` and keep PGO/LTO off for development.

## Native RPM packaging

```bash
scripts/fedora/package.sh
packaging/rpm/build-rpm.sh
RPM=$(ls -t ~/folio-dev/packages/folio-*.rpm | head -1)
rpm -qpl "$RPM"
rpm -qpR "$RPM"
rpmlint "$RPM"
sudo dnf install "$RPM"
```

The RPM installs the browser runtime into `/usr/lib64/folio`, `/usr/bin/folio`, the `io.github.folio_browser.Folio.desktop` launcher, hicolor PNG/SVG icons, MIME package and `~/.local/share/folio-rpm` isolation via `MOZ_APP_DATA` in the wrapper. It never overwrites `~/.local/opt/folio` or Firefox's `~/.mozilla/firefox` profiles.

Upgrade: `sudo dnf upgrade ~/folio-dev/packages/folio-*.rpm`
Remove: `sudo dnf remove folio` (user profile data stays in `~/.local/share/folio-rpm`; remove it manually if desired).

Verify launcher integration with `gtk-launch io.github.folio_browser.Folio`, then run `scripts/fedora/smoke_test.py --binary /usr/bin/folio --profile ~/.local/share/folio-rpm`.

## Contribution workflow

1. Sync with upstream: `git fetch upstream && git merge --ff-only upstream/main`.
2. Create a topic branch (`chore/fedora-build-environment`, `feat/fedora-rpm-packaging`).
3. Keep generated trees, objects and logs out of the repository.
4. Run `scripts/fedora/build.sh build`, `scripts/fedora/smoke_test.py`, `packaging/rpm/build-rpm.sh` and `rpmlint`.
5. Commit only source, scripts, packaging, CI and documentation; push to `origin` (your fork). Open PRs against `folio-browser/desktop` without merging directly into upstream.
