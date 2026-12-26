#!/usr/bin/env bash
# Creates a clean React Native app, installs Media Forge the way an app
# developer would, and builds it three times: core only, core plus the FFmpeg
# plugin, then core only again after removing the plugin.
#
#   scripts/ci/consumer-app.sh android [ABI...]   # Linux or macOS
#   scripts/ci/consumer-app.sh ios                # macOS with Xcode
#
# Environment:
#   RN_VERSION     React Native version of the app. Defaults to the minimum in
#                  the core's peerDependencies.
#   MEDIA_FORGE    registry (default) installs the published packages from npm.
#                  dist installs the tarballs from npm run pack:npm.
#   MF_VERSION     Package version. Defaults to the root package.json version.
#   APP_DIR        Where to create the app. Defaults to a temporary directory,
#                  which is removed at exit unless KEEP=1.
#   RUN=1          Android only: also install and launch each build on the
#                  connected device and check what the app reports. On iOS,
#                  launch the app from Xcode and look for the MF_CONSUMER line.
#   JOBS           Parallel compile jobs for FFmpeg and Gradle workers.
#   RNFF_WORK_DIR  Passed to the plugin build. Point it at a directory that
#                  persists to reuse the fetched FFmpeg source between runs.
#
# The generated app and the libraries the plugin compiles stay in APP_DIR.
# Nothing is uploaded, and nothing is written to the repository.
set -euo pipefail
PLATFORM="${1:?usage: consumer-app.sh <android|ios> [ABI...]}"
shift
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CORE=react-native-media-forge
PLUGIN=react-native-media-forge-ffmpeg
NAME=MediaForgeConsumer
MF_VERSION="${MF_VERSION:-$(node -p "require('$ROOT/package.json').version")}"
RN_VERSION="${RN_VERSION:-$(node -p "require('$ROOT/packages/core/package.json').peerDependencies['react-native'].replace(/^>=\s*/, '')")}"
JOBS="${JOBS:-$(getconf _NPROCESSORS_ONLN)}"
export JOBS
case "$PLATFORM" in
  android) ABIS="${*:-$(. "$ROOT/packages/ffmpeg/ffmpeg-build/versions.env" && echo "$ANDROID_ABIS")}" ;;
  ios) [ "$#" -eq 0 ] || { echo "error: iOS takes no ABIs" >&2; exit 2; }
       [ "$(uname)" = Darwin ] || { echo "error: iOS needs macOS" >&2; exit 2; } ;;
  *) echo "error: unknown platform $PLATFORM" >&2; exit 2 ;;
esac

spec() {
  case "${MEDIA_FORGE:-registry}" in
    registry) echo "$1@$MF_VERSION" ;;
    dist) echo "$ROOT/dist/$1-$MF_VERSION.tgz" ;;
    *) echo "error: MEDIA_FORGE must be registry or dist" >&2; exit 2 ;;
  esac
}
log() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
fail() { printf '\033[31merror:\033[0m %s\n' "$*" >&2; exit 1; }

if [ -z "${APP_DIR:-}" ]; then
  APP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/media-forge-consumer.XXXXXX")"
  [ "${KEEP:-0}" = 1 ] || trap 'rm -rf "$APP_DIR"' EXIT
