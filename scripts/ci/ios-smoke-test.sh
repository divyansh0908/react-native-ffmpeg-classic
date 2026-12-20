#!/usr/bin/env bash
# Installs the example app in a simulator, launches it, and checks the build
# info the C++ TurboModule reports (check-build-info.py). Saves logs and a
# screenshot to ci-artifacts/.
#
#   scripts/ci/ios-smoke-test.sh path/to/FFmpegClassicExample.app
set -euo pipefail
APP="${1:?usage: ios-smoke-test.sh <app>}"
ART="ci-artifacts"
mkdir -p "$ART"

# Newest available iOS runtime, first iPhone on it.
DEVICE_ID="$(xcrun simctl list devices available -j | python3 -c '
import json, re, sys
data = json.load(sys.stdin)["devices"]
def ver(rt):
    m = re.search(r"iOS-(\d+)-(\d+)", rt)
    return (int(m.group(1)), int(m.group(2))) if m else (0, 0)
for rt in sorted((r for r in data if "iOS" in r), key=ver, reverse=True):
    phones = [d for d in data[rt] if d["name"].startswith("iPhone")]
    if phones:
        print(phones[0]["udid"]); break
')"
[ -n "$DEVICE_ID" ] || { echo "No iPhone simulator available"; xcrun simctl list devices; exit 1; }
echo "Simulator: $DEVICE_ID"

xcrun simctl boot "$DEVICE_ID" 2>/dev/null || true
xcrun simctl bootstatus "$DEVICE_ID" -b
xcrun simctl install "$DEVICE_ID" "$APP"
BUNDLE_ID="$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$APP/Info.plist")"
EXE="$(/usr/libexec/PlistBuddy -c 'Print CFBundleExecutable' "$APP/Info.plist")"

: > "$ART/ios-device.log"
xcrun simctl spawn "$DEVICE_ID" log stream --level debug --style compact \
  --predicate "process == \"$EXE\"" >> "$ART/ios-device.log" 2>&1 &
LOG_PID=$!
trap 'kill $LOG_PID 2>/dev/null || true' EXIT
sleep 3

nonce="$(uuidgen)"
container="$(xcrun simctl get_app_container "$DEVICE_ID" "$BUNDLE_ID" data)"
prefs="$container/Library/Preferences/$BUNDLE_ID.plist"
xcrun simctl launch "$DEVICE_ID" "$BUNDLE_ID" -RNFFTestNonce "$nonce"
for _ in $(seq 1 120); do
  if grep -q RNFF_ENGINE_OK "$ART/ios-device.log" &&
     grep -q 'RNFF_BUILD_INFO ' "$ART/ios-device.log"; then break; fi
  if [ -f "$prefs" ] && python3 scripts/ci/ios-result.py "$prefs" "$nonce" > "$ART/ios-result.log"; then
    cat "$ART/ios-result.log" >> "$ART/ios-device.log"
    break
  fi
  grep -Eq 'RNFF_ENGINE_ERROR|RNFF_BUILD_INFO_ERROR' "$ART/ios-device.log" && break
  sleep 1
done
sleep 2
xcrun simctl io "$DEVICE_ID" screenshot "$ART/ios-screenshot.png" || true

if ! grep -q RNFF_ENGINE_OK "$ART/ios-device.log"; then
  tail -35 "$ART/ios-device.log" || true
  find "$HOME/Library/Logs/DiagnosticReports" -name "$EXE*.ips" -exec cp {} "$ART" \; || true
  for report in "$ART"/*.ips; do
    [ -f "$report" ] || continue
    grep -E '"termination"|"exception"|"asi"' "$report" | cut -c1-1400 || true
  done
fi
echo "---- RNFF lines ----"
grep -E 'RNFF_(BUILD_INFO|CONFIGURATION|ENGINE)' "$ART/ios-device.log" || true

if grep -q 'RNFF_BUILD_INFO_ERROR' "$ART/ios-device.log"; then
  echo "::error::The module threw (see ios-device.log)"; exit 1
fi
if ! python3 "$(dirname "$0")/check-build-info.py" "$ART/ios-device.log"; then
  echo "::error::The build info check failed (see ios-device.log and ios-screenshot.png)"
  exit 1
fi
echo "OK: iOS app loaded the C++ TurboModule; every FFmpeg library reports LGPL version 2.1 or later"

grep -q RNFF_ENGINE_OK "$ART/ios-device.log" || { echo "Engine smoke test failed"; exit 1; }
