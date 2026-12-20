# react-native-ffmpeg-classic

FFmpeg built under LGPL-2.1-or-later for React Native (>= 0.87, New Architecture), implemented
as a pure C++ Turbo Native Module. See [PLAN.md](PLAN.md) for the design.

**Prerelease.** The full build contains FFmpeg n9.1, dav1d, LAME, Opus and
libwebp. Android supports four ABIs from API 24. iOS supports arm64 devices
and arm64 and x86_64 simulators from iOS 15.1. Use a native build or an Expo
development build. Expo Go cannot load these native libraries.

## Transcode and inspect a file

Use the source build below until release archives are available. The local
checkout has no download URLs. A release tarball includes a verified manifest
for Gradle and CocoaPods. Rebuild the native app after changing the package.

```ts
import FFmpeg from 'react-native-ffmpeg-classic';

async function convert(input: string, output: string) {
  const info = await FFmpeg.probe(input);
  console.log(info.durationUs, info.streams);
  const session = FFmpeg.execute(
    ['-n', '-i', input, '-vn', '-c:a', 'libopus', '-b:a', '96k', output],
    {
      onProgress: ({ outTimeUs }) => console.log(outTimeUs),
      onLog: ({ message }) => console.log(message),
    },
  );
  // In a cancel button handler, call session.cancel().
  const { returnCode, cancelled } = await session.result;
  if (!cancelled && returnCode !== 0) throw new Error('FFmpeg failed: ' + returnCode);
}
```

Use a fresh output path ending in `.opus` for this example. Supply plain paths
or local `file://` URLs. Export Photos assets and Android content URIs into
app storage first. Inputs and output locations must be trusted. Network
protocols are disabled. Arguments exclude the executable name. Use
`FFmpeg.parseCommand` for quoted text, with no shell expansion.

One command runs at a time. Cancellation is cooperative and returns 255.
A cancelled job may leave a partial file. Probe runs on a separate worker
and rejects on input errors. Its result includes the container format,
duration in microseconds (null if unknown), and each stream's codec, type,
dimensions, sample rate, channels and display rotation in degrees when available.
Use `FFmpeg.setLogLevel(24)` to limit future commands to warnings and errors.
Interactive stdin, reports, progress URLs and process-wide CPU or allocation
settings are unsupported. Diagnostic logs may include file paths.

`FFmpeg.getBuildInfo()` reports library versions, licenses and registered
components. Check hardware availability on each device. For example, select
`h264_mediacodec` on Android or `h264_videotoolbox` on iOS. A registered
encoder can still fail to open, especially when an app is backgrounded.

## Engine checks

Run `host-tests/run.sh` on Linux with GCC, G++, make, NASM and Python 3.
It builds a small WAV test configuration, audits the writable symbol list,
runs 500 sessions in one process and compares audio output with the standalone
CLI. Set `SANITIZE=address,undefined` or `SANITIZE=thread` for separate builds.
The mobile smoke tests use the full binaries, encode generated audio with
Opus, check progress delivery and cancel a second session.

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

## Distribution checklist

The React Native wrapper uses the MIT license. The native release includes
LGPL-2.1-or-later FFmpeg and a modified fftools shared library. The release
source archive includes the transformation script in
`ffmpeg-build/patches/fftools`. The build excludes GPL, nonfree and version 3
components. That configuration alone does not establish patent clearance.

- Include the release's `THIRD_PARTY_NOTICES.txt` and license texts in your app.
  Credit [FFmpeg](https://ffmpeg.org/) in About and link to the exact source
  archive for the binaries you ship. Retain any local patches and rebuild instructions.
- Keep the shared libraries replaceable. Document how to rebuild and relink
  with `RNFF_PREBUILT_DIR`. Review distribution terms and the App Store EULA
  with counsel, including reverse engineering for debugging library modifications.
- Review codec patents, particularly H.264, HEVC and AAC, for your markets.
  The full variant includes these codecs.
- Review the framework privacy manifests against the app's actual file use.
  The supplied declarations assume app-container files and elapsed-time measurement.

See [FFmpeg's legal checklist](https://ffmpeg.org/legal.html),
[LGPL 2.1 section 6](https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html)
and [Apple's API reasons](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitypereasons).
