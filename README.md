# react-native-ffmpeg-classic

LGPL-2.1-or-later FFmpeg for React Native (>= 0.87, New Architecture), implemented
as a pure C++ Turbo Native Module.

The npm alpha supports media probing, transcoding, progress and cancellation.
The source on this branch exposes only `getBuildInfo()` for checking the native build.

## Install

```sh
npm install react-native-ffmpeg-classic@alpha
npx pod-install  # iOS only
```

Rebuild your native app after installation.

## Layout

| Path | What |
|---|---|
| `src/` | TypeScript: codegen spec (`NativeFFmpegClassic.ts`) and public API |
| `cpp/` | The C++ TurboModule, shared by iOS and Android |
| `android/` | `CMakeLists.txt` + `prebuilt.cmake` only (pure C++ dependency, no Gradle) |
| `ios/` | `FFmpegClassicModuleProvider` (hands the C++ module to React Native) |
| `RNFFmpegClassic.podspec` | iOS integration |
| `ffmpeg-build/` | Scripts that build FFmpeg; not published to npm |
| `example/` | React Native 0.89 app wired to the library in the parent folder |

## Build FFmpeg

```bash
./scripts/setup-dev-env.sh                 # once, on Ubuntu (JDK 17, SDK, NDK, emulator)
./ffmpeg-build/build-android.sh            # -> prebuilt/android/<abi>/ (or name ABIs)
./ffmpeg-build/build-ios.sh                # macOS only, then:
./ffmpeg-build/package-xcframeworks.sh     # -> prebuilt/ios/*.xcframework
```

Each target first builds the external libraries (`ffmpeg-build/externals/`)
from upstream tarballs whose SHA-256 is pinned in `versions.env`, as static
archives that end up inside the FFmpeg libraries with their symbols hidden.

Every build runs `license-gate.sh`. It fails unless FFmpeg is configured as
**LGPL version 2.1 or later** with exactly the allowlisted libraries, checked
against every external and hardware library FFmpeg's configure knows about.
Android builds also run `check-android-elf.sh` (16 KB page alignment, no text
relocations, sonames, only FFmpeg's API exported); `package-xcframeworks.sh`
checks the same on iOS. Neither platform's binaries may contain a path from
the build machine. `ffmpeg-build/size-report.sh` prints the sizes per ABI.

Instead of `prebuilt/`, you can point `RNFF_PREBUILT_DIR` at a directory
containing `android/` and/or `ios/`.

## Run the example (Android)

```bash
cd example && npm install
emulator -avd rnff_api37_16k &  # or connect a device
cd android && ./gradlew assembleRelease
../../scripts/ci/android-smoke-test.sh app/build/outputs/apk/release/app-release.apk
```

A release APK bundles its JS, so it needs no Metro. CI runs the same test on a
16 KB-page emulator (`.github/workflows/android.yml`). iOS builds and runs in
GitHub Actions (`.github/workflows/ios.yml`, macOS 26 runner).

## License

The wrapper uses the MIT license. FFmpeg is licensed under LGPL-2.1-or-later.
See [FFmpeg’s licensing guidance](https://ffmpeg.org/legal.html) for distribution details.
