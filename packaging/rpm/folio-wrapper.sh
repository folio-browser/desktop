#!/bin/sh
set -eu
APPDIR=/usr/lib64/folio
export MOZ_APP_REMOTINGNAME=folio
export MOZ_APP_DATA="${XDG_DATA_HOME:-$HOME/.local/share}/folio-rpm"
export MOZ_ENABLE_WAYLAND=1
if [ -n "${WAYLAND_DISPLAY:-}" ]; then
  unset GDK_BACKEND
fi
exec "$APPDIR/folio" "$@"
