#!/bin/bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORKSPACE="${FOLIO_BUILD_DIR:-$HOME/folio-dev}"
BASE="$(cat "${REPO_ROOT}/build/BASE")"
OBJ_NAME="$(echo "${BASE}" | cut -d. -f1)"
BIN="${FOLIO_BIN:-${WORKSPACE}/src/obj-${OBJ_NAME}/dist/bin/firefox}"
PROFILE="${FOLIO_PROFILE:-${WORKSPACE}/profile-dev}"

mkdir -p "${PROFILE}"
export MOZ_ENABLE_WAYLAND=1
export XDG_SESSION_TYPE=wayland
export MOZ_APP_REMOTINGNAME=folio
unset GDK_BACKEND

exec "${BIN}" --no-remote --profile "${PROFILE}" "$@"
