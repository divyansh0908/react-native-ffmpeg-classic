#!/usr/bin/env bash
# Run both iOS build stages: compile slices, then package dynamic XCFrameworks.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bash "$here/build-ios.sh"
bash "$here/package-xcframeworks.sh"
