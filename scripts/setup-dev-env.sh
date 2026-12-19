#!/usr/bin/env bash
# One-time Ubuntu setup for react-native-ffmpeg-classic (Phase 0).
# Run it yourself: it asks for your sudo password and for you to accept the
# Android SDK license. Re-running it is safe.
set -euo pipefail

SDK_ROOT="${ANDROID_HOME:-$HOME/Android/Sdk}"
CMDLINE_ZIP="commandlinetools-linux-17093898_latest.zip"
CMDLINE_SHA1="004febf4fc1c08a429c3a8bb9811ce5b48c69652"   # from Google's repository2-3.xml
NDK_VERSION="28.2.13676358"                                 # pinned by React Native 0.89
PLATFORM="platforms;android-37.0"                           # RN 0.89 compileSdk 37
SYSTEM_IMAGE="system-images;android-37.0;google_apis_ps16k;x86_64"   # 16 KB page-size emulator
AVD_NAME="rnff_api37_16k"

echo "==> 1/4 apt packages (JDK 17, build tools for FFmpeg and its libraries)"
sudo apt-get update
sudo apt-get install -y openjdk-17-jdk ninja-build nasm pkg-config make unzip cmake python3 curl xz-utils

JAVA_HOME="/usr/lib/jvm/java-17-openjdk-amd64"
export JAVA_HOME PATH="$JAVA_HOME/bin:$PATH"

echo "==> 2/4 Android command-line tools -> $SDK_ROOT"
if [ ! -x "$SDK_ROOT/cmdline-tools/latest/bin/sdkmanager" ]; then
  tmp="$(mktemp -d)"
  curl -fL --retry 3 -o "$tmp/$CMDLINE_ZIP" "https://dl.google.com/android/repository/$CMDLINE_ZIP"
  echo "$CMDLINE_SHA1  $tmp/$CMDLINE_ZIP" | sha1sum -c -
  mkdir -p "$SDK_ROOT/cmdline-tools"
  unzip -q "$tmp/$CMDLINE_ZIP" -d "$tmp"
  rm -rf "$SDK_ROOT/cmdline-tools/latest"
  mv "$tmp/cmdline-tools" "$SDK_ROOT/cmdline-tools/latest"
  rm -rf "$tmp"
fi
SDKMANAGER="$SDK_ROOT/cmdline-tools/latest/bin/sdkmanager"

echo "==> 3/4 Android SDK license: read it and answer for yourself"
"$SDKMANAGER" --sdk_root="$SDK_ROOT" --licenses

echo "==> 4/4 SDK packages (about 3 GB: NDK, platform, emulator, 16 KB system image)"
"$SDKMANAGER" --sdk_root="$SDK_ROOT" \
  "platform-tools" "ndk;$NDK_VERSION" "$PLATFORM" "emulator" "$SYSTEM_IMAGE"

if ! "$SDK_ROOT/cmdline-tools/latest/bin/avdmanager" list avd -c | grep -x "$AVD_NAME" >/dev/null; then
  echo "no" | "$SDK_ROOT/cmdline-tools/latest/bin/avdmanager" create avd \
    -n "$AVD_NAME" -k "$SYSTEM_IMAGE" -d pixel_7
fi

cat <<EOF

Done. The project's scripts load these through scripts/env.sh. To have them in
every shell too, add these lines to ~/.bashrc:

  export JAVA_HOME=$JAVA_HOME
  export ANDROID_HOME=$SDK_ROOT
  export PATH=\$JAVA_HOME/bin:\$ANDROID_HOME/platform-tools:\$ANDROID_HOME/emulator:\$PATH
EOF