fi
case "$APP_DIR" in "$ROOT"|"$ROOT"/*) fail "APP_DIR must be outside the repository" ;; esac
case "$APP_DIR" in *[[:space:]]*) fail "APP_DIR must not contain spaces" ;; esac
APP="$APP_DIR/$NAME"
REPORT="$APP_DIR/report.txt"
: > "$REPORT"
note() { echo "$*" | tee -a "$REPORT"; }

log "React Native $RN_VERSION app with Media Forge $MF_VERSION from ${MEDIA_FORGE:-registry} in $APP"
init_flags=(--version "$RN_VERSION" --pm npm --skip-git-init --directory "$APP")
[ "$PLATFORM" = ios ] && init_flags+=(--skip-spm --install-pods false)
(cd "$APP_DIR" && npx --yes @react-native-community/cli@latest init "$NAME" "${init_flags[@]}")
cd "$APP"
note "app: React Native $(node -p "require('react-native/package.json').version"), Node $(node --version), $(uname -sm)"

# A minimal screen that reports what the installed packages register.
cat > App.tsx <<'EOF'
import React, {useEffect, useState} from 'react';
import {Text, View} from 'react-native';

export default function App() {
  const [line, setLine] = useState('Checking Media Forge');
  useEffect(() => {
    let report: string;
    try {
      const Media = require('react-native-media-forge').default;
      const ffmpeg = Media.isFFmpegAvailable();
      report = 'MF_CONSUMER ' + JSON.stringify({
        ffmpeg,
        ffmpegVersion: ffmpeg ? Media.getBuildInfo().ffmpegVersion : null,
        capabilities: Media.capabilities(),
      });
    } catch (error) {
      report = 'MF_CONSUMER_ERROR ' + String(error);
    }
    console.log(report);
    setLine(report);
  }, []);
  return (
    <View style={{flex: 1, justifyContent: 'center', padding: 24}}>
      <Text>{line}</Text>
    </View>
  );
}
EOF

install_core() {
  log "Install $CORE"
  npm install --save-exact --no-audit --no-fund "$(spec "$CORE")"
  note "installed: $(npm ls --depth=0 "$CORE" "$PLUGIN" 2>/dev/null | tail -n +2 | tr -d '\n' | tr -s ' ')"
}

install_plugin() {
  log "Install $PLUGIN and compile FFmpeg for $PLATFORM"
  npm install --save-exact --no-audit --no-fund "$(spec "$PLUGIN")"
  note "installed: $(npm ls --depth=0 "$CORE" "$PLUGIN" 2>/dev/null | tail -n +2 | tr -d '\n' | tr -s ' ')"
  # shellcheck disable=SC2086
  npx media-forge-ffmpeg doctor "$PLATFORM" ${ABIS:-}
  # shellcheck disable=SC2086
  npx media-forge-ffmpeg build "$PLATFORM" ${ABIS:-}
  test ! -e "node_modules/$PLUGIN/.work" || echo "note: FFmpeg sources and build trees are in node_modules/$PLUGIN/.work"
}

remove_plugin() {
  log "Remove $PLUGIN"
  npm uninstall --no-audit --no-fund "$PLUGIN"
  test ! -e "node_modules/$PLUGIN" || fail "$PLUGIN is still installed"
}

# ---- Android ---------------------------------------------------------------

BUILDS=0  # each release APK is also kept in APP_DIR/apks

android_build() {
  local label="$1" ffmpeg="$2" apk=android/app/build/outputs/apk/release/app-release.apk
  log "Android release build ($label)"
  local started=$SECONDS
  (cd android && ./gradlew assembleRelease --no-daemon --max-workers="$JOBS" \
    -PreactNativeArchitectures="$(echo "$ABIS" | tr ' ' ',')")
  local listing
  listing="$(unzip -Z1 "$apk")"
  # Not grep -q: it would stop reading, and under pipefail unzip's SIGPIPE fails the check.
  unzip -p "$apk" 'classes*.dex' | grep -a 'Lcom/mediaforge/MediaForgeModule;' >/dev/null ||
    fail "$label: the core module is not in the APK"
  for abi in $ABIS; do
    grep -qx "lib/$abi/libappmodules.so" <<<"$listing" || fail "$label: no libappmodules.so for $abi"
    local count
    count="$(grep -cE "^lib/$abi/lib(avcodec|avfilter|avformat|avutil|fftools|swresample|swscale)_rnff[.]so$" <<<"$listing" || true)"
    if [ "$ffmpeg" = 1 ]; then
      [ "$count" = 7 ] || fail "$label: expected 7 FFmpeg libraries for $abi, found $count"
    else
      [ "$count" = 0 ] || fail "$label: FFmpeg libraries are still in the APK for $abi"
    fi
  done
  local zipalign
  zipalign="$(ls -d "${ANDROID_HOME:?}"/build-tools/*/zipalign 2>/dev/null | sort -V | tail -1)"
  if [ -n "$zipalign" ]; then
    "$zipalign" -c -P 16 4 "$apk" || fail "$label: native libraries are not 16 KB aligned"
  fi
  BUILDS=$((BUILDS + 1))
  mkdir -p "$APP_DIR/apks"
  cp "$apk" "$APP_DIR/apks/$BUILDS-$(echo "$label" | tr ' ' '-').apk"
  note "android $label: $ABIS, $(du -k "$apk" | cut -f1) KB APK, built in $((SECONDS - started)) s, checks passed"
  [ "${RUN:-0}" = 1 ] && android_run "$label" "$ffmpeg" "$apk"
  return 0
}

