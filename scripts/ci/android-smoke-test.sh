#!/usr/bin/env bash
# Installs the example APK on the connected device/emulator, launches it, and
# checks the build info the C++ TurboModule reports (check-build-info.py).
# Saves logcat and a screenshot to ci-artifacts/.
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

timeout 120 adb wait-for-device || { echo "error: no device connected after 2 minutes" >&2; exit 1; }
echo "Device: $(adb shell getprop ro.product.model) / Android $(adb shell getprop ro.build.version.release) / ABI $(adb shell getprop ro.product.cpu.abi) / page size $(adb shell getconf PAGE_SIZE)"

# PackageManager may restart during first boot. A non-streamed install also
# avoids losing the APK when the emulator closes a streaming install pipe.
installed=false
for attempt in 1 2 3 4; do
  if timeout 15 adb shell pm path android | grep '^package:' >/dev/null &&
     user_id="$(timeout 15 adb shell am get-current-user | tr -d '\r')" &&
     [[ "$user_id" =~ ^[0-9]+$ ]] &&
     timeout 180 adb install --no-streaming --user "$user_id" -r "$APK" &&
     timeout 15 adb shell pm path --user "$user_id" "$PKG" | grep '^package:' &&
     timeout 15 adb shell cmd package resolve-activity --brief --user "$user_id" \
       -n "$PKG/.MainActivity" | grep -F "$PKG/"; then
    installed=true
    break
  fi
  echo "Package manager unavailable or install failed (attempt $attempt)" >&2
  sleep 10
done
if [ "$installed" != true ]; then
  timeout 15 adb logcat -d > "$ART/android-logcat.log" 2>&1 || true
  exit 1
fi
timeout 15 adb logcat -d > "$ART/android-install.log" || true
adb logcat -c
adb shell am force-stop --user "$user_id" "$PKG"
# Launch the declared activity directly; monkey can fail while the launcher
# is rebuilding its package index on the first boot.
timeout 90 adb shell am start -W --user "$user_id" -n "$PKG/.MainActivity" ||
  { timeout 15 adb logcat -d > "$ART/android-logcat.log" || true; exit 1; }

for _ in $(seq 1 90); do
  timeout 15 adb logcat -d -s ReactNativeJS:V > "$ART/android-reactnativejs.log" 2>&1 ||
    { echo "Lost emulator while reading logcat" >&2; exit 1; }
  grep -Eq 'RNFF_ENGINE_(OK|ERROR)|RNFF_BUILD_INFO_ERROR' "$ART/android-reactnativejs.log" && break
  sleep 1
done
sleep 2
timeout 15 adb logcat -d > "$ART/android-logcat.log" 2>&1 || true
timeout 15 adb exec-out screencap -p > "$ART/android-screenshot.png" || true

if ! grep -q RNFF_ENGINE_OK "$ART/android-reactnativejs.log"; then
  grep -E 'Fatal signal|FATAL EXCEPTION|UnsatisfiedLinkError|dlopen failed|ReactNativeJS|libfftools|libappmodules' "$ART/android-logcat.log" | tail -60 || true
fi
echo "---- RNFF lines ----"
grep -E 'RNFF_(BUILD_INFO|CONFIGURATION|ENGINE)' "$ART/android-reactnativejs.log" || true

# Only our process counts: system apps log unrelated dlopen errors all the time.
if grep -A2 'FATAL EXCEPTION' "$ART/android-logcat.log" | grep "Process: $PKG" >/dev/null; then
  echo "error: Java/Kotlin crash in $PKG (see $ART/android-logcat.log)"; exit 1
fi
if grep -q ">>> $PKG <<<" "$ART/android-logcat.log"; then
  echo "error: native crash (tombstone) in $PKG (see $ART/android-logcat.log)"; exit 1
fi
APP_PID="$(adb shell pidof "$PKG" | tr -d '\r' || true)"
if [ -z "$APP_PID" ]; then
  echo "error: $PKG is not running after launch (see $ART/android-logcat.log)"; exit 1
fi
timeout 15 adb logcat -d --pid="$APP_PID" > "$ART/android-app.log" 2>&1 || true
if grep -qE 'UnsatisfiedLinkError|dlopen failed' "$ART/android-app.log"; then
  echo "error: native library failed to load in $PKG (see $ART/android-app.log)"; exit 1
fi
if grep -q 'RNFF_BUILD_INFO_ERROR' "$ART/android-reactnativejs.log"; then
  echo "error: the module threw (see $ART/android-reactnativejs.log)"; exit 1
fi
python3 "$(dirname "$0")/check-build-info.py" "$ART/android-reactnativejs.log" ||
  { echo "error: the build info check failed (see $ART/)"; exit 1; }
echo "OK: Android app loaded the C++ TurboModule; every FFmpeg library reports LGPL version 2.1 or later"

grep -q RNFF_ENGINE_OK "$ART/android-reactnativejs.log" || { echo "Engine smoke test failed"; exit 1; }
