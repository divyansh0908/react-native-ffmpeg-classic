#!/usr/bin/env bash
# Prints the size of each shipped FFmpeg library per Android ABI: as installed
# (uncompressed, what an APK stores for native libraries) and zip-compressed
# (roughly what a download of the APK or an AAB split costs).
#
#   ffmpeg-build/size-report.sh            # after build-android.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/versions.env"
source "$HERE/lib/common.sh"

python3 - "$ROOT/prebuilt/android" "$VARIANT" $ANDROID_ABIS <<'EOF'
import os, sys, zlib
base, variant, abis = sys.argv[1], sys.argv[2], sys.argv[3:]
libs = ["avutil", "swresample", "swscale", "avcodec", "avformat", "avfilter", "fftools"]
mb = lambda n: f"{n / 1048576:6.2f}"
print(f"FFmpeg variant '{variant}': MB installed / MB compressed (zlib -9)")
print(f"{'library':<14}" + "".join(f"{abi:>18}" for abi in abis))
totals = {abi: [0, 0] for abi in abis}
for lib in libs:
    row = f"lib{lib:<11}"
    for abi in abis:
        path = os.path.join(base, abi, "lib", f"lib{lib}_rnff.so")
        if not os.path.exists(path):
            row += f"{'-':>18}"
            continue
        data = open(path, "rb").read()
        raw, packed = len(data), len(zlib.compress(data, 9))
        totals[abi][0] += raw
        totals[abi][1] += packed
        row += f"{mb(raw):>9} /{mb(packed)}"
    print(row)
print(f"{'total':<14}" + "".join(f"{mb(t[0]):>9} /{mb(t[1])}" for t in totals.values()))
EOF
