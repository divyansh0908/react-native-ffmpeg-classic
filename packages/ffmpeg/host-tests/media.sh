#!/usr/bin/env bash
# Build the restricted host engine and validate typed edits and exclusive output publication.
# Pass --reuse to test an already configured host build.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
HERE="$root/ffmpeg-build"
source "$HERE/versions.env"
source "$HERE/lib/common.sh"
fetch_ffmpeg
source "$root/host-tests/cache.sh"
build="$WORK/media-$cache_key"
mkdir -p "$build"
cd "$build"
if [ "${1:-}" != --reuse ]; then
  "$SRC/configure" --disable-autodetect --disable-network --disable-avdevice --disable-doc --enable-shared --disable-static --enable-pic --enable-zlib --disable-ffprobe $(variant_flags)
  make -j"${JOBS:-4}" libavutil/libavutil.so libswresample/libswresample.so libswscale/libswscale.so libavcodec/libavcodec.so libavformat/libavformat.so libavfilter/libavfilter.so
  mkdir -p stage/lib
  for f in "$PWD"/lib*/*.so*; do ln -sf "$f" stage/lib/; done
  T_CC=gcc bash "$HERE/build-tools.sh" "$PWD" "$PWD/stage" host
fi
python3 "$HERE/codec-policy.py" config_components.h
g++ -std=c++17 -Wall -Wextra -Werror -Istage/include "$root/host-tests/media.cpp" -Lstage/lib -Wl,-rpath-link,stage/lib -lfftools -o media-test
export LD_LIBRARY_PATH="$PWD/stage/lib"
./media-test
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
python3 - "$tmp" <<'PY'
import os,struct,subprocess,sys,wave
from pathlib import Path
root=Path(sys.argv[1])
def run(*args,fail=False):
    p=subprocess.run(['./media-test',*map(str,args)],capture_output=True)
    assert p.returncode==(1 if fail else 0),p.stderr.decode()
wav=root/'input file.wav'
with wave.open(str(wav),'wb') as f:
    f.setparams((1,2,8000,0,'NONE','NONE'))
    f.writeframes(struct.pack('<h',5000)*8000)
out=root/'audio.wav'
run(wav,out,'wav-pcm16',1,100,900,2,-6,3,16000,4,2,5,50,6,50)
with wave.open(str(out)) as f:
    assert (f.getnframes(),f.getframerate(),f.getnchannels())==(12800,16000,2)
    assert f.readframes(1)==bytes(4)
before=out.read_bytes()
run(wav,out,'wav-pcm16',fail=True)
assert out.read_bytes()==before
alias=root/'alias.wav'
alias.symlink_to(root/'missing.wav')
run(wav,alias,'wav-pcm16',fail=True)
assert alias.is_symlink() and not (root/'missing.wav').exists()
run(wav,root/'empty.wav','wav-pcm16',1,3000,4000,fail=True)
assert not (root/'empty.wav').exists()
run(wav,root/'audio.flac','flac',7,1500)
run(root/'audio.flac',root/'back.wav','wav-pcm16')
bmp=root/'input.bmp'
bmp.write_bytes(b'BM'+struct.pack('<IHHIIiiHHIIiiII',102,0,0,54,40,4,4,1,24,0,48,0,0,0,0)+bytes(range(48)))
run(bmp,root/'pic.png','png',8,32,32,9,12,8,2,2,10,1,11,12,13)
assert struct.unpack('>II',(root/'pic.png').read_bytes()[16:24])==(8,12)
run(root/'pic.png',root/'clip.avi','avi-ffv1',16)
run(root/'clip.avi',root/'frame.bmp','bmp',14,0)
assert (root/'frame.bmp').read_bytes().startswith(b'BM')
assert not list(root.glob('*.rnff-*'))
print('Media transformations and no-overwrite checks passed')
PY
