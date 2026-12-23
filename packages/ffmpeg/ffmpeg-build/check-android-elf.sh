#!/usr/bin/env bash
# Checks Android shared libraries for Play Store and loader requirements:
# 16 KB-aligned LOAD segments, no text relocations, soname == file name, and
# only FFmpeg's own API exported (never a symbol of a library compiled in).
#
#   check-android-elf.sh <ndk-llvm-toolchain-dir> lib1.so [lib2.so ...]
set -euo pipefail
TC="${1:?usage: check-android-elf.sh <toolchain-dir> lib.so ...}"
shift
readelf="$TC/bin/llvm-readelf"
fail=0

for so in "$@"; do
  name="$(basename "$so")"

  # Every PT_LOAD must be aligned to at least 16 KB (0x4000).
  while read -r align; do
    if (( align < 0x4000 )); then
      echo "check-android-elf: FAIL: $name has a LOAD segment aligned to $(printf '0x%x' "$align")" >&2
      fail=1
    fi
  done < <("$readelf" -lW "$so" | awk '$1 == "LOAD" { print $NF }')

  if "$readelf" -dW "$so" | grep 'TEXTREL' >/dev/null; then
    echo "check-android-elf: FAIL: $name has text relocations" >&2
    fail=1
  fi

  # Defined dynamic symbols must be FFmpeg API (its version scripts export
  # av*, sws_*/swscale_*, swr_*/swresample_*). Anything else is an external
  # library leaking out, which would clash with another copy in the app.
  leaked="$("$readelf" --dyn-syms -W "$so" |
    awk '($5 == "GLOBAL" || $5 == "WEAK") && $7 != "UND" { sub(/@.*/, "", $8); print $8 }' |
    grep -vE '^(rnff_execute$|av|sws_|swscale_|swr_|swresample_)' || true)"
  if [ -n "$leaked" ]; then
    echo "check-android-elf: FAIL: $name exports non-FFmpeg symbols: $(echo "$leaked" | head -10 | tr '\n' ' ')" >&2
    fail=1
  fi

  soname="$("$readelf" -dW "$so" | sed -n 's/.*Library soname: \[\(.*\)\]/\1/p')"
  if [ "$soname" != "$name" ]; then
    echo "check-android-elf: FAIL: $name has soname '$soname'" >&2
    fail=1
  fi
done

if [ "$fail" -ne 0 ]; then
  exit 1
fi
echo "check-android-elf: OK ($# libraries: 16 KB LOAD alignment, no TEXTREL, soname matches, FFmpeg symbols only)"
