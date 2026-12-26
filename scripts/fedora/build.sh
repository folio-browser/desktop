#!/bin/bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORKSPACE="${FOLIO_BUILD_DIR:-$HOME/folio-dev}"
BASE="$(cat "${REPO_ROOT}/build/BASE")"
SRC="${WORKSPACE}/src/firefox-${BASE}"
LOGDIR="${WORKSPACE}/logs"

mkdir -p "${LOGDIR}"
if [ ! -f "${SRC}/mozconfig" ]; then
  "${REPO_ROOT}/scripts/fedora/prepare.sh"
fi

cd "${SRC}"
if [ -f "${WORKSPACE}/env.sh" ]; then
  source "${WORKSPACE}/env.sh"
fi
export PATH="$HOME/.cargo/bin:$PATH"

START="$(date +%s)"
set +e
./mach --no-interactive "$@" 2>&1 | tee "${LOGDIR}/mach-$(date +%Y%m%d-%H%M%S).log"
STATUS="${PIPESTATUS[0]}"
set -e
echo "mach $* finished in $(( $(date +%s) - START ))s (exit ${STATUS})"
exit "${STATUS}"
