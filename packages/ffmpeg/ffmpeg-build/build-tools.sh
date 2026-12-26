#!/usr/bin/env bash
# Usage: build-tools.sh <configured-build-dir> <stage-dir> <android|ios|host>
# Compiles patched fftools objects into the embedded shared library and stages its C API.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)/patches/fftools"
cd "$1"
stage="$2"
mkdir -p fftools/{graph,textformat,resources}
python3 "$here/prepare.py"
make -j"${JOBS:-4}" -f Makefile -f "$here/embed.mk" rnff
mkdir -p "$stage/include/libfftools" "$stage/lib"
cp "$here/rnff.h" "$stage/include/libfftools/"
libs=()
for name in avfilter avformat avcodec swresample swscale avutil; do
  libs+=("-l$name${BUILD_SUFFIX:-}")
done
case "$3" in
android)
  echo '{ global: rnff_execute; local: *; };' > rnff.map
  flags=(-shared -Wl,--version-script=rnff.map,-soname,libfftools_rnff.so,-z,max-page-size=16384,--no-undefined -lm -ldl -lz)
  out=libfftools_rnff.so ;;
ios)
  flags=(-dynamiclib -Wl,-headerpad_max_install_names -Wl,-exported_symbol,_rnff_execute,-install_name,@rpath/libfftools.dylib -lz)
  out=libfftools.dylib ;;
host)
  flags=(-shared -lm -lz -Wl,--no-undefined)
  out=libfftools.so ;;
esac
# Compiler and target may contain several words on Darwin.
$T_CC ${T_CFLAGS:-} $(cat rnff.objects) -L"$stage/lib" "${libs[@]}" "${flags[@]}" -o "$stage/lib/$out"
