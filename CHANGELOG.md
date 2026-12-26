# Changelog

All notable changes to react-native-media-forge and
react-native-media-forge-ffmpeg. Both packages share one version number.
Each release lists the environments it was tested in.

## 0.2.0-alpha.3 (2026-12-26)

Published to npm under the `alpha` and `latest` tags.

The first npm release since 0.2.0-alpha.1. It also ships every change listed
under 0.2.0-alpha.2, which was never published.

### Changed

- Both TypeScript packages are split into smaller modules: the entry point,
  transforms, sessions, metadata, validation and the edit protocol. The core
  also has its own modules for the video pipeline and for finding the
  optional plugin. Each output profile now lists the edits it allows by
  opcode. The public API and the numeric bridge to native code are
  unchanged.
- The edit protocol and validation files are identical in both packages, and
  the contract test fails if they drift apart. The tarballs include the new
  files: 25 files in the core (18 before) and 39 in the plugin (34 before).
- The example app's startup smoke test and reliability checks move into
  `example/src`, and `App.tsx` only draws the screen. The scenarios, their
  limits and the CI log markers are unchanged. The example tests now check
  a successful run with and without the plugin, a failed export, and that
  stopping cancels the running session.

### Documentation

- `rules.md` now requires JSDoc on every type member and parameter, with
  units, ranges, defaults and failure modes. Both Codegen specs document
  each member to match.
- The contributor guide describes the new module layout and why the two
  packages keep separate copies of the protocol files.

### Tested environments

| Check | Environment | Result |
| --- | --- | --- |
| Unit, contract and example Jest tests, lint, strict typecheck, format and docs checks | Ubuntu 22.04.5 LTS, Node 24.17.0, npm 11.13.0, at the release commit and at each commit of the module split | Passed |
| `npm run pack:npm` and offline install of both tarballs (`verify-consumer.mjs`) | Same | Passed. 25 files in the core tarball and 39 in the plugin's |

Not yet tested: anything in this release on a device, emulator or
simulator. The device checks under 0.2.0-alpha.2 ran before both its input
checks and this module split.

## 0.2.0-alpha.2 (2026-12-25)

Not published to npm. Its changes ship in 0.2.0-alpha.3.

### Added

- `scripts/ci/consumer-app.sh` creates a clean React Native app, installs
  the published packages (or the local tarballs) and builds it core only,
  with the plugin, and core only again after removing the plugin. It checks
  each APK's libraries and 16 KB alignment and can launch each build on a
  connected device.

### Fixed

- Android: adding the plugin to an app that was already built and then
  rebuilding gave an APK without the FFmpeg libraries, and the app crashed
  at startup with `couldn't find DSO to load: libswresample_rnff.so`.
  CMake ran again inside the build, but the Android Gradle Plugin kept the
  library list from its earlier configure. The plugin now copies its
  libraries into the app's native library output itself. With
  0.2.0-alpha.1, delete `android/app/.cxx` after installing the plugin.
- Both TypeScript entry points now check requests before any native call.
  They reject file URIs with a host other than `localhost`, a query or a
  fragment, more than one `frameAt` edit, unknown option keys and
  callbacks that are not functions. Calls that passed such input now throw
  synchronously. A session keeps the callbacks it started with, even if
  the caller changes the options object afterwards.
- `Media.probe` rejects unknown engines and `Media.setLogLevel` rejects
  non-integer levels before crossing the native boundary.
- The plugin's `notices.sh` output names the plugin version, the FFmpeg tag
  and commit, the fftools changes, the shared configure flags and the media
  components, and suggests a credit line. Before, it held only the license
  texts.

### Documentation

- The GitHub repository is renamed to react-native-media-forge, and the
  documentation moves to https://divyansh0908.github.io/react-native-media-forge/.
  Both packages' homepage, repository and issues links point to the new
  name. The old documentation address no longer works.
- The root README now holds the migration guide from
  react-native-ffmpeg-classic, which replaces `SOURCE_ONLY_MIGRATION.md`,
  installs both packages from npm and links the documentation site and npm
  pages.
- Both packages' npm descriptions and homepages point to the documentation
  site, and they gain keywords and an issues link. The READMEs now open with
  requirements, a quick start and a table of tasks linked to the guides. The
  root README adds a repository layout and a table of development commands.
- The core package README no longer tells readers to install a plugin
  "tarball".
- The API reference, guides and package READMEs describe the accepted file
  URIs, callback rules and session results.
- Shared the documentation banner with the root README and made the GitHub
  repository link accessible from the mobile documentation header and menu.
- `npm run docs` builds the site and checks its links, assets, anchors and
  version. A Docs workflow runs the check when docs change.
- Added repository rules, agent instructions and a contributor guide to
  the internals, and shared ESLint, Prettier and strict TypeScript checks
  that CI now runs.

### Tested environments

The device checks below ran before the stricter input checks above. The
example checks ran on code identical to 0.2.0-alpha.1 apart from READMEs
and `notices.sh`. The clean app checks ran on tarballs from
`npm run pack:npm` that carried the Android packaging fix. The input
checks are covered by the unit, contract and example Jest tests.

| Check | Environment | Result |
| --- | --- | --- |
| Combined example smoke test and build info | Android 15 emulator, 16 KB pages, x86_64 | Passed |
| Reliability checks (`android-reliability-test.sh`) | Same emulator, combined build | Passed |
| Clean React Native 0.87.0 app (`consumer-app.sh`): core only, then with the plugin, then core only after removing it | Built for arm64-v8a, armeabi-v7a, x86_64 and x86 on Linux; each build launched on the same emulator | Passed. APKs of 55,200 KB, 72,604 KB and 55,200 KB; FFmpeg n9.1 reported only with the plugin |
| The same steps with the published 0.2.0-alpha.1 plugin | Same | Failed: no FFmpeg libraries in the APK and a crash at startup, fixed above |
| Unit, contract and example Jest tests, lint, strict typecheck, format and docs checks | Ubuntu 22.04.5 LTS, Node 24.17.0, npm 11.13.0, at the release commit | Passed |
| `npm run pack:npm` and offline install of both tarballs (`verify-consumer.mjs`) | Same | Passed. 18 files in the core tarball and 34 in the plugin's, as in 0.2.0-alpha.1 |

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

Not yet tested: the stricter input checks on a device or simulator, an iOS
build of this release, HEVC recordings, insufficient storage and physical
devices.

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
- Documentation site at https://divyansh0908.github.io/react-native-media-forge/.

### Tested environments

| Check | Environment | Result |
| --- | --- | --- |
| Both packages install together | Clean install from the public registry, plugin checksum verified | Passed |
| Native core app | Android 15 and Android 17 emulators with 16 KB pages | Passed |
| Combined app | Android 17 emulator with 16 KB pages | Passed |
| Native and combined apps | iOS simulator on a GitHub macos-26 runner with Xcode 26, [run 51396069782](https://github.com/divyansh0908/react-native-media-forge/actions/runs/51396069782) at cab02f1 | Passed |
| Host tests with sanitizers | Ubuntu 24.04, [run 51398477410](https://github.com/divyansh0908/react-native-media-forge/actions/runs/51398477410) at 13b5811 | Passed |
| Plugin build from the installed package | Android x86_64 from cached pinned source, seven libraries checked | Passed |
| Existing app on a Mac | Reported working by a tester. Versions not yet recorded | Passed |

Not yet tested: physical iOS and Android devices, the published iOS plugin
CLI, every advertised Android ABI from the published CLI, the minimum
React Native version, and the combined app on Android 15.
