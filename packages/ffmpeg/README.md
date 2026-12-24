# react-native-media-forge-ffmpeg

Edit local audio, images and lossless video in React Native through a C++ TurboModule.
Build an ordered list of typed edits. The public API and TurboModule accept no FFmpeg
commands, filter expressions or arbitrary codec options.

This source-only plugin is optional. The native core handles H.264/AAC phone
recordings. Use the plugin for WAV, FLAC, PNG, BMP and FFV1 edits.
Installing it runs no build scripts. The explicit build command fetches the
pinned FFmpeg source from GitHub and compiles it on your machine.

## Try the preview

Use React Native 0.87+ with the New Architecture. Install the plugin
in your app directory. If you already installed the native alpha, keep it.

```sh
npm install --save-exact react-native-media-forge@0.2.0-alpha.1
npm install --save-exact react-native-media-forge-ffmpeg@alpha
```

Use a writable node_modules directory and a project path without spaces.
Install Git, Python 3, make, a C compiler, pkg-config and NASM.
The doctor command checks local prerequisites offline.

### iOS

Use a Mac with Xcode, CocoaPods and an iOS 15.1+ target.
If needed, install the extra build tools with `brew install nasm pkgconf`.
Build the plugin before installing pods.

```sh
npx media-forge-ffmpeg doctor ios
npx media-forge-ffmpeg build ios
(cd ios && bundle exec pod install)
npx react-native run-ios
```

### Android

Set ANDROID_HOME and install NDK 28.2.13676358. Android API 24 is the minimum.

```sh
npx media-forge-ffmpeg doctor android
npx media-forge-ffmpeg build android
npx react-native run-android
```

By default the Android build covers all four ABIs. For a targeted build,
pass the same ABIs you enable in Gradle, for example
`npx media-forge-ffmpeg build android arm64-v8a x86_64`.

Repeat the native build after reinstalling the package. The generated libraries
stay in the package's local prebuilt directory. To reuse your own matching build,
set RNFF_PREBUILT_DIR to a directory containing android/ or ios/ and the build
markers from these scripts. Expo Go cannot load this native module.

## Check the combined app

After rebuilding, check the native module from the core package.

```ts
import Media from 'react-native-media-forge';

console.log(Media.isFFmpegAvailable()); // true when linked
```

## Trim and convert audio

```ts
import Media from 'react-native-media-forge-ffmpeg';

async function edit(input: string, output: string) {
  const task = Media.transform({
    input, output, profile: 'flac',
    edits: [
      {type: 'trim', startMs: 1000, endMs: 9000},
      {type: 'volume', gainDb: -3},
      {type: 'resample', sampleRateHz: 48000},
      {type: 'fadeOut', durationMs: 500},
    ],
  }, {onProgress: event => console.log(event.outTimeUs)});
  // A cancel button can call task.cancel() while the job is running.
  const {returnCode, cancelled} = await task.result;
  if (cancelled) return;
  if (returnCode !== 0) throw Error('Audio conversion failed');
  return Media.probe(output);
}
```

Use absolute local paths or file:// URIs. Choose a new destination in an
app-owned directory that supports exclusive rename. The library writes a temporary
file beside the destination and refuses to overwrite an existing file.
Invalid requests may throw synchronously. File errors may reject the promise.
Session listeners are removed on completion. Cancellation returns code 255.

## Supported operations

| Output profile | Edits |
| --- | --- |
| wav-pcm16, flac | trim, volume, resample, channels, fadeIn, fadeOut, speed |
| png, bmp | frameAt, resize, crop, rotate, flipHorizontal, flipVertical, grayscale |
| avi-ffv1 | trim, speed, audio edits, image edits except frameAt, fps, mute |

Each request accepts one input and up to 32 edits. The profile selects the
output encoding regardless of the filename. Fade-out buffers audio in memory.
Use short clips on memory-constrained devices. FFV1 is lossless and can produce
large files. Inputs are limited to supported PCM WAV, FLAC, PNG, BMP and AVI
streams with compatible codecs. Typical H.264, HEVC and AAC phone recordings
are unsupported. There is no network input, multi-file mixing or concatenation.

- `Media.extractAudio(input, output)` starts a WAV export.
- `Media.thumbnail(input, output, timeMs)` starts a PNG export.
- `await Media.probe(input)` reads metadata and stream information.
- `Media.getBuildInfo()` and `Media.capabilities()` report the local build.

## Source and notices

The wrapper uses the MIT license. The build uses FFmpeg n9.1 with modified
fftools under LGPL 2.1 or later. See ffmpeg-build/versions.env for the source
pin and ffmpeg-build/patches/fftools for the embedding changes.
Set RNFF_FFMPEG_SOURCE to an absolute path to your compatible modified source
tree to rebuild without the default pin check. The component checks still run.

Generate the upstream notices with
`bash node_modules/react-native-media-forge-ffmpeg/ffmpeg-build/notices.sh > THIRD_PARTY_NOTICES.txt`.
Retain your exact sources, changes and build settings. Review the licensing and
patent implications of your app's distribution separately. The component list
does not establish patent clearance.
