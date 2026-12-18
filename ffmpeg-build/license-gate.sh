#!/usr/bin/env bash
# Fails if a configured FFmpeg build tree is anything but LGPL 2.1-or-later with
# only allowlisted external libraries. Run after configure, before shipping.
#
#   license-gate.sh <ffmpeg-build-dir> [built-library ...]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/versions.env"

build_dir="${1:?usage: license-gate.sh <ffmpeg-build-dir> [library ...]}"
shift
config_h="$build_dir/config.h"
[ -f "$config_h" ] || { echo "license-gate: $config_h not found" >&2; exit 1; }

fail=0
bad() { echo "license-gate: FAIL: $*" >&2; fail=1; }

expect_define() {  # name value
  local line
  line="$(grep -E "^#define $1 " "$config_h" || true)"
  [ "$line" = "#define $1 $2" ] || bad "expected '#define $1 $2', found '${line:-<missing>}'"
}

expect_define FFMPEG_LICENSE '"LGPL version 2.1 or later"'
expect_define CONFIG_GPL 0
expect_define CONFIG_NONFREE 0
expect_define CONFIG_VERSION3 0
expect_define CONFIG_GPLV3 0
expect_define CONFIG_LGPLV3 0

configuration="$(grep -E '^#define FFMPEG_CONFIGURATION ' "$config_h")"
for flag in enable-gpl enable-nonfree enable-version3; do
  case "$configuration" in
    *"--$flag"*) bad "configure line contains --$flag" ;;
  esac
done

# Every enabled external library must be on the allowlist.
enabled_libs="$(grep -E '^#define CONFIG_LIB[A-Z0-9_]+ 1$' "$config_h" | awk '{print $2}' | sed 's/^CONFIG_//' || true)"
for lib in $enabled_libs; do
  case " $ALLOWED_EXTERNAL_LIBS " in
    *" $lib "*) ;;
    *) bad "external library $lib is enabled but not in ALLOWED_EXTERNAL_LIBS" ;;
  esac
done

# The license string compiled into each built library must match too.
for so in "$@"; do
  if ! LC_ALL=C grep -aq 'LGPL version 2.1 or later' "$so"; then
    bad "$(basename "$so") does not contain the LGPL 2.1 license string"
  fi
  if LC_ALL=C grep -aqE 'GPL version [23] or later|nonfree and unredistributable|LGPL version 3 or later' "$so"; then
    bad "$(basename "$so") contains a non-LGPL-2.1 license string"
  fi
done

if [ "$fail" -ne 0 ]; then
  exit 1
fi
echo "license-gate: OK (LGPL version 2.1 or later; external libs: ${enabled_libs:-none})"
