#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bash "$here/build-ios.sh"
bash "$here/package-xcframeworks.sh"
