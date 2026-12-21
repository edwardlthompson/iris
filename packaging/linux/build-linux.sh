#!/usr/bin/env bash
# Build Iris Desktop (.deb and .AppImage) on Linux (BUILD_PLAN #119, D-006).
# Prerequisites on Debian/Ubuntu:
#   sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential curl wget file \
#     libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf libsecret-tools
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
pnpm install --frozen-lockfile
pnpm -C packages/host build
pnpm -C apps/desktop exec tauri build --bundles deb,appimage
echo "Linux installers built under $ROOT/apps/desktop/src-tauri/target/release/bundle/"
