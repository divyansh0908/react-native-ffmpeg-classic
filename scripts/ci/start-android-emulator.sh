#!/usr/bin/env bash
# Starts a headless Android emulator for CI and waits until it has booted.
# The default image uses 16 KB memory pages, which Google Play requires apps
# to support; a library that only works with 4 KB pages fails here.
#
#   scripts/ci/start-android-emulator.sh ['system-images;android-37.0;google_apis_ps16k;x86_64']
#
# Needs ANDROID_HOME with cmdline-tools, and /dev/kvm usable by this user.
set -euo pipefail
IMAGE="${1:-system-images;android-37.0;google_apis_ps16k;x86_64}"
SDK="${ANDROID_HOME:?ANDROID_HOME is not set}"
LOG="${EMULATOR_LOG:-ci-artifacts/emulator.log}"
mkdir -p "$(dirname "$LOG")"

[ -w /dev/kvm ] || { echo "error: /dev/kvm is not usable; the emulator would be far too slow" >&2; exit 1; }

# The license answers come from a process substitution, not `yes |`: once
# sdkmanager exits, yes fails with a broken pipe (exit 1 where SIGPIPE is
# ignored, as on GitHub's runners), and pipefail would report that failure.
"$SDK/cmdline-tools/latest/bin/sdkmanager" --install emulator platform-tools "$IMAGE" < <(yes) > /dev/null
image_dir="$SDK/$(printf '%s' "$IMAGE" | tr ';' '/')"
[ -d "$image_dir" ] || { echo "error: sdkmanager did not install $IMAGE (no $image_dir)" >&2; exit 1; }
"$SDK/cmdline-tools/latest/bin/avdmanager" create avd --force \
  --name rnff-ci --package "$IMAGE" --device pixel_6 <<< no > /dev/null

export PATH="$SDK/platform-tools:$PATH"
nohup "$SDK/emulator/emulator" -avd rnff-ci -no-window -no-audio -no-boot-anim \
  -no-snapshot -gpu swiftshader_indirect -memory 4096 -cores 4 > "$LOG" 2>&1 &
echo "emulator pid $!"

adb wait-for-device
for _ in $(seq 1 120); do
  if [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; then
    adb shell settings put global window_animation_scale 0
    adb shell settings put global transition_animation_scale 0
    adb shell settings put global animator_duration_scale 0
    echo "Booted: Android $(adb shell getprop ro.build.version.release | tr -d '\r'), page size $(adb shell getconf PAGE_SIZE | tr -d '\r')"
    exit 0
  fi
  sleep 5
done
echo "error: the emulator did not boot in 10 minutes (see $LOG)" >&2
tail -50 "$LOG" >&2
exit 1
