# react-native-media-forge-ffmpeg

Edit local audio, images and lossless video in React Native through a C++ TurboModule.
Build an ordered list of typed edits. The public API and TurboModule accept no FFmpeg
commands, filter expressions or arbitrary codec options.

**0.2.0-alpha.1 is an unpublished source-only preview.** The two 0.1.0 alphas
depend on retired native downloads and cannot complete a clean native build.
This preview compiles FFmpeg locally. It does not ship or fetch native binaries.

## Try the preview

Build a local npm tarball in this checkout with `node scripts/ci/pack-npm.mjs`.
Copy the resulting .tgz from dist to your app directory. Use React Native 0.87+
with the New Architecture and a writable node_modules directory. Install Git,
Python 3, make, a C compiler, pkg-config and NASM. The first build fetches the
pinned FFmpeg source from GitHub. Use a path without spaces for native builds.

From the app directory, install the tarball once and choose your target platform.

```sh
npm install ./react-native-media-forge-ffmpeg-0.2.0-alpha.1.tgz
```

### Android

Set ANDROID_HOME and install NDK 28.2.13676358. Android API 24 is the minimum.

```sh
bash node_modules/react-native-media-forge-ffmpeg/ffmpeg-build/build-android.sh
npx react-native run-android
```

### iOS

Use a Mac with Xcode, CocoaPods and an iOS 15.1+ target.
Run the native build before installing pods.

```sh
bash node_modules/react-native-media-forge-ffmpeg/ffmpeg-build/local-ios.sh
(cd ios && bundle exec pod install)
npx react-native run-ios
```

Repeat the native build after reinstalling the package. The generated libraries
stay in the package's local prebuilt directory. To reuse your own matching build,
set RNFF_PREBUILT_DIR to a directory containing android/ or ios/ and the build
markers from these scripts. Expo Go cannot load this native module.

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
