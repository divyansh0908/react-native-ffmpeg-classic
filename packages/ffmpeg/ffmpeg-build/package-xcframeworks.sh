#!/usr/bin/env bash
# Turns the dylibs from build-ios.sh into dynamic XCFrameworks with dSYMs:
#   <package>/prebuilt/ios/libavutil.xcframework, ...
# The framework names match FFmpeg's include prefixes, so
# #include <libavutil/avutil.h> resolves to libavutil.framework/Headers/avutil.h.
# macOS only.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/versions.env"
source "$HERE/lib/common.sh"

[ "$(uname -s)" = Darwin ] || die "needs macOS"

DEVICE=ios-arm64
SIMS=(ios-arm64-simulator ios-x86_64-simulator)
OUT="$ROOT/prebuilt/ios"
STAGE="$WORK/xcframeworks"
rm -rf "$STAGE" "$OUT"
mkdir -p "$STAGE" "$OUT"

for s in "$DEVICE" "${SIMS[@]}"; do
  python3 "$HERE/codec-policy.py" "$WORK/ios/$s/build/config_components.h"
  [ -d "$WORK/ios/$s/install/lib" ] || die "missing slice $s; run build-ios.sh first"
done

# Libraries present in this variant, in dependency order.
LIBS=()
for lib in avutil swresample swscale avcodec avformat avfilter fftools; do
  [ -e "$WORK/ios/$DEVICE/install/lib/lib$lib.dylib" ] && LIBS+=("$lib")
done
[ "${#LIBS[@]}" -eq 7 ] || die "expected all seven FFmpeg dylibs"

# lib<name>.dylib is a symlink to lib<name>.<major>.dylib; return the real file.
real_dylib() { (cd "$1" && python3 -c 'import os,sys;print(os.path.realpath(sys.argv[1]))' "lib$2.dylib"); }

# "Version: 60.8.100" from the pkg-config file.
lib_version() { sed -n 's/^Version: *//p' "$WORK/ios/$DEVICE/install/lib/pkgconfig/lib$1.pc"; }

write_plist() {  # path name version platform
  cat > "$1" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleExecutable</key><string>$2</string>
  <key>CFBundleIdentifier</key><string>com.ffmpegclassic.$2</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>$2</string>
  <key>CFBundlePackageType</key><string>FMWK</string>
  <key>CFBundleShortVersionString</key><string>$3</string>
  <key>CFBundleVersion</key><string>$3</string>
  <key>CFBundleSupportedPlatforms</key><array><string>$4</string></array>
  <key>MinimumOSVersion</key><string>$IOS_MIN</string>
</dict>
</plist>
EOF
}

# Point the framework at itself and at its sibling FFmpeg frameworks via @rpath.
fix_install_names() {  # binary name
  install_name_tool -id "@rpath/$2.framework/$2" "$1"
  # Dependency lines start with a tab; fat binaries also print per-arch headers.
  otool -L "$1" | awk '/^\t/ {print $1}' | sort -u | while read -r dep; do
    case "$dep" in
      @rpath/lib*.dylib)
        local base="${dep#@rpath/}"
        local dname="${base%%.*}"                 # libavutil.60.dylib -> libavutil
        install_name_tool -change "$dep" "@rpath/$dname.framework/$dname" "$1"
        ;;
    esac
  done
}

# The dSYMs carry the level Android ships (Play Console's SYMBOL_TABLE): the
# full symbol table, static functions included, so crashes show function names
# but no line numbers. Full DWARF would add about 70 MB to the zip every pod
# install downloads; rebuild from the source bundle when you need it. The debug
# map comes off a copy first, so the result is the same on every machine:
# otherwise dsymutil adds the DWARF of whatever object files exist here.
make_dsym() {  # unstripped-binary out.dSYM
  local tmp="$STAGE/nodebug/$(basename "$1")" log="$STAGE/dsymutil.log" want got
  rm -rf "$STAGE/nodebug"
  mkdir -p "$STAGE/nodebug"
  cp "$1" "$tmp"
  strip -S "$tmp"
  dsymutil "$tmp" -o "$2" > "$log" 2>&1 || { cat "$log"; die "dsymutil failed on $1"; }
  # A "no debug symbols" warning per architecture is expected; show anything else.
  grep -v 'warning: no debug symbols in executable' "$log" || true
  # Re-link data for mergeable libraries, which these are not; it names build paths.
  rm -rf "$2/Contents/Resources/Relocations"
  # Every defined symbol of the unstripped binary must be in the dSYM, for each
  # architecture (without -arch all, nm shows only the host's of a fat file).
  want="$(nm -arch all "$1" | awk 'NF == 3' | sort | cksum)"
  got="$(nm -arch all "$2/Contents/Resources/DWARF/$(basename "$1")" | awk 'NF == 3' | sort | cksum)"
  [ "$want" = "$got" ] || die "$2 lacks symbols of $1"
  rm -rf "$STAGE/nodebug"
}

