#!/bin/bash
# Builds Shatranj.app next to this script. Add --install to copy it into /Applications.
# Needs: Leela and the Maia networks (engine/get-engines.sh), Stockfish (brew install stockfish) and Xcode's command line tools (swiftc).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
APP="$HERE/Shatranj.app"
RES="$APP/Contents/Resources"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

[ -x "$HERE/engine/bin/lc0" ] && [ -f "$HERE/engine/models/maia-1900.pb.gz" ] || { echo "Missing Leela or the Maia networks: run engine/get-engines.sh"; exit 1; }
command -v /opt/homebrew/bin/stockfish >/dev/null || command -v stockfish >/dev/null || echo "Note: Stockfish is not installed yet (brew install stockfish)."

echo "Building Shatranj.app…"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$RES/engine/models"

swiftc -O -o "$APP/Contents/MacOS/Shatranj" "$HERE/mac/main.swift" -framework Cocoa -framework WebKit

cp -R "$HERE/app" "$RES/web"
mkdir -p "$RES/server" && cp "$HERE/server/server.mjs" "$RES/server/"
cp "$HERE/engine/bin/lc0" "$RES/engine/"
cp "$HERE"/engine/models/maia-*.pb.gz "$RES/engine/models/"

# Icon
cp "$HERE/mac/icon.png" "$TMP/icon.png"   # drawn by mac/icon.html
mkdir -p "$TMP/Shatranj.iconset"
for s in 16 32 128 256 512; do
    sips -z $s $s "$TMP/icon.png" --out "$TMP/Shatranj.iconset/icon_${s}x${s}.png" >/dev/null
    sips -z $((s * 2)) $((s * 2)) "$TMP/icon.png" --out "$TMP/Shatranj.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$TMP/Shatranj.iconset" -o "$RES/Shatranj.icns"

cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleName</key><string>Shatranj</string>
    <key>CFBundleDisplayName</key><string>Shatranj</string>
    <key>CFBundleIdentifier</key><string>com.nicoserenade.shatranj</string>
    <key>CFBundleExecutable</key><string>Shatranj</string>
    <key>CFBundleIconFile</key><string>Shatranj</string>
    <key>CFBundlePackageType</key><string>APPL</string>
    <key>CFBundleShortVersionString</key><string>1.0</string>
    <key>CFBundleVersion</key><string>1</string>
    <key>LSMinimumSystemVersion</key><string>13.0</string>
    <key>LSApplicationCategoryType</key><string>public.app-category.board-games</string>
    <key>NSHighResolutionCapable</key><true/>
    <key>NSHumanReadableCopyright</key><string>A quiet chess board. Opponents: Maia and Stockfish.</string>
</dict>
</plist>
PLIST

codesign --force --deep --sign - "$APP" 2>/dev/null
echo "Built $APP"

if [ "${1:-}" = "--install" ]; then
    pkill -x Shatranj 2>/dev/null || true
    rm -rf /Applications/Shatranj.app
    cp -R "$APP" /Applications/
    echo "Installed in /Applications/Shatranj.app"
fi
