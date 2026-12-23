# React Native Media Forge

Native media operations for React Native 0.87+ with the New Architecture.
The core uses AndroidX Media3 Transformer, MediaExtractor, MediaMuxer and MediaMetadataRetriever
and Apple AVFoundation. It works without the FFmpeg package or a source build
of FFmpeg. This preview is unpublished.

Install the local core tarball from your app and rebuild the native app.

```sh
npm install ./react-native-media-forge-0.2.0-alpha.1.tgz
# On iOS with a Bundler project
(cd ios && bundle exec pod install)
```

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
source can grow. HEVC conversion is outside this preview.

## Optional processing

Install the matching react-native-media-forge-ffmpeg tarball, follow its local
build instructions and rebuild the app. Media.isFFmpegAvailable() checks native
registration. The profiles wav-pcm16, flac, png, bmp and avi-ffv1 route to that
engine. Use Media.probe(path, 'ffmpeg') for its metadata reader. Each session
uses a single engine. Raw FFmpeg commands are outside the public API.

## Workspace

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

Turborepo runs the workspace tasks. The pack task writes two source-only
tarballs to dist. No publication is performed. The example defaults to core only.
For combined testing, compile the desired target with
`bash packages/ffmpeg/ffmpeg-build/build-android.sh` or
`bash packages/ffmpeg/ffmpeg-build/local-ios.sh` from the repository root.
Export MEDIA_FORGE_FFMPEG=1 before Gradle or pod install, then rebuild.
Unset it to return to core only and rerun pod install on iOS.

The example tests H.264/AAC passthrough and JPEG generation using a synthetic
two-second fixture. Combined mode adds a WAV to FLAC conversion.
See [optional engine](packages/ffmpeg/README.md) for build and license details.
The historical 0.1.0 alphas of react-native-ffmpeg-classic depend on retired
download URLs and cannot complete a clean native build.
