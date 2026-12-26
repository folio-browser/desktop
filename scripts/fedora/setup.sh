#!/bin/bash
set -euo pipefail

WORKSPACE="${FOLIO_BUILD_DIR:-$HOME/folio-dev}"
WASI_VERSION="34.0"
WASI_TARBALL="wasi-sdk-${WASI_VERSION}-x86_64-linux.tar.gz"
WASI_URL="https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-${WASI_VERSION%%.*}/${WASI_TARBALL}"
WASI_DIR="${WORKSPACE}/wasi/wasi-sdk-${WASI_VERSION}-x86_64-linux"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BASE="$(cat "${REPO_ROOT}/build/BASE")"

run_privileged() {
  if [ "$(id -u)" -eq 0 ]; then
    "$@"
  elif sudo -n true 2>/dev/null; then
    sudo "$@"
  else
    pkexec "$@"
  fi
}

install_packages() {
  local missing=()
  local pkg
  for pkg in "$@"; do
    if ! rpm -q "$pkg" >/dev/null 2>&1; then
      missing+=("$pkg")
    fi
  done
  if [ "${#missing[@]}" -gt 0 ]; then
    echo "Installing Fedora packages: ${missing[*]}"
    run_privileged dnf install -y "${missing[@]}"
  fi
}

echo "Folio Fedora setup (Firefox ${BASE})"
echo "Workspace: ${WORKSPACE}"

install_packages \
  git curl tar xz gzip bzip2 unzip make \
  gcc gcc-c++ clang clang-devel lld nasm \
  rust cargo rustfmt \
  python3 python3-devel nodejs \
  gtk3-devel libICE-devel libSM-devel libxkbcommon-devel \
  alsa-lib-devel pulseaudio-libs-devel dbus-glib-devel systemd-devel \
  cairo-devel pango-devel fontconfig-devel freetype-devel libpng-devel \
  gstreamer1-devel gstreamer1-plugins-base-devel \
  mesa-libGL-devel mesa-libEGL-devel libdrm-devel \
  nss-devel nspr-devel pkgconf-pkg-config \
  rpm-build rpmlint

export PATH="$HOME/.cargo/bin:$PATH"
if ! command -v cbindgen >/dev/null 2>&1 || [ "$(cbindgen --version | awk '{print $2}')" \< "0.29.4" ]; then
  echo "Installing cbindgen via cargo"
  cargo install cbindgen --locked
fi

mkdir -p "${WORKSPACE}/src" "${WORKSPACE}/logs" "${WORKSPACE}/wasi" "${WORKSPACE}/packages" "${WORKSPACE}/profile-dev"

if [ ! -d "${WASI_DIR}/share/wasi-sysroot" ]; then
  echo "Downloading WASI SDK ${WASI_VERSION}"
  curl -fL --retry 5 -C - -o "${WORKSPACE}/wasi/${WASI_TARBALL}" "${WASI_URL}"
  tar -xzf "${WORKSPACE}/wasi/${WASI_TARBALL}" -C "${WORKSPACE}/wasi"
fi

cat > "${WORKSPACE}/env.sh" <<EOF
export FOLIO_BUILD_DIR="${WORKSPACE}"
export FOLIO_WASI_SDK="${WASI_DIR}"
export PATH="\$HOME/.cargo/bin:\$PATH"
EOF

echo "Setup complete. Source ${WORKSPACE}/env.sh before building."
