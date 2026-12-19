# react-native-ffmpeg-classic

LGPL-2.1-only FFmpeg for React Native (>= 0.87, New Architecture), implemented
as a pure C++ Turbo Native Module. See [PLAN.md](PLAN.md) for the design.

**Status: Phase 1 (binary pipeline).** FFmpeg n9.1 builds in full, with dav1d,
LAME, Opus and libwebp, for 4 Android ABIs and 3 iOS slices, from the pins in
`ffmpeg-build/versions.env`. The module exposes `getBuildInfo()` only, which
reports every library's version and license and probes the components the
package promises. The ffmpeg engine and its JS API come in Phases 2 and 3.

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

## Releases

Pushing a tag `v*` runs `.github/workflows/release.yml`: it builds both
platforms (`android.yml`, `ios.yml`), packages them (`package.sh`), writes the
license notices (`notices.sh`) and the complete corresponding source
(`source-bundle.sh`, which the LGPL requires), and attaches everything with
`prebuilt.json` and `SHA256SUMS` to a **draft** GitHub Release for review.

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

The wrapper code is MIT. FFmpeg is LGPL 2.1 or later; see PLAN.md section 1
for what that requires of you and of apps that use this library.
