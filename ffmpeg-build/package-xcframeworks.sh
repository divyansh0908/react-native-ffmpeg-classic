#!/usr/bin/env bash
# Turns the dylibs from build-ios.sh into dynamic XCFrameworks with dSYMs:
#   <repo>/prebuilt/ios/libavutil.xcframework, ...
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
  [ -d "$WORK/ios/$s/install/lib" ] || die "missing slice $s; run build-ios.sh first"
done

# Libraries present in this variant, in dependency order.
LIBS=()
for lib in avutil swresample swscale avcodec avformat avfilter; do
  [ -e "$WORK/ios/$DEVICE/install/lib/lib$lib.dylib" ] && LIBS+=("$lib")
done
[ "${#LIBS[@]}" -gt 0 ] || die "no FFmpeg dylibs found"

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

make_framework() {  # dir name binary-in headers-dir version platform
  local fw="$1/$2.framework"
  mkdir -p "$fw/Headers"
  cp "$3" "$fw/$2"
  chmod u+w "$fw/$2"
  cp -R "$4/." "$fw/Headers/"
  write_plist "$fw/Info.plist" "$2" "$5" "$6"
  fix_install_names "$fw/$2" "$2"
  # dSYM from the unstripped binary, then strip local symbols only.
  dsymutil "$fw/$2" -o "$1/$2.framework.dSYM"
  strip -x "$fw/$2"
  # install_name_tool and strip invalidate the linker's ad-hoc signature, and
  # arm64 code must be signed to load. The app re-signs on embed for devices.
  codesign --force --sign - --timestamp=none "$fw"
}

for lib in "${LIBS[@]}"; do
  name="lib$lib"
  version="$(lib_version "$lib")"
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
  leaked="$(nm -gUj "$fwbin" | grep -vE '^$|:$|^_(av|sws_|swscale_|swr_|swresample_)' | sort -u || true)"
  if [ -n "$leaked" ]; then
    echo "FAIL: $fwbin exports non-FFmpeg symbols: $(echo "$leaked" | head -10 | tr '\n' ' ')" >&2
    fail=1
  fi
  vtool -show-build "$fwbin" | grep -E 'platform|minos' | sed "s|^|$(basename "$(dirname "$fwbin")"): |"
done
[ "$fail" -eq 0 ] || die "framework checks failed"

cp "$WORK/ios/$DEVICE/install/config.h.txt" "$OUT/config.h.txt"   # provenance; package.sh reads every slice
log "Done: $OUT"
ls "$OUT"