make_framework() {  # dir name binary-in headers-dir version platform
  local fw="$1/$2.framework"
  mkdir -p "$fw/Headers"
  cp "$3" "$fw/$2"
  chmod u+w "$fw/$2"
  cp -R "$4/." "$fw/Headers/"
  write_plist "$fw/Info.plist" "$2" "$5" "$6"
  fix_install_names "$fw/$2" "$2"
  python3 "$HERE/lib/privacy.py" "$fw/$2"
  plutil -lint "$fw/PrivacyInfo.xcprivacy"
  make_dsym "$fw/$2" "$1/$2.framework.dSYM"
  strip -x "$fw/$2"   # local symbols only; the dSYM keeps them
  # install_name_tool and strip invalidate the linker's ad-hoc signature, and
  # arm64 code must be signed to load. The app re-signs on embed for devices.
  codesign --force --sign - --timestamp=none "$fw"
}

for lib in "${LIBS[@]}"; do
  name="lib$lib"
  if [ "$lib" = fftools ]; then version=1.0.0; else version="$(lib_version "$lib")"; fi
  log "$name $version"

  dev_bin="$(real_dylib "$WORK/ios/$DEVICE/install/lib" "$lib")"
  make_framework "$STAGE/device" "$name" "$dev_bin" \
    "$WORK/ios/$DEVICE/install/include/$name" "$version" iPhoneOS

  sim_bins=()
  for s in "${SIMS[@]}"; do sim_bins+=("$(real_dylib "$WORK/ios/$s/install/lib" "$lib")"); done
  mkdir -p "$STAGE/sim-fat"
  lipo -create "${sim_bins[@]}" -output "$STAGE/sim-fat/$name"
  make_framework "$STAGE/simulator" "$name" "$STAGE/sim-fat/$name" \
    "$WORK/ios/$DEVICE/install/include/$name" "$version" iPhoneSimulator

  xcodebuild -create-xcframework \
    -framework "$STAGE/device/$name.framework" \
    -debug-symbols "$STAGE/device/$name.framework.dSYM" \
    -framework "$STAGE/simulator/$name.framework" \
    -debug-symbols "$STAGE/simulator/$name.framework.dSYM" \
    -output "$OUT/$name.xcframework"
done

# Checks: only @rpath and system install names; right platform and minos per slice.
log "Checking frameworks"
XCODE_DEV="$(xcode-select -p)"   # e.g. /Applications/Xcode_26.6.app/Contents/Developer
fail=0
for fwbin in "$STAGE"/device/*.framework/lib* "$STAGE"/simulator/*.framework/lib*; do
  [ -f "$fwbin" ] || continue
  if otool -L "$fwbin" | awk '/^\t/ {print $1}' | grep -vE '^(@rpath/|/usr/lib/|/System/Library/)'; then
    echo "FAIL: $fwbin links something outside @rpath and the system" >&2
    fail=1
  fi
  # Shipped binaries must not carry build-machine paths (dSYMs may).
  for p in "$ROOT" "$HOME" "$XCODE_DEV"; do
    if LC_ALL=C grep -aqF "$p" "$fwbin"; then
      echo "FAIL: $fwbin contains the build-machine path $p" >&2
      fail=1
    fi
  done
  # Only FFmpeg's API may be exported (configure turns libav*.v into an
  # -exported_symbols_list); a symbol of a library compiled in must not be.
  leaked="$(nm -gUj "$fwbin" | grep -vE '^$|:$|^_(rnff_execute$|av|sws_|swscale_|swr_|swresample_)' | sort -u || true)"
  if [ -n "$leaked" ]; then
    echo "FAIL: $fwbin exports non-FFmpeg symbols: $(echo "$leaked" | head -10 | tr '\n' ' ')" >&2
    fail=1
  fi
  # The dSYM must belong to this binary: the same UUID for each architecture.
  want="$(dwarfdump --uuid "$fwbin" | awk '{print $2, $3}' | sort)"
  got="$(dwarfdump --uuid "$(dirname "$fwbin").dSYM" | awk '{print $2, $3}' | sort)"
  if [ -z "$want" ] || [ "$want" != "$got" ]; then
    echo "FAIL: the dSYM of $fwbin does not match it (binary: $want; dSYM: $got)" >&2
    fail=1
  fi
  vtool -show-build "$fwbin" | grep -E 'platform|minos' | sed "s|^|$(basename "$(dirname "$fwbin")"): |"
done
[ "$fail" -eq 0 ] || die "framework checks failed"

cp "$WORK/ios/$DEVICE/install/config.h.txt" "$OUT/config.h.txt"
touch "$OUT/.restricted-v1"
log "Done: $OUT"
ls "$OUT"
