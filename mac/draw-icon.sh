#!/bin/bash
# Draws mac/icon.html and saves it as mac/icon.png. Needs Google Chrome.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --allow-file-access-from-files --virtual-time-budget=5000 --dump-dom "file://$HERE/icon.html" 2>/dev/null \
    | sed -n 's/.*data:image\/png;base64,\([A-Za-z0-9+\/=]*\).*/\1/p' | base64 -d > "$HERE/icon.png"
sips -g pixelWidth "$HERE/icon.png" | tail -1
