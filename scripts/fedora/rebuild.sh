#!/bin/bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORKSPACE="${FOLIO_BUILD_DIR:-$HOME/folio-dev}"
BASE="$(cat "${REPO_ROOT}/build/BASE")"
OBJ_NAME="$(echo "${BASE}" | cut -d. -f1)"
SRC="${WORKSPACE}/src/firefox-${BASE}"
OBJ="${WORKSPACE}/src/obj-${OBJ_NAME}"
MOZCONFIG="${1:-${REPO_ROOT}/build/mozconfig.fedora}"

"${REPO_ROOT}/scripts/fedora/prepare.sh" "${MOZCONFIG}"

if [ ! -f "${OBJ}/Makefile" ]; then
  "${REPO_ROOT}/scripts/fedora/build.sh" configure
fi

cd "${SRC}"
"${REPO_ROOT}/scripts/fedora/build.sh" build
