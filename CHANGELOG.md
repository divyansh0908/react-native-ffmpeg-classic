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

- The plugin's `notices.sh` output names the plugin version, the FFmpeg tag
  and commit, the fftools changes, the shared configure flags and the media
  components, and suggests a credit line. Before, it held only the license
  texts.

### Documentation

- The root README and migration guide install both packages from npm and
  link the documentation site and npm pages.
- `npm run docs` builds the site and checks its links, assets, anchors and
  version. A Docs workflow runs the check when docs change.
- The core package README published in 0.2.0-alpha.1 still tells readers to
  install a plugin "tarball". The source README is fixed and ships with the
  next alpha.

## 0.2.0-alpha.1 (2026-12-24)

Published to npm under the `alpha` tag.

### Breaking changes

- Replaces react-native-ffmpeg-classic. The 0.1 alphas depend on withdrawn
  binary downloads. See [SOURCE_ONLY_MIGRATION.md](SOURCE_ONLY_MIGRATION.md).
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
