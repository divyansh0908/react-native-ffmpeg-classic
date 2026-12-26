#!/usr/bin/env bash
# Prints the third-party notices for the FFmpeg libraries this package builds:
# what they are, the exact source and changes, the build flags and the
# license texts from the pinned source. Run it from the app directory.
#
#   bash node_modules/react-native-media-forge-ffmpeg/ffmpeg-build/notices.sh > THIRD_PARTY_NOTICES.txt
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/versions.env"
source "$HERE/lib/common.sh"
fetch_ffmpeg >&2
package_version="$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' "$ROOT/package.json" | head -1)"
rule() { printf '%s\n' "========================================================================"; }

cat <<EOF
react-native-media-forge-ffmpeg $package_version: third-party notices

This app includes libavutil, libswresample, libswscale, libavcodec,
libavformat, libavfilter and a modified libfftools from FFmpeg $FFMPEG_TAG,
built as shared libraries under the GNU Lesser General Public License,
version 2.1 or later. The build enables no GPL, nonfree or version 3 parts.

Suggested credit for an app's About or Licenses screen:
  This software uses libraries from the FFmpeg project under the LGPLv2.1.
  https://ffmpeg.org/

EOF
rule
printf '%s\n' "FFmpeg $FFMPEG_TAG (commit $FFMPEG_COMMIT)" \
  "License: GNU Lesser General Public License, version 2.1 or later" \
  "Source: $FFMPEG_REPO, tag $FFMPEG_TAG"
rule
cat <<EOF

Changes: the build copies fftools into the build tree and transforms the
copies with ffmpeg-build/patches/fftools/prepare.py from
react-native-media-forge-ffmpeg $package_version, so the tools run in process
with log callbacks, progress and cancellation. Other FFmpeg files are unchanged.
Keep that package version, or its ffmpeg-build directory, with the FFmpeg
source above: together they are the source for the libraries in this app.

Configure flags shared by every target:
$(common_flags | sed 's/^/  /')

Media components (variant "$VARIANT"):
$(variant_flags | sed 's/^/  /')

Each target adds its own platform and compiler flags. In the app,
Media.getBuildInfo().configuration returns the full configure line.

EOF
cat "$SRC/LICENSE.md"
printf '\n'
cat "$SRC/COPYING.LGPLv2.1"
