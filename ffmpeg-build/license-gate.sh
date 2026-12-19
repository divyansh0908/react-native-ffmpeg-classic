#!/usr/bin/env bash
# Fails if a configured FFmpeg build tree is anything but LGPL 2.1-or-later
# with exactly the allowlisted libraries. Run after configure, and again on the
# built libraries before shipping.
#
#   license-gate.sh <android|ios> <ffmpeg-build-dir> [built-library ...]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/versions.env"

usage="usage: license-gate.sh <android|ios> <ffmpeg-build-dir> [library ...]"
platform="${1:?$usage}"
build_dir="${2:?$usage}"
shift 2
case "$platform" in
  android) allowed_system="$ALLOWED_SYSTEM_LIBS_ANDROID" ;;
  ios)     allowed_system="$ALLOWED_SYSTEM_LIBS_IOS" ;;
  *) echo "$usage" >&2; exit 2 ;;
esac
config_h="$build_dir/config.h"
configure="$build_dir/src/configure"   # out-of-tree builds link src -> the source
[ -f "$config_h" ] || { echo "license-gate: $config_h not found" >&2; exit 1; }
[ -f "$configure" ] || { echo "license-gate: $configure not found" >&2; exit 1; }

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

# Words of one of configure's NAME="..." lists, nested $LISTs expanded.
list_words() {
  awk -v name="$1" '
    !inlist && index($0, name "=\"") == 1 { inlist = 1; $0 = substr($0, length(name) + 3) }
    inlist {
      closing = index($0, "\"") > 0
      gsub(/"/, "")
      n = split($0, w, /[ \t]+/)
      for (i = 1; i <= n; i++) if (w[i] != "") print w[i]
      if (closing) exit
    }' "$configure"
}
expand_list() {
  local w
  for w in $(list_words "$1"); do
    case "$w" in
      \$*) expand_list "${w#\$}" ;;
      *) echo "$w" ;;
    esac
  done
}

# Every library FFmpeg can link from outside itself: external libraries and
# hardware APIs, whether autodetected or not.
all_libs="$(for l in EXTERNAL_LIBRARY_LIST EXTERNAL_AUTODETECT_LIBRARY_LIST \
                     HWACCEL_LIBRARY_LIST HWACCEL_AUTODETECT_LIBRARY_LIST; do
              expand_list "$l"
            done | tr '[:lower:]' '[:upper:]' | sort -u)"
count="$(echo "$all_libs" | wc -l | tr -d ' ')"
# FFmpeg 9.1 lists about 160; far fewer means this script misread configure.
[ "$count" -ge 100 ] || bad "read only $count library names from $configure"

enabled=""
for lib in $all_libs; do
  if grep -qE "^#define CONFIG_$lib 1$" "$config_h"; then
    enabled="$enabled $lib"
    case " $ALLOWED_EXTERNAL_LIBS $allowed_system " in
      *" $lib "*) ;;
      *) bad "$lib is enabled but not allowlisted for $platform" ;;
    esac
  fi
done
for lib in $ALLOWED_EXTERNAL_LIBS; do
  case "$enabled " in
    *" $lib "*) ;;
    *) bad "$lib is allowlisted but not enabled (the build must match the allowlist exactly)" ;;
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
echo "license-gate: OK ($platform; LGPL version 2.1 or later; checked $count library names; enabled:${enabled})"
