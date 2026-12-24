#!/usr/bin/env bash
# Runs the example's on-device reliability checks: concurrent sessions,
# repeated cancellation, expected failures and an export that continues while
# the app is in the background. Use a release APK of the example on a booted
# device or emulator. The smoke test runs first, inside the same launch.
#
#   scripts/ci/android-reliability-test.sh path/to/app-release.apk
#
# Writes the app's report to ci-artifacts/android-reliability.log. On an
# emulator image that allows adb root, it also lists files left in the app's
# cache, so partial outputs show up even when the app cannot see them.
set -euo pipefail
APK="${1:?usage: android-reliability-test.sh <apk>}"
PKG="${PKG:-com.ffmpegclassic.example}"
ART="ci-artifacts"
mkdir -p "$ART"
LOG="$ART/android-reliability.log"

timeout 120 adb wait-for-device
echo "Device: $(adb shell getprop ro.product.model | tr -d '\r') / Android $(adb shell getprop ro.build.version.release | tr -d '\r') / page size $(adb shell getconf PAGE_SIZE | tr -d '\r')"
timeout 180 adb install --no-streaming -r "$APK" >/dev/null
adb shell pm clear "$PKG" >/dev/null
adb logcat -c
adb shell am start -W -n "$PKG/.MainActivity" --ez reliability true >/dev/null

lines() { timeout 15 adb logcat -d -s ReactNativeJS:V | grep -oE 'RNFF_[A-Z_]+.*' || true; }
wait_for() {  # <pattern> <seconds>
  for _ in $(seq 1 "$2"); do
    lines > "$LOG"
    grep -Eq "$1" "$LOG" && return 0
    grep -Eq 'RNFF_(ENGINE|RELIABILITY)_ERROR' "$LOG" && return 1
    sleep 1
  done
  return 1
}

fail() {
  echo "error: $1" >&2
  cat "$LOG" >&2
  timeout 15 adb logcat -d > "$ART/android-logcat.log" 2>&1 || true
  exit 1
}

wait_for RNFF_ENGINE_OK 120 || fail "the smoke test did not pass"
wait_for RNFF_BACKGROUND_STARTED 300 || fail "the checks did not reach the background export"
sleep 1
adb shell input keyevent KEYCODE_HOME
echo "Sent the app to the background during a long export"
sleep 8
adb shell am start -n "$PKG/.MainActivity" >/dev/null
wait_for 'RNFF_RELIABILITY_OK' 240 || fail "the reliability checks failed"
cat "$LOG"

if [ "$(adb root 2>&1)" != "adbd cannot run as root in production builds" ]; then
  adb wait-for-device
  sleep 2
  files="$(adb shell ls -la "/data/data/$PKG/cache" 2>/dev/null | tr -d '\r' || true)"
  echo "---- app cache ----"
  echo "$files"
  # Cancelled merges, failed exports and plugin temporary files must leave
  # nothing behind, not even an empty file. Copies cancelled at once may have
  # finished first, so they are listed but not judged here.
  if grep -E '\.(cancel[0-9]\.mp4|f\.[a-i]\.(mp4|m4a|flac))$|\.rnff-[A-Za-z0-9]{6}$' <<<"$files"; then
    echo "error: partial files were left in the cache" >&2
    exit 1
  fi
  adb unroot >/dev/null 2>&1 || true
fi
echo "Reliability checks passed"
