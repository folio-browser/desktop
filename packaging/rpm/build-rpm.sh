#!/bin/bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORKSPACE="${FOLIO_BUILD_DIR:-$HOME/folio-dev}"
VERSION="$(cat "${REPO_ROOT}/build/BASE")"
PKGDIR="${WORKSPACE}/packages"
RPMBUILD="${WORKSPACE}/rpmbuild"
RPMDIR="${REPO_ROOT}/packaging/rpm"

for d in BUILD RPMS SOURCES SPECS SRPMS; do
  mkdir -p "${RPMBUILD}/${d}"
done

ARCHIVE="$(find "${PKGDIR}" -maxdepth 1 -type f \( -name 'firefox-*.tar.xz' -o -name 'folio-*.tar.xz' \) -printf '%T@ %p\n' | sort -rn | head -1 | cut -d' ' -f2-)"
if [ -z "${ARCHIVE}" ]; then
  echo "No mach package archive found in ${PKGDIR}; run scripts/fedora/package.sh first" >&2
  exit 1
fi

SOURCE0="${RPMBUILD}/SOURCES/folio-${VERSION}.linux-x86_64.tar.xz"
if [ "${ARCHIVE}" != "${SOURCE0}" ]; then
  echo "Preparing Source0 from ${ARCHIVE}"
  TMPDIR="$(mktemp -d "${WORKSPACE}/rpm-src.XXXXXX")"
  mkdir -p "${TMPDIR}/extract"
  tar -xf "${ARCHIVE}" -C "${TMPDIR}/extract"
  TOP="$(find "${TMPDIR}/extract" -mindepth 1 -maxdepth 1 -type d | head -1)"
  mkdir -p "${TMPDIR}/firefox"
  cp -a "${TOP}/." "${TMPDIR}/firefox/"
  tar -cJf "${SOURCE0}" -C "${TMPDIR}" firefox
  rm -rf "${TMPDIR}"
fi

tar -czf "${RPMBUILD}/SOURCES/folio-icons.tar.gz" -C "${RPMDIR}" icons
cp "${RPMDIR}/folio.desktop" "${RPMDIR}/folio-mime.xml" "${RPMDIR}/folio.appdata.xml" \
   "${RPMDIR}/folio-wrapper.sh" "${REPO_ROOT}/LICENSE" "${RPMBUILD}/SOURCES/"
cp "${RPMDIR}/folio.spec" "${RPMBUILD}/SPECS/"

echo "Building RPM for Folio ${VERSION}"
rpmbuild -bb --define "_topdir ${RPMBUILD}" --define "_build_id_links none" \
  "${RPMBUILD}/SPECS/folio.spec" 2>&1 | tee "${WORKSPACE}/logs/rpmbuild.log"

BUILT="$(find "${RPMBUILD}/RPMS" -name 'folio-*.rpm' -printf '%T@ %p\n' | sort -rn | head -1 | cut -d' ' -f2-)"
cp -a "${BUILT}" "${PKGDIR}/"
(cd "${PKGDIR}" && sha256sum "$(basename "${BUILT}")" > "$(basename "${BUILT}").sha256")

echo "RPM: ${PKGDIR}/$(basename "${BUILT}")"
echo "Checking package contents"
rpm -qpl "${BUILT}" | head -30
echo "Checking dependencies"
rpm -qpR "${BUILT}"
echo "Running rpmlint"
rpmlint "${BUILT}" || true
cat "${PKGDIR}/$(basename "${BUILT}").sha256"
