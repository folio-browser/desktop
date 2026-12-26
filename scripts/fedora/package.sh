#!/bin/bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORKSPACE="${FOLIO_BUILD_DIR:-$HOME/folio-dev}"
BASE="$(cat "${REPO_ROOT}/build/BASE")"
OBJ_NAME="$(echo "${BASE}" | cut -d. -f1)"
SRC="${WORKSPACE}/src/firefox-${BASE}"
PKGDIR="${WORKSPACE}/packages"

mkdir -p "${PKGDIR}"
cd "${SRC}"
if [ -f "${WORKSPACE}/env.sh" ]; then
  source "${WORKSPACE}/env.sh"
fi
export PATH="$HOME/.cargo/bin:$PATH"

./mach --no-interactive package

ARCHIVE="$(find "${WORKSPACE}/src/obj-${OBJ_NAME}/dist" -maxdepth 1 -name '*.tar.*' -printf '%T@ %p\n' | sort -rn | head -1 | cut -d' ' -f2-)"
if [ -z "${ARCHIVE}" ]; then
  echo "mach package did not produce an archive in ${WORKSPACE}/src/obj-${OBJ_NAME}/dist" >&2
  exit 1
fi
cp -a "${ARCHIVE}" "${PKGDIR}/"
(cd "${PKGDIR}" && sha256sum "$(basename "${ARCHIVE}")" > "$(basename "${ARCHIVE}").sha256")
echo "Package: ${PKGDIR}/$(basename "${ARCHIVE}")"
cat "${PKGDIR}/$(basename "${ARCHIVE}").sha256"
