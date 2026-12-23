#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/versions.env"
source "$HERE/lib/common.sh"
fetch_ffmpeg >&2
printf 'FFmpeg %s (https://ffmpeg.org)\n' "$FFMPEG_TAG"
printf 'Modified fftools for in-process execution, callbacks and cancellation. See patches/fftools/prepare.py.\n'
printf 'This build uses FFmpeg under the GNU LGPL version 2.1 or later.\n\n'
cat "$SRC/LICENSE.md" "$SRC/COPYING.LGPLv2.1"
