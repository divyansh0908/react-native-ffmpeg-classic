# index | Getting started | Introduction
React Native Media Forge lets you trim, compress and combine local media files on iOS and Android. Start with the native engine. Add FFmpeg when you need lossless video, image filters or audio conversion.

!art

## Choose an engine
The output profile determines which engine runs a job. You can use the same `Media` import for both.

| Task | Package | Output |
| Edit a phone recording | [Native core](installation.html) | H.264 MP4 |
| Save a soundtrack or cover frame | [Native core](audio.html) | M4A, JPEG |
| Convert audio or edit images | [FFmpeg plugin](plugin.html) | WAV, FLAC, PNG, BMP |
| Edit lossless video | [FFmpeg plugin](plugin.html) | FFV1 in AVI |

## Try a trim
This example keeps seconds 1 through 6 of an H.264 recording. Drag the handles to change the time range and copy the updated TypeScript into your app.

!trim

## Where to start
[Install the core](installation.html) and [export your first clip](first.html). For several edits in one export, follow the [video pipeline guide](video.html). If you already know the task, jump to the [API reference](api.html).

# installation | Getting started | Installation
Install the native core in an existing React Native app. It uses AVFoundation on iOS and Android platform APIs plus AndroidX Media3 on Android.

## Requirements
| Requirement | Minimum for this alpha |
| React Native | 0.87 with the New Architecture |
| iOS | 15.1 with Xcode and CocoaPods |
| Android | API 24 with the React Native Android toolchain |

Use a native build or Expo development build. Expo Go cannot load this module. Run the following commands in your app directory.

## Install from npm
```install
react-native-media-forge@alpha
```
This guide covers `0.2.0-alpha.1`. To reproduce it exactly, replace `@alpha` with `@0.2.0-alpha.1`.

## iOS
```sh
(cd ios && bundle exec pod install)
npx react-native run-ios
```
If your app does not use Bundler, run `pod install` inside the ios directory instead.

## Android
```sh
npx react-native run-android
```
Rebuild the native app after installing or removing packages. Reloading JavaScript alone leaves the old native modules in place.

## Check the installation
```ts
import Media from 'react-native-media-forge';

console.log(Media.capabilities());
console.log(Media.isFFmpegAvailable());
```
Expect `mp4`, `m4a` and `jpeg` in the native list. An empty FFmpeg list and `false` are normal for a core-only install.

# first | Getting started | Your first export
Turn a phone recording into a short, muted MP4. Use a local H.264 file at least five seconds long, with optional AAC audio.

## Prepare the files
Your app supplies the paths. Copy a picker result into app storage if it gives you a content or photo-library URI. Pass an absolute path or a `file://` URI. Create the destination directory first and choose a filename that does not exist.

## Export and verify
```ts
import Media from 'react-native-media-forge';

export async function makePreview(input: string, output: string) {
  const info = await Media.probe(input);
  if (info.durationUs != null && info.durationUs < 5_000_000) {
    throw new Error('Choose a video at least five seconds long');
  }

  const job = Media.pipeline(input)
    .trim(0, 5000)
    .compress({ preset: 'small' })
    .export(output, { mute: true });

  const result = await job.result;
  if (result.cancelled) return null;
  if (result.returnCode !== 0) {
    throw new Error('Export failed with code ' + result.returnCode);
  }
  return Media.probe(output);
}
```

## Call it from your app
Pass paths from your picker and file-storage code. Use a fresh output path for every run.
```ts
async function onPress(source: string, cacheDir: string) {
  try {
    const path = cacheDir + '/preview-' + Date.now() + '.mp4';
    const info = await makePreview(source, path);
    if (info) console.log(path, info.durationUs, info.streams);
  } catch (error) {
    console.warn('Could not export preview', error);
  }
}
```
Check for one video stream, no audio and a duration close to 5,000,000 microseconds. Read the output only after the job succeeds.

> Edit times are milliseconds. Probe durations and progress timestamps are microseconds. Divide microseconds by 1,000 to compare them with edit times.

# video | Guides | Edit and compress video
Combine multiple native edits into one H.264 MP4 export. Use the pipeline to avoid encoding an intermediate file after each step.

