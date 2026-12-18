# react-native-ffmpeg-classic

LGPL-2.1-only FFmpeg for React Native (>= 0.87, New Architecture), implemented
as a pure C++ Turbo Native Module. See [PLAN.md](PLAN.md) for the design.

**Status: Phase 0.** The module exposes `getBuildInfo()` only, linked against an
avutil-only FFmpeg, to prove the build, linking and packaging on both platforms.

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
./ffmpeg-build/build-android.sh            # -> prebuilt/android/<abi>/
./ffmpeg-build/build-ios.sh                # macOS only, then:
./ffmpeg-build/package-xcframeworks.sh     # -> prebuilt/ios/*.xcframework
```

Every build runs `license-gate.sh`. It fails unless FFmpeg is configured as
**LGPL version 2.1 or later** with only allowlisted external libraries.
Android builds also run `check-android-elf.sh`, which checks 16 KB page
alignment, text relocations and sonames.

Instead of `prebuilt/`, you can point `RNFF_PREBUILT_DIR` at a directory
containing `android/` and/or `ios/`.

## Run the example (Android)

```bash
cd example && npm install
npx react-native start          # Metro, in its own terminal
emulator -avd rnff_api37_16k    # or connect a device
cd android && ./gradlew assembleDebug
adb reverse tcp:8081 tcp:8081
../../scripts/ci/android-smoke-test.sh app/build/outputs/apk/debug/app-debug.apk
```

iOS runs in GitHub Actions (`.github/workflows/ios.yml`, macOS 26 runner).

## License

The wrapper code is MIT. FFmpeg is LGPL 2.1 or later; see PLAN.md section 1
for what that requires of you and of apps that use this library.
