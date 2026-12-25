# Changelog

All notable changes to react-native-media-forge and
react-native-media-forge-ffmpeg. Both packages share one version number.
Each release lists the environments it was tested in.

## Unreleased

### Added

- `scripts/ci/consumer-app.sh` creates a clean React Native app, installs
  the published packages (or the local tarballs) and builds it core only,
  with the plugin, and core only again after removing the plugin. It checks
  each APK's libraries and 16 KB alignment and can launch each build on a
  connected device.

### Fixed

- Both TypeScript entry points reject malformed/non-local file URIs,
  repeated frame-selection edits and invalid callback options before
  native dispatch. Session event handlers remain stable if the caller
  changes their options object after starting a job.
- Reject unknown probe engines and invalid non-integer FFmpeg log levels
  before crossing the native boundary.

- Android: adding the plugin to an app that was already built and then
  rebuilding gave an APK without the FFmpeg libraries, and the app crashed
  at startup with `couldn't find DSO to load: libswresample_rnff.so`.
  CMake ran again inside the build, but the Android Gradle Plugin kept the
  library list from its earlier configure. The plugin now copies its
  libraries into the app's native library output itself. With
  0.2.0-alpha.1, delete `android/app/.cxx` after installing the plugin.
- The plugin's `notices.sh` output names the plugin version, the FFmpeg tag
  and commit, the fftools changes, the shared configure flags and the media
  components, and suggests a credit line. Before, it held only the license
  texts.

### Documentation

- Shared the documentation banner with the root README and made the GitHub
  repository link accessible from the mobile documentation header and menu.
- Added repository-specific agent instructions, coding rules, strict
  TypeScript checks and shared ESLint/Prettier checks to the development
  workflow. Updated the API reference, contributor guide and examples to
  describe local paths, callback ownership and session results.
- The root README and migration guide install both packages from npm and
  link the documentation site and npm pages.
- Both packages' npm descriptions and homepages point to the documentation
  site, and they gain keywords and an issues link. The READMEs now open with
  requirements, a quick start and a table of tasks linked to the guides. The
  root README adds a repository layout and a table of development commands.
- `npm run docs` builds the site and checks its links, assets, anchors and
  version. A Docs workflow runs the check when docs change.
- The core package README published in 0.2.0-alpha.1 still tells readers to
  install a plugin "tarball". The source README is fixed and ships with the
  next alpha.

### Tested since 0.2.0-alpha.1

The example checks ran on code identical to the published 0.2.0-alpha.1
packages, apart from READMEs and `notices.sh`. The clean app checks ran
on the tarballs from `npm run pack:npm`, which also carry the Android
packaging fix above.

| Check | Environment | Result |
| --- | --- | --- |
| Combined example smoke test and build info | Android 15 emulator, 16 KB pages, x86_64 | Passed |
| Reliability checks (`android-reliability-test.sh`) | Same emulator, combined build | Passed |
| Clean React Native 0.87.0 app (`consumer-app.sh`): core only, then with the plugin, then core only after removing it | Built for arm64-v8a, armeabi-v7a, x86_64 and x86 on Linux; each build launched on the same emulator | Passed. APKs of 55,200 KB, 72,604 KB and 55,200 KB; FFmpeg n9.1 reported only with the plugin |
| The same steps with the published 0.2.0-alpha.1 plugin | Same | Failed: no FFmpeg libraries in the APK and a crash at startup, fixed above |

React Native 0.87 apps build with NDK 27.1.12297006, and the plugin builds
FFmpeg with NDK 28.2.13676358, so both must be installed. Gradle
installed 27.1 by itself in this test.

The reliability checks ran four sessions at once, cancelled five merges
before and during progress, ran an export while the app was in the
background, and recorded these expected failures. None left a file behind.

| Case | Native core | FFmpeg plugin |
| --- | --- | --- |
| Destination already exists | Rejects with `Expected new local output` and leaves the file unchanged | Not tested |
| Missing input file | Rejects with `Failed to instantiate extractor.` | Not tested |
| Corrupt input | Rejects (`Failed to instantiate extractor.` for a copy, `setDataSource failed` for an encode) | Resolves with a negative FFmpeg code, `-1094995529` (invalid data) |
| Truncated MP4 | Rejects with `Required H.264 or AAC track missing` (copy) or `Expected MP4 input` (encode) | Not tested |
| No audio track for m4a | Rejects with `Required H.264 or AAC track missing` | Not applicable |
| WAV into the mp4 profile | Rejects with `Required H.264 or AAC track missing` | Not applicable |
| Merge of clips with and without audio | Rejects with `Mixed audio presence` | Not applicable |

Not yet tested: HEVC recordings, insufficient storage and physical devices.

## 0.2.0-alpha.1 (2026-12-24)

Published to npm under the `alpha` tag.

### Breaking changes

- Replaces react-native-ffmpeg-classic. The 0.1 alphas depend on withdrawn
  binary downloads. See [migration guide](README.md#migrating-from-react-native-ffmpeg-classic).
- Import from react-native-media-forge. Typed transform requests replace
  FFmpeg command strings. Raw FFmpeg commands are not part of the API.
- Neither package ships native binaries.

### Added

- Native core with AVFoundation on iOS and Media3 Transformer,
  MediaExtractor, MediaMuxer and MediaMetadataRetriever on Android:
  `Media.transform` with the mp4, m4a and jpeg profiles, the `Media.video`
  helpers (compress, trim, crop, rotate, resize and merge of up to 16
  clips), `Media.pipeline`, `Media.extractAudio`, `Media.thumbnail` and
  `Media.probe`. Sessions report progress and can be cancelled.
- Optional source-only FFmpeg plugin with the wav-pcm16, flac, png, bmp and
  avi-ffv1 profiles, built locally from FFmpeg n9.1 under LGPL 2.1 or later
  by the `media-forge-ffmpeg doctor` and `build` commands.
- `Media.isFFmpegAvailable()` and `Media.probe(path, 'ffmpeg')`.
- Documentation site at https://divyansh0908.github.io/react-native-ffmpeg-classic/.

### Tested environments

| Check | Environment | Result |
| --- | --- | --- |
| Both packages install together | Clean install from the public registry, plugin checksum verified | Passed |
| Native core app | Android 15 and Android 17 emulators with 16 KB pages | Passed |
| Combined app | Android 17 emulator with 16 KB pages | Passed |
| Native and combined apps | iOS simulator on a GitHub macos-26 runner with Xcode 26, [run 51396069782](https://github.com/divyansh0908/react-native-ffmpeg-classic/actions/runs/51396069782) at cab02f1 | Passed |
| Host tests with sanitizers | Ubuntu 24.04, [run 51398477410](https://github.com/divyansh0908/react-native-ffmpeg-classic/actions/runs/51398477410) at 13b5811 | Passed |
| Plugin build from the installed package | Android x86_64 from cached pinned source, seven libraries checked | Passed |
| Existing app on a Mac | Reported working by a tester. Versions not yet recorded | Passed |

Not yet tested: physical iOS and Android devices, the published iOS plugin
CLI, every advertised Android ABI from the published CLI, the minimum
React Native version, and the combined app on Android 15.
