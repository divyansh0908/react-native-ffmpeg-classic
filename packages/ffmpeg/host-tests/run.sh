#!/usr/bin/env bash
# Check repeated embedded commands, cancellation and global option resets against the host CLI.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/ffmpeg-build"
HERE=$PWD
source versions.env
source lib/common.sh
fetch_ffmpeg
source "$root/host-tests/cache.sh"
build="$WORK/engine-$cache_key${SANITIZE:-}"
mkdir -p "$build"
cd "$build"
flags=""
if [ -n "${SANITIZE:-}" ]; then flags="-fsanitize=$SANITIZE -fno-omit-frame-pointer"; fi
if [ ! -x ffmpeg ] || [ ! -d stage/lib ]; then
  "$SRC/configure" --disable-autodetect --disable-network --disable-avdevice --disable-doc --enable-shared --disable-static --enable-pic --disable-everything --enable-protocol=file --enable-demuxer=wav --enable-muxer=wav,null --enable-decoder=pcm_s16le --enable-encoder=pcm_s16le --enable-filter=aresample,aformat,anull,volume,atrim,asetpts --disable-ffprobe --extra-cflags="$flags" --extra-ldflags="$flags"
  make -j"${JOBS:-6}" ffmpeg
  mkdir -p stage/lib
  for f in "$build"/lib*/*.so*; do ln -sf "$f" stage/lib/; done
fi
export LD_LIBRARY_PATH="$build/stage/lib"
python3 - <<'PY'
import wave
with wave.open("input.wav","wb") as f:
    f.setparams((1,2,8000,0,'NONE','NONE'))
    f.writeframes(bytes(range(256))*128)
PY
./ffmpeg -v error -y -i input.wav -af volume=0.5 golden.wav
T_CC="gcc $flags" "$HERE/build-tools.sh" "$build" "$build/stage" host
if [ -z "${SANITIZE:-}" ]; then python3 "$root/host-tests/audit.py"; fi
g++ -std=c++17 $flags -pthread -Istage/include -Isrc -I. "$root/host-tests/mixed.cpp" -Lstage/lib -lfftools -lavutil -o mixed
./mixed
cmp out.wav golden.wav
