#!/bin/bash
# Frequent Flyer installer for macOS.
#   curl -fsSL https://raw.githubusercontent.com/tjr-dev/frequent-flyer/main/install.sh | bash
# Downloads the latest release for your Mac (Apple chip or Intel), puts it in Applications and opens it.
# Running it again updates to the latest version; your trips and settings are kept.
set -euo pipefail

REPO="tjr-dev/frequent-flyer"
APP="Frequent Flyer.app"

if [ "$(uname -s)" != "Darwin" ]; then
  echo "This installer is for macOS. For Windows and Linux, download from https://github.com/$REPO/releases/latest"
  exit 1
fi
case "$(uname -m)" in
  arm64)  ASSET="Frequent-Flyer-mac-apple-silicon.zip" ;;
  x86_64) ASSET="Frequent-Flyer-mac-intel.zip" ;;
  *)      echo "Unsupported Mac: $(uname -m)"; exit 1 ;;
esac

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "Downloading Frequent Flyer…"
curl -fL --progress-bar -o "$TMP/app.zip" "https://github.com/$REPO/releases/latest/download/$ASSET"
ditto -x -k "$TMP/app.zip" "$TMP"

DEST="/Applications"
[ -w "$DEST" ] || DEST="$HOME/Applications"
mkdir -p "$DEST"

# Stop a running copy so it can be replaced (the background engine answers on port 8723).
if curl -fs -m 2 http://127.0.0.1:8723/api/config >/dev/null 2>&1; then
  curl -fs -m 5 -X POST -H "X-Flyer: 1" -H "X-Sniper: 1" http://127.0.0.1:8723/api/app/quit >/dev/null 2>&1 || true
  sleep 2
fi
pkill -x "Frequent Flyer" 2>/dev/null || true

rm -rf "$DEST/$APP"
mv "$TMP/$APP" "$DEST/"
echo "Installed: $DEST/$APP"
open "$DEST/$APP"
