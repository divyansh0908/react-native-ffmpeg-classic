# React Native Media Forge

Native media operations for React Native 0.87+ with the New Architecture.
The core uses AndroidX Media3 Transformer, MediaExtractor, MediaMuxer and MediaMetadataRetriever
and Apple AVFoundation. It works without the FFmpeg plugin or a source build
of FFmpeg. Both packages are alpha releases for testing.

- [Documentation](https://divyansh0908.github.io/react-native-ffmpeg-classic/)
- [react-native-media-forge](https://www.npmjs.com/package/react-native-media-forge) on npm, the native core
- [react-native-media-forge-ffmpeg](https://www.npmjs.com/package/react-native-media-forge-ffmpeg) on npm, the optional FFmpeg plugin

## Install

Install the core from npm in your app directory and rebuild the native app.

```sh
npm install --save-exact react-native-media-forge@alpha
# On iOS with a Bundler project
(cd ios && bundle exec pod install)
```

Without Bundler, run `pod install` inside the ios directory. The
[installation guide](https://divyansh0908.github.io/react-native-ffmpeg-classic/installation.html)
lists the minimum platform versions. Expo Go cannot load this module. Use a
native build or an Expo development build.

## Example

```ts
import Media from 'react-native-media-forge';

async function cut(input: string, output: string) {
  const session = Media.transform({
    input, output, profile: 'mp4',
    edits: [{type: 'trim', startMs: 0, endMs: 5000}, {type: 'mute'}],
  }, {onProgress: e => console.log(e.outTimeUs)});
  // Connect session.cancel() to a cancel button.
  const result = await session.result;
  if (result.cancelled) return;
  if (result.returnCode !== 0) throw Error('Export failed');
  return Media.probe(output);
}
```

Supply absolute local paths or file:// URIs in app-owned storage. Choose a new
output path and wait for the result before opening it. Invalid options can
throw immediately. File errors may reject the promise. Code 255 means cancelled.

| Profile | Input and behaviour |
| --- | --- |
| mp4 | Copy H.264 video with optional AAC audio. Supports trim and mute. |
| m4a | Copy AAC audio with optional trim. Also available via Media.extractAudio(input, output). |
| jpeg | Decode a video frame via Media.thumbnail(input, output, timeMs). |

The MP4 and M4A profiles in `transform` use passthrough. Cuts may fall on
keyframes. Use the video API below to encode edited frames.

## Video editing

For a local H.264 MP4 recording with optional AAC audio, combine edits in a
single export. The destination must be new. Times are milliseconds.

```ts
import Media from 'react-native-media-forge';

async function edit(input: string, output: string) {
  const session = Media.pipeline(input)
    .trim(0, 5000)
    .crop({ x: 0, y: 0, width: 640, height: 480 })
    .rotate(90)
    .resize(360, 480)
    .compress({ preset: 'small' })
    .export(output, { onProgress: e => console.log(e.outTimeUs) });
  const result = await session.result;
  if (result.cancelled) return;
  if (result.returnCode) throw Error('Export failed');
  return Media.probe(output);
}
```

Edits always run in trim, crop, clockwise rotation, resize order. Crop uses
display pixels and must fit within the source. Resize stretches the frame to
the requested size. Use dimensions supported by the device encoder.

| Single operation | Example |
| --- | --- |
| Compression | `Media.video.compress(input, output, { bitrate: 2000000 })` |
| Trim | `Media.video.trim(input, output, 1000, 4000)` |
| Crop | `Media.video.crop(input, output, { x: 0, y: 0, width: 320, height: 240 })` |
| Rotate | `Media.video.rotate(input, output, 90)` |
| Resize | `Media.video.resize(input, output, 640, 360)` |
| Merge | `Media.video.merge([first, second], output, { mute: true })` |

Each helper returns a session. Pass `mute` or `onProgress` in the final options
object. Merge accepts up to 16 clips. Use clips with matching dimensions and
audio presence, or mute to join clips with and without sound. Video presets
target 1 Mbps (small), 3 Mbps (balanced, default) or 6 Mbps (high). Explicit
bitrate is in bits per second, from 100000 to 100000000. Choose a bitrate or
a preset. Output size depends on source, device and encoder. A low-bitrate
source can grow. HEVC conversion is outside this alpha.

## Optional FFmpeg plugin

The plugin adds the wav-pcm16, flac, png, bmp and avi-ffv1 profiles. It ships
source and build scripts but no native binaries. Its build command fetches
the pinned FFmpeg source and compiles it on your machine. Install Git,
Python 3, make, a C compiler, pkg-config and NASM first.

```sh
npm install --save-exact react-native-media-forge-ffmpeg@alpha
npx media-forge-ffmpeg doctor ios
npx media-forge-ffmpeg build ios
(cd ios && bundle exec pod install)
```

For Android, set ANDROID_HOME, install the NDK named in the
[plugin guide](https://divyansh0908.github.io/react-native-ffmpeg-classic/plugin.html)
and run `npx media-forge-ffmpeg build android` before rebuilding. Repeat the
build after a clean dependency install. Media.isFFmpegAvailable() checks native
registration. Use Media.probe(path, 'ffmpeg') for its metadata reader. Each
session uses a single engine. Raw FFmpeg commands are outside the public API.
See the [plugin README](packages/ffmpeg/README.md) for build and license details.

## Migrating from react-native-ffmpeg-classic

The 0.1.0 alphas of react-native-ffmpeg-classic depend on retired download
URLs and cannot complete a clean native build. See
[SOURCE_ONLY_MIGRATION.md](SOURCE_ONLY_MIGRATION.md) to move to Media Forge.

## Contributing

Use Node 24 and npm 11. The example has its own React Native dependency tree.

```sh
npm ci
npm test
npm run pack:npm
cd example
npm ci
npm test -- --runInBand
npm run android
```

Turborepo runs the workspace tasks. The pack task writes both source-only
packages to dist and checks that they install in a clean consumer. It does
not publish anything. The example defaults to core only.
For combined testing, compile the desired target with
`bash packages/ffmpeg/ffmpeg-build/build-android.sh` or
`bash packages/ffmpeg/ffmpeg-build/local-ios.sh` from the repository root.
Export MEDIA_FORGE_FFMPEG=1 before Gradle or pod install, then rebuild.
Unset it to return to core only and rerun pod install on iOS.

The example tests H.264/AAC passthrough and JPEG generation using a synthetic
two-second fixture. Combined mode adds a WAV to FLAC conversion.
Record changes and tested environments in [CHANGELOG.md](CHANGELOG.md).
Edit the documentation in [docs](docs/README.md) and build it with
`npm run docs`, which also checks its links.

## License

The React Native packages use the MIT license. The optional plugin builds
FFmpeg under LGPL 2.1 or later. Review the plugin's notices before you
distribute an app that includes it.
