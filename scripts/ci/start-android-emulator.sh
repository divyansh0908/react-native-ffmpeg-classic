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
export ANDROID_AVD_HOME="${ANDROID_AVD_HOME:-${RUNNER_TEMP:-$HOME/.android}/avd}"
mkdir -p "$ANDROID_AVD_HOME"
"$SDK/cmdline-tools/latest/bin/avdmanager" create avd --force \
  --name rnff-ci --package "$IMAGE" --device pixel_6 <<< no > /dev/null
test -s "$ANDROID_AVD_HOME/rnff-ci.ini" || { echo "Missing rnff-ci.ini in $ANDROID_AVD_HOME" >&2; exit 1; }

# The emulator quits at once unless 1.2 times the userdata partition is free on
# the AVD's disk. avdmanager gives this image 10 GB (12 GB free needed, more
# than a hosted runner has left after building the app); 6 GB is the least the
# emulator accepts for it, and smaller values are raised to that.
DATA_MB=6144
echo "free disk space for the AVD: $(df -Pm "${ANDROID_AVD_HOME:-$HOME}" | awk 'NR == 2 { print $4 }') MB, needs about $((DATA_MB * 12 / 10)) MB"

export PATH="$SDK/platform-tools:$PATH"
nohup "$SDK/emulator/emulator" -avd rnff-ci -no-window -no-audio -no-boot-anim \
  -no-snapshot -gpu swiftshader_indirect -memory 4096 -cores 4 \
  -partition-size "$DATA_MB" > "$LOG" 2>&1 &
emulator_pid=$!
echo "emulator pid $emulator_pid"

fail() {
  echo "error: $1; the end of $LOG:" >&2
  tail -50 "$LOG" >&2
  exit 1
}

# Poll rather than `adb wait-for-device`, which waits forever once the
# emulator has quit, and stop as soon as the emulator process is gone.
adb start-server
deadline=$((SECONDS + 600))
until [ "$(timeout 20 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do
  kill -0 "$emulator_pid" 2>/dev/null || fail "the emulator quit before it booted"
  [ "$SECONDS" -lt "$deadline" ] || fail "the emulator did not boot in 10 minutes"
  sleep 5
done
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
[ "$(adb shell getconf PAGE_SIZE | tr -d '\r')" = 16384 ] || fail "expected a 16 KB emulator"
echo "Booted: Android $(adb shell getprop ro.build.version.release | tr -d '\r')," \
  "page size $(adb shell getconf PAGE_SIZE | tr -d '\r')," \
  "/data $(adb shell df -h /data | awk 'NR == 2 { print $2 }')"