android_run() {
  local label="$1" ffmpeg="$2" apk="$3" pkg
  pkg="com.$(echo "$NAME" | tr '[:upper:]' '[:lower:]')"
  log "Launch on $(adb shell getprop ro.product.model | tr -d '\r'), Android $(adb shell getprop ro.build.version.release | tr -d '\r')"
  adb install --no-streaming -r "$apk" >/dev/null
  adb logcat -c
  adb shell am force-stop "$pkg"
  adb shell am start -W -n "$pkg/.MainActivity" >/dev/null
  local line=""
  for _ in $(seq 1 60); do
    line="$(adb logcat -d -s ReactNativeJS:V | grep -oE 'MF_CONSUMER(_ERROR)? .*' | tail -1 || true)"
    [ -n "$line" ] && break
    sleep 1
  done
  [ -n "$line" ] || { adb logcat -d | tail -80; fail "$label: the app logged no result"; }
  note "android $label on $(adb shell getprop ro.product.model | tr -d '\r') (Android $(adb shell getprop ro.build.version.release | tr -d '\r'), page size $(adb shell getconf PAGE_SIZE | tr -d '\r')): $line"
  grep -q "\"ffmpeg\":$([ "$ffmpeg" = 1 ] && echo true || echo false)" <<<"$line" || fail "$label: unexpected result"
}

# ---- iOS -------------------------------------------------------------------

ios_build() {
  local label="$1" ffmpeg="$2" products="$APP_DIR/ios-build"
  log "iOS pod install and Release simulator build ($label)"
  local started=$SECONDS
  (cd ios && bundle install --quiet && bundle exec pod install)
  rm -rf "$products"
  xcodebuild -workspace "ios/$NAME.xcworkspace" -scheme "$NAME" -configuration Release \
    -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath "$products" CODE_SIGNING_ALLOWED=NO build | tail -5
  local app="$products/Build/Products/Release-iphonesimulator/$NAME.app" count
  [ -d "$app" ] || fail "$label: no app bundle"
  count="$(find "$app/Frameworks" -maxdepth 1 -name 'lib*.framework' 2>/dev/null | grep -cE '/lib(avcodec|avfilter|avformat|avutil|fftools|swresample|swscale)' || true)"
  if [ "$ffmpeg" = 1 ]; then
    [ "$count" = 7 ] || fail "$label: expected 7 FFmpeg frameworks in the app, found $count"
  else
    [ "$count" = 0 ] || fail "$label: FFmpeg frameworks are still in the app"
  fi
  note "ios $label: $(xcodebuild -version | head -1), built in $((SECONDS - started)) s, $count FFmpeg frameworks"
}

build() { if [ "$PLATFORM" = android ]; then android_build "$@"; else ios_build "$@"; fi; }

if [ "$PLATFORM" = android ]; then
  [ -f "$ROOT/scripts/env.sh" ] && . "$ROOT/scripts/env.sh"
fi
install_core
build "core only" 0
install_plugin
build "core and plugin" 1
remove_plugin
build "core only after removing the plugin" 0

log "Report"
cat "$REPORT"