## Compose edits
For a landscape clip at least 1280 × 720 and six seconds long, this crops a centered square from a 1280 × 720 frame, rotates it clockwise and scales it down.
```ts
import Media from 'react-native-media-forge';

function squareClip(input: string, output: string) {
  return Media.pipeline(input)
    .trim(1000, 6000)
    .crop({ x: 280, y: 0, width: 720, height: 720 })
    .rotate(90)
    .resize(480, 480)
    .compress({ preset: 'balanced' })
    .export(output);
}
```
Call `await squareClip(input, output).result` inside an async function. The pipeline applies trim, crop, rotation and resize in that order regardless of call order. Each stage returns a new pipeline. Use each edit at most once.

## Choose a bitrate
| Preset | Target video bitrate | Approximate video size per minute |
| small | 1 Mbps | 7.5 MB |
| balanced (default) | 3 Mbps | 22.5 MB |
| high | 6 Mbps | 45 MB |


These estimates exclude audio and container overhead. Actual sizes depend on the encoder. A low-bitrate input can grow.

```ts
const task = Media.video.compress(input, output, {
  bitrate: 2_000_000,
  mute: true,
});
const result = await task.result;
```
Choose either a preset or a bitrate. Compression alone keeps the frame dimensions. Resize separately to reduce resolution.

## Join clips
```ts
const task = Media.video.merge([intro, main, outro], output, {
  mute: true,
});
const result = await task.result;
```
Supply clips in playback order. Match display dimensions and audio presence. Use mute to combine silent clips with clips that include audio. Export trimmed inputs separately before merging them.

## Avoid stretching
Crop coordinates refer to the displayed image before your edits. Resize stretches to the exact target. Match the aspect ratio after rotation or crop first. Use even dimensions supported by the device encoder.

# audio | Guides | Audio and thumbnails
Use the native core to save a soundtrack or a still frame from a phone video. Use the optional plugin to process PCM audio or apply image filters.

## Extract AAC
```ts
import Media from 'react-native-media-forge';

const audio = Media.extractAudio(inputMp4, outputM4a);
const result = await audio.result;
```
The core copies an existing AAC track into M4A. For a partial track, use `Media.transform` with profile `m4a` and a trim edit.

## Save a JPEG
```ts
const still = Media.thumbnail(inputMp4, outputJpeg, 1500);
const result = await still.result;
```
The timestamp is 1.5 seconds into the video. The default is the start of the clip. Use a new .jpg file.

## Convert WAV to FLAC
Install the [optional plugin](plugin.html) first. Start with a PCM WAV recording at least nine seconds long.
```ts
const task = Media.transform({
  input: inputWav,
  output: outputFlac,
  profile: 'flac',
  edits: [
    { type: 'trim', startMs: 1000, endMs: 9000 },
    { type: 'volume', gainDb: -3 },
    { type: 'resample', sampleRateHz: 48000 },
    { type: 'fadeOut', durationMs: 500 },
  ],
});
const result = await task.result;
```
Fade-out buffers audio in memory. Start with short clips. The plugin cannot read the AAC file from the first example.

## Process a still image
```ts
const task = Media.transform({
  input: inputPng,
  output: outputPng,
  profile: 'png',
  edits: [
    { type: 'resize', width: 640, height: 360 },
    { type: 'grayscale' },
  ],
});
const result = await task.result;
```
The output profile chooses the encoder. Changing a filename extension alone does not convert the file.

# plugin | Guides | Optional FFmpeg plugin
Add FFmpeg for WAV, FLAC, PNG, BMP or lossless AVI. The plugin ships source and build scripts. Its explicit build step fetches pinned FFmpeg n9.1 source and compiles it locally.

## Install the plugin
Start with the [native core](installation.html). Use a project path without spaces and writable node_modules. Install Git, Python 3, make, a C compiler, pkg-config and NASM.
```install
react-native-media-forge-ffmpeg@alpha
```

## Build on macOS for iOS
Run from the app directory. Install missing tools with Homebrew if needed.
```sh
brew install nasm pkgconf
npx media-forge-ffmpeg doctor ios
npx media-forge-ffmpeg build ios
(cd ios && bundle exec pod install)
npx react-native run-ios
```
Build the frameworks before installing pods. The doctor command checks local tools without fetching FFmpeg.

## Build for Android
Use Linux or macOS. Set `ANDROID_HOME` to your SDK directory and install NDK `28.2.13676358`.
```sh
npx media-forge-ffmpeg doctor android
npx media-forge-ffmpeg build android
npx react-native run-android
```
The default covers arm64-v8a, armeabi-v7a, x86_64 and x86. To build only selected ABIs, append their names after android and configure Gradle for the same ABIs.

