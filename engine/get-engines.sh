#!/bin/bash
# Gets the opponent that plays like a person: builds Leela (lc0) into engine/bin and downloads the nine Maia
# networks into engine/models. About a minute. Stockfish comes from Homebrew: brew install stockfish.
# Needs: Xcode's command line tools, git, python3 and an internet connection.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
LC0_TAG="v0.32.1"
MAIA_COMMIT="749204cf5979ce7f8b0412e804a4ee7c83c49ff8"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$HERE/bin" "$HERE/models"

echo "Downloading the Maia networks…"
while read -r sum rating; do
    f="$HERE/models/maia-$rating.pb.gz"
    [ -f "$f" ] && echo "$sum  $f" | shasum -a 256 -c - >/dev/null 2>&1 && continue
    curl -sSfL -o "$TMP/net" "https://raw.githubusercontent.com/CSSLab/maia-chess/$MAIA_COMMIT/maia_weights/maia-$rating.pb.gz"
    echo "$sum  $TMP/net" | shasum -a 256 -c - >/dev/null || { echo "maia-$rating did not download correctly"; exit 1; }
    mv "$TMP/net" "$f"
done <<'SUMS'
e1cf1cd0c96b8a4fa6a275f4b9fd54ed1ffebf9fe44641b9fceded310e9619c4 1100
ead4ba953f233ae732999ebc1e2b675378148527ebcfad2f0acbc5e4c224d98e 1200
36195f87bf4761834baa0bf87472b18509a7261a9d7d6f1a8443261369a733f2 1300
d5353ea6766356dad2d28920c6692f37a5f30963767f1a3105d33b4d0af011e8 1400
35ab6f20421d59e1df3b17c5a5016947af4c6761368ef84044a9a9c7619a9a00 1500
d2c9e5948581acf4b9fc0b1e720c5dc0fe64ce80cfc4a239d3f8a42e1176c876 1600
d277eacd792d340a30abb464dc65127254e65cac57abca17facc469889b96478 1700
0031ad7c4256b1fd09fbebd28418d644d68b26cd2a45df4967ccf5c7ec9c4965 1800
e2f565f42d7cd9f122557e6dc4eb84e5bbaedceda1d404dc485d3611c7c97a12 1900
SUMS

if [ ! -x "$HERE/bin/lc0" ]; then
    echo "Building Leela ${LC0_TAG}…"
    python3 -m venv "$TMP/venv"
    "$TMP/venv/bin/pip" -q --disable-pip-version-check install meson ninja
    git clone -q --depth 1 --branch "$LC0_TAG" --recurse-submodules -c advice.detachedHead=false https://github.com/LeelaChessZero/lc0.git "$TMP/lc0"
    cd "$TMP/lc0"
    export PATH="$TMP/venv/bin:$PATH"
    # Only Apple's Accelerate: Maia is tiny and answers at once without the graphics chip
    meson setup build --buildtype=release -Ddefault_library=static -Dgtest=false -Dmetal=disabled -Dopenblas=false \
        -Dispc=false -Dnative_arch=false -Dopencl=false -Dplain_cuda=false -Dcudnn=false >/dev/null
    ninja -C build lc0 >/dev/null
    cp build/lc0 "$HERE/bin/lc0"
fi
echo "Ready: engine/bin/lc0 and nine networks in engine/models"
