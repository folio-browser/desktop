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

mkdir -p "${WORKSPACE}/src" "${LOGDIR}" "${WORKSPACE}/packages" "${WORKSPACE}/profile-dev"

if [ ! -f "${TARBALL}" ]; then
  echo "Downloading Firefox ${BASE} source"
  curl -fL --retry 5 -C - -o "${TARBALL}" "${URL}"
fi

if [ ! -f "${SRC}/mach" ]; then
  echo "Extracting Firefox ${BASE} into ${SRC}"
  mkdir -p "${SRC}"
  tar -xJf "${TARBALL}" -C "${SRC}" --strip-components=1
fi

cd "${SRC}"
MARKER="${SRC}/.folio-applied"
if [ -f "${MARKER}" ]; then
  echo "Folio overlay and patches already applied"
  cp "${MOZCONFIG}" "${SRC}/mozconfig"
  echo "Prepared tree: ${SRC}"
  exit 0
fi

echo "Applying Folio source overlay"
cp -a "${REPO_ROOT}/source/." .

echo "Applying Folio patches"
: > "${LOGDIR}/patch-rejects.log"
set +e
patch -p1 --forward --no-backup-if-mismatch -r "${LOGDIR}/patch-rejects.log" \
  < "${REPO_ROOT}/folio-upstream-changes.patch" > "${PATCH_LOG}" 2>&1
PATCH_STATUS=$?
set -e

if grep -qE '^Hunk .* FAILED|^can.t find file|^patch .* does not apply' "${PATCH_LOG}"; then
  echo "Patch failed; see ${PATCH_LOG} and ${LOGDIR}/patch-rejects.log" >&2
  exit 1
fi
REJECT_FILES="$(awk '/^--- / {print $2}' "${LOGDIR}/patch-rejects.log" | sort -u)"
if [ -n "${REJECT_FILES}" ]; then
  if [ "${REJECT_FILES}" = "browser/themes/shared/browser-shared.css" ] \
     && grep -q 'Reversed (or previously applied) patch detected' "${PATCH_LOG}"; then
    echo "Skipping already-applied upstream hunks in browser/themes/shared/browser-shared.css"
  else
    echo "Rejected hunks; see ${PATCH_LOG} and ${LOGDIR}/patch-rejects.log" >&2
    exit 1
  fi
fi
touch "${MARKER}"

echo "Copying mozconfig: ${MOZCONFIG}"
cp "${MOZCONFIG}" "${SRC}/mozconfig"
echo "Prepared tree: ${SRC}"