## Confirm registration
```ts
import Media from 'react-native-media-forge';

if (Media.isFFmpegAvailable()) {
  console.log(Media.getBuildInfo().ffmpegVersion);
  console.log(Media.capabilities().ffmpeg);
}
```
Expect five profiles. Try the [WAV to FLAC example](audio.html#convert-wav-to-flac). Repeat the build after a clean dependency install. The generated libraries live under the plugin’s prebuilt directory.

## Build boundaries
The plugin has no command-line media execution API and accepts no raw FFmpeg filters. Each job uses one engine. The plugin excludes H.264, HEVC and AAC. Use the core for H.264/AAC recordings. For the build notices, run the following command from the app directory.
```sh
bash node_modules/react-native-media-forge-ffmpeg/ffmpeg-build/notices.sh > THIRD_PARTY_NOTICES.txt
```
Keep the sources, patches, configuration and notices for your build. See the [FFmpeg licensing overview](https://ffmpeg.org/legal.html) before distributing your app.

# sessions | Guides | Progress and cancellation
Each export returns a session immediately. Keep the session to cancel it, and await its result before reading the file.

## Track a job
```ts
import Media from 'react-native-media-forge';

function begin(input: string, output: string) {
  const job = Media.video.compress(input, output, {
    onProgress: event => {
      console.log(event.sessionId, event.outTimeUs / 1_000_000);
    },
  });

  return {
    stop: () => job.cancel(),
    finished: job.result.then(({ cancelled, returnCode }) => {
      if (cancelled) return null;
      if (returnCode !== 0) throw Error('Export failed');
      return output;
    }),
  };
}
```
Call `begin` inside a try block. Bind the returned `stop` function to a cancel button and await `finished` inside the same try block. Cancel on unmount if the job should end with the screen.

## How callbacks work
The core increments an in-memory ID for each new session. IDs are local to the loaded module and can reset after a reload. It registers requested listeners before starting work, then forwards only events with that ID. Use the same core import throughout an app that uses both engines.

Subscriptions are removed when the promise resolves or rejects, and if starting the job throws. You do not need to unsubscribe manually. Avoid assuming a fixed event frequency.

## Read the result
| Signal | How to respond |
| returnCode 0 | Open the new output file. |
| returnCode 255 | Treat as cancelled. The cancelled flag is true. |
| Other return code | Report a failed export. |
| Throw or rejected promise | Handle validation, storage or native errors in a try/catch. |

`cancel()` requests cancellation by session ID. Wait for the result to determine how the job finished. A job can complete before the request takes effect.

## Progress fields
Every event includes `sessionId`, `outTimeUs`, `frame`, `fps`, `totalSizeBytes`, `bitrateKbps` and `speed`. Some fields stay at zero depending on the backend. See [`ProgressEvent`](api.html#progressevent) for which engine fills each field. For a percentage, divide output time by the expected edited duration in microseconds, when known.

# troubleshooting | Guides | Troubleshooting
Start with the smallest failing operation. Record the platform, package versions, input codec, selected profile and returned error.

## Native module missing
Check that React Native 0.87+ uses the New Architecture. Reinstall pods for iOS and rebuild your app. Check the linked packages from your app directory.
```sh
npm ls react-native-media-forge react-native-media-forge-ffmpeg
npx react-native config
```

## FFmpeg is unavailable
A false result from `Media.isFFmpegAvailable()` is expected without the plugin. If installed, check the [plugin build](plugin.html) for the target platform. Run it again after npm ci. Match Android ABIs with Gradle, or run pod install after generating iOS frameworks.

## Unsupported recording
Inspect the file with [`Media.probe`](api.html#media-probe). A .mp4 extension alone does not guarantee H.264. For HEVC, record or export an H.264 copy before processing. For audio edits in the plugin, supply PCM WAV or FLAC.

## Invalid path or destination
Use a full local path or file URI. Copy content URIs and remote files into your app’s storage first. Ensure the output directory exists, is writable and has enough free space. Use a fresh filename.

## Unexpected output
For keyframe-aligned cuts, passthrough trim can differ from the exact requested time. Try `Media.video.trim` to re-encode. If resizing fails, try a smaller even frame size. For unexpected file sizes, compare the requested bitrate with the source bitrate.

## Report a problem
[Open a GitHub issue](https://github.com/divyansh0908/react-native-ffmpeg-classic/issues) with a minimal example. Remove private file paths and personal media from logs before sharing.
