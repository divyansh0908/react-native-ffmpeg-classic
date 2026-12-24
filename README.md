# React Native Media Forge

Video, audio and image editing for React Native 0.87+ with the New
Architecture. The native core trims, crops, rotates, resizes, compresses and
merges phone recordings with AndroidX Media3 and AVFoundation. An optional
plugin adds FFmpeg for WAV, FLAC, PNG, BMP and lossless AVI, and you build it
from source on your machine.

**[Documentation](https://divyansh0908.github.io/react-native-ffmpeg-classic/)** ·
[Installation](https://divyansh0908.github.io/react-native-ffmpeg-classic/installation.html) ·
[API reference](https://divyansh0908.github.io/react-native-ffmpeg-classic/api.html) ·
[Troubleshooting](https://divyansh0908.github.io/react-native-ffmpeg-classic/troubleshooting.html) ·
[Changelog](CHANGELOG.md)

> **Alpha.** Both packages are 0.2.0 alphas for testing, and the API can
> change before 1.0.

## Packages

| Package | What it does | Native code |
| --- | --- | --- |
| [react-native-media-forge](https://www.npmjs.com/package/react-native-media-forge) · [README](packages/core/README.md) | H.264/AAC video editing, compression, merging, M4A audio, JPEG thumbnails and metadata | Java with Media3 on Android, Objective-C++ with AVFoundation on iOS |
| [react-native-media-forge-ffmpeg](https://www.npmjs.com/package/react-native-media-forge-ffmpeg) · [README](packages/ffmpeg/README.md) | Optional WAV, FLAC, PNG, BMP and FFV1 edits | A C++ TurboModule over FFmpeg n9.1 (LGPL), built locally |

Most apps need only the core. Add the plugin when you work with formats
other than H.264/AAC video.

## Quick start

```sh
npm install --save-exact react-native-media-forge@alpha
(cd ios && bundle exec pod install)
npx react-native run-ios        # or run-android
```

```ts
import Media from 'react-native-media-forge';

const session = Media.pipeline(input)
  .trim(0, 5000)
  .compress({ preset: 'small' })
  .export(output, { onProgress: e => console.log(e.outTimeUs) });

const { returnCode, cancelled } = await session.result; // 0 = done, 255 = cancelled
```

`input` and `output` are local paths in your app's storage, and `output`
must be a new file. [Your first export](https://divyansh0908.github.io/react-native-ffmpeg-classic/first.html)
walks through a complete screen, and the
[core README](packages/core/README.md) lists every operation.

To add the FFmpeg plugin, see its [README](packages/ffmpeg/README.md) or the
[plugin guide](https://divyansh0908.github.io/react-native-ffmpeg-classic/plugin.html).

## Documentation

| Read | To |
| --- | --- |
| [Installation](https://divyansh0908.github.io/react-native-ffmpeg-classic/installation.html) | Check requirements, install and confirm the module is linked |
| [Edit and compress video](https://divyansh0908.github.io/react-native-ffmpeg-classic/video.html) | Combine edits, pick a bitrate and join clips |
| [Audio and thumbnails](https://divyansh0908.github.io/react-native-ffmpeg-classic/audio.html) | Save a soundtrack or a frame, and process audio and images with the plugin |
| [Progress and cancellation](https://divyansh0908.github.io/react-native-ffmpeg-classic/sessions.html) | Track a job, cancel it and read the result |
| [Optional FFmpeg plugin](https://divyansh0908.github.io/react-native-ffmpeg-classic/plugin.html) | Build FFmpeg for iOS and Android |
| [Licenses and limitations](https://divyansh0908.github.io/react-native-ffmpeg-classic/licensing.html) | Know what to include when you ship, in plain language |
| [Troubleshooting](https://divyansh0908.github.io/react-native-ffmpeg-classic/troubleshooting.html) | Fix a missing module, an unsupported recording or a bad path |

## Migrating from react-native-ffmpeg-classic

The 0.1.0 alphas of `react-native-ffmpeg-classic` depend on download URLs
that no longer work, so a clean native build fails.
[SOURCE_ONLY_MIGRATION.md](SOURCE_ONLY_MIGRATION.md) shows how to move to
Media Forge.

## Develop in this repository

### Layout

| Path | Contents |
| --- | --- |
| `packages/core` | The native core: TypeScript API, Android module and iOS module |
| `packages/ffmpeg` | The plugin: TypeScript API, C++ TurboModule, `media-forge-ffmpeg` CLI and FFmpeg build scripts in `ffmpeg-build` |
| `example` | A React Native app that runs smoke and reliability checks on a device |
| `docs` | Sources for the documentation site |
| `scripts/ci` | Packing, emulator, device and clean-app checks |

### Setup

Use Node 24 and npm 11. On Ubuntu, `scripts/setup-dev-env.sh` installs the
Android SDK, the NDK and the build tools once. iOS work needs a Mac with
Xcode.

```sh
npm ci
```

### Common tasks

| Command | What it does |
| --- | --- |
| `npm test` | Runs both packages' unit tests through Turborepo |
| `npm run pack:npm` | Writes both npm tarballs to `dist/` and checks they install in a clean app. It publishes nothing. |
| `npm run docs` | Builds the documentation site into `dist/docs` and checks its links, anchors and version |
| `cd example && npm ci && npm test -- --runInBand` | Runs the example's Jest tests |
| `cd example && npm run android` | Runs the example on a device or emulator, core only by default |

### Test with the FFmpeg plugin

Build FFmpeg for the platform, then build the example with
`MEDIA_FORGE_FFMPEG=1`:

```sh
bash packages/ffmpeg/ffmpeg-build/build-android.sh    # or ffmpeg-build/local-ios.sh on a Mac
export MEDIA_FORGE_FFMPEG=1                            # before Gradle or pod install
cd example && npm run android
```

Unset `MEDIA_FORGE_FFMPEG` to return to core only, and run `pod install`
again on iOS. Core-only mode tests H.264/AAC passthrough and JPEG frames on
a synthetic two-second clip. Combined mode adds a WAV to FLAC conversion.

### Device and clean-app checks

| Script | Checks |
| --- | --- |
| `scripts/ci/start-android-emulator.sh [system image]` | Boots a headless emulator with 16 KB pages for the checks below |
| `scripts/ci/android-smoke-test.sh <apk>` | Installs the example and checks the build info it reports |
| `scripts/ci/android-reliability-test.sh <apk>` | Concurrent sessions, cancellation, expected failures and background exports |
| `scripts/ci/consumer-app.sh android` | Creates a clean React Native app and builds it core only, with the plugin and after removing it. `MEDIA_FORGE=dist` uses your local tarballs. |

Each script explains its options at the top.

### Contributing

Record user-facing changes and tested environments in
[CHANGELOG.md](CHANGELOG.md). Edit the documentation in [docs](docs/README.md)
and run `npm run docs` before you push. Please
[open an issue](https://github.com/divyansh0908/react-native-ffmpeg-classic/issues)
with a minimal example when something fails.

## License

The React Native packages use the MIT license. The optional plugin builds
FFmpeg under the LGPL 2.1 or later. Read
[Licenses and limitations](https://divyansh0908.github.io/react-native-ffmpeg-classic/licensing.html)
before you ship an app that includes it.
