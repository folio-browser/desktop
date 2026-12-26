#!/bin/bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORKSPACE="${FOLIO_BUILD_DIR:-$HOME/folio-dev}"
BASE="$(cat "${REPO_ROOT}/build/BASE")"
SRC="${WORKSPACE}/src/firefox-${BASE}"
TARBALL="${WORKSPACE}/src/firefox-${BASE}.source.tar.xz"
URL="https://archive.mozilla.org/pub/firefox/releases/${BASE}/source/firefox-${BASE}.source.tar.xz"
MOZCONFIG="${1:-${REPO_ROOT}/build/mozconfig.fedora}"
LOGDIR="${WORKSPACE}/logs"
PATCH_LOG="${LOGDIR}/patch.log"
MARKER="${SRC}/.folio-applied"
CSS_PATCH="${REPO_ROOT}/patches/browser_themes_shared_browser-shared.css.patch"
CSS_TARGET="${SRC}/browser/themes/shared/browser-shared.css"

mkdir -p "${WORKSPACE}/src" "${LOGDIR}" "${WORKSPACE}/packages" "${WORKSPACE}/profile-dev"

compute_fingerprint() {
  (cd "${REPO_ROOT}" && {
    echo "base=${BASE}"
    sha256sum folio-upstream-changes.patch patches/browser_themes_shared_browser-shared.css.patch build/BASE 2>/dev/null
    find source -type f -not -name '*.pyc' -not -path '*/__pycache__/*' -printf '%P %s\n' | LC_ALL=C sort
  }) | sha256sum | awk '{print $1}'
}

restore_folio_css() {
  python3 - "$CSS_PATCH" "$CSS_TARGET" <<'PY'
import sys, pathlib
patch, target = sys.argv[1], sys.argv[2]
lines = pathlib.Path(patch).read_text().splitlines()
starts = [i for i,l in enumerate(lines) if l.startswith('@@')]
if not starts:
    print('No hunks in CSS patch', file=sys.stderr); sys.exit(2)
block = [l[1:] for l in lines[starts[-1]+1:] if l.startswith('+')]
needed = ['#folio-sidebar', '.folio-ess-icon', '#folio-space-badge', '/* ---- Folio: Arc-style window', '#folio-spaces', '--folio-accent', 'backdrop-filter']
t = pathlib.Path(target)
cur = t.read_text() if t.exists() else ''
marker = '/* ---- Folio: Arc-style window'
if cur.count(marker) > 1:
    cur = cur.split(marker)[0]
if any(s not in cur for s in needed):
    # strip any partial Folio block
    if marker in cur:
        cur = cur.split(marker)[0]
    anchor = '/* Bookmarks roots menu-items */'
    text = '\n'.join(block) + '\n'
    if anchor in cur:
        cur = cur.replace(anchor, text + anchor, 1)
    else:
        if not cur.endswith('\n'): cur += '\n'
        cur += text
    t.write_text(cur)
    cur = t.read_text()
missing = [s for s in needed if s not in cur]
line_count = len(cur.splitlines())
if missing or line_count < 4000 or cur.count(marker) != 1:
    print(f'CSS integrity failed missing={missing} lines={line_count} markers={cur.count(marker)}', file=sys.stderr)
    sys.exit(1)
print(f'CSS integrity ok lines={line_count}')
PY
}

if [ ! -f "${TARBALL}" ]; then
  echo "Downloading Firefox ${BASE} source"
  curl -fL --retry 5 -C - -o "${TARBALL}" "${URL}"
fi

if [ ! -f "${SRC}/mach" ]; then
  echo "Extracting Firefox ${BASE} into ${SRC}"
  mkdir -p "${SRC}"
  tar -xJf "${TARBALL}" -C "${SRC}" --strip-components=1
  rm -f "${MARKER}"
fi

FINGERPRINT="$(compute_fingerprint)"
if [ -f "${MARKER}" ]; then
  STORED="$(cat "${MARKER}")"
  if [ "${STORED}" = "${FINGERPRINT}" ] && restore_folio_css >/dev/null 2>&1; then
    cp "${MOZCONFIG}" "${SRC}/mozconfig"
    echo "Prepared tree: ${SRC} (up to date)"
    exit 0
  fi
  echo "Folio patch/state out of date or integrity check failed; reapplying"
  rm -f "${MARKER}"
fi

cd "${SRC}"
echo "Applying Folio source overlay"
cp -a "${REPO_ROOT}/source/." .

echo "Applying Folio patches (excluding browser-shared.css, restored separately)"
: > "${LOGDIR}/patch-rejects.log"
set +e
patch -p1 --forward --no-backup-if-mismatch -r "${LOGDIR}/patch-rejects.log" \
  --exclude=browser/themes/shared/browser-shared.css \
  < "${REPO_ROOT}/folio-upstream-changes.patch" > "${PATCH_LOG}" 2>&1
PATCH_STATUS=$?
set -e

if grep -qE '^Hunk .* FAILED|^can.t find file|^patch .* does not apply' "${PATCH_LOG}"; then
  echo "Patch failed; see ${PATCH_LOG} and ${LOGDIR}/patch-rejects.log" >&2
  exit 1
fi
REJECT_FILES="$(awk '/^--- / {print $2}' "${LOGDIR}/patch-rejects.log" | sort -u || true)"
if [ -n "${REJECT_FILES}" ]; then
  # Tolerate idempotent reapplication where patch reports only reversed/already-applied hunks.
  if grep -q 'Reversed (or previously applied) patch detected' "${PATCH_LOG}"      && ! grep -qE '^Hunk .* FAILED|^can.t find file|^patch .* does not apply' "${PATCH_LOG}"; then
    echo "All rejected hunks were already applied (idempotent reapply); continuing"
  else
    echo "Rejected hunks; see ${PATCH_LOG} and ${LOGDIR}/patch-rejects.log" >&2
    exit 1
  fi
fi

echo "Restoring Folio browser-shared.css"
restore_folio_css

echo "${FINGERPRINT}" > "${MARKER}"

echo "Copying mozconfig: ${MOZCONFIG}"
cp "${MOZCONFIG}" "${SRC}/mozconfig"
echo "Prepared tree: ${SRC}"
