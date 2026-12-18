#!/usr/bin/env bash
# Installs the example APK on the connected device/emulator, launches it, and
# checks that the C++ TurboModule reported an LGPL 2.1 FFmpeg. Saves logcat and
# a screenshot to ci-artifacts/.
#
#   scripts/ci/android-smoke-test.sh path/to/app-debug.apk
#
# Use a release APK: its JS is bundled. A debug APK loads JS from Metro, and on
# Android 17+ that first needs the user to grant local-network access.
set -euo pipefail
APK="${1:?usage: android-smoke-test.sh <apk>}"
PKG="${PKG:-com.ffmpegclassic.example}"
ART="ci-artifacts"
mkdir -p "$ART"

adb wait-for-device
echo "Device: $(adb shell getprop ro.product.model) / Android $(adb shell getprop ro.build.version.release) / ABI $(adb shell getprop ro.product.cpu.abi) / page size $(adb shell getconf PAGE_SIZE)"

adb install -r "$APK" > /dev/null
adb logcat -c
adb shell am force-stop "$PKG"
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1

for _ in $(seq 1 90); do
  adb logcat -d -s ReactNativeJS:V > "$ART/android-reactnativejs.log" 2>&1 || true
  grep -q 'RNFF_BUILD_INFO' "$ART/android-reactnativejs.log" && break
  sleep 1
done
sleep 2
adb logcat -d > "$ART/android-logcat.log" 2>&1 || true
adb exec-out screencap -p > "$ART/android-screenshot.png" || true

echo "---- RNFF lines ----"
grep 'RNFF_BUILD_INFO' "$ART/android-reactnativejs.log" || true

# Only our process counts: system apps log unrelated dlopen errors all the time.
if grep -A2 'FATAL EXCEPTION' "$ART/android-logcat.log" | grep -q "Process: $PKG"; then
  echo "error: Java/Kotlin crash in $PKG (see $ART/android-logcat.log)"; exit 1
fi
if grep -q ">>> $PKG <<<" "$ART/android-logcat.log"; then
  echo "error: native crash (tombstone) in $PKG (see $ART/android-logcat.log)"; exit 1
fi
APP_PID="$(adb shell pidof "$PKG" | tr -d '\r' || true)"
if [ -z "$APP_PID" ]; then
  echo "error: $PKG is not running after launch (see $ART/android-logcat.log)"; exit 1
fi
adb logcat -d --pid="$APP_PID" > "$ART/android-app.log" 2>&1 || true
if grep -qE 'UnsatisfiedLinkError|dlopen failed' "$ART/android-app.log"; then
  echo "error: native library failed to load in $PKG (see $ART/android-app.log)"; exit 1
fi
if grep -q 'RNFF_BUILD_INFO_ERROR' "$ART/android-reactnativejs.log"; then
  echo "error: the module threw (see $ART/android-reactnativejs.log)"; exit 1
fi
if ! grep 'RNFF_BUILD_INFO ' "$ART/android-reactnativejs.log" | grep -q 'LGPL version 2.1 or later'; then
  echo "error: did not see the LGPL 2.1 build info (see $ART/)"; exit 1
fi
echo "OK: Android app loaded the C++ TurboModule and FFmpeg reports LGPL version 2.1 or later"
