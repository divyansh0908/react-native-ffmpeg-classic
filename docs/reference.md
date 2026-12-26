# api | Packages | react-native-media-forge
A library that trims, compresses, crops and merges local videos, and saves audio tracks and still frames, with each platform's native media APIs.
!package react-native-media-forge | Android, iOS | New Architecture

`react-native-media-forge` edits local media files with AVFoundation on iOS and with Android's platform media APIs and AndroidX Media3 on Android. It writes H.264 MP4 video, copies AAC audio into M4A and saves JPEG frames. Each export runs as a session that you can track and cancel.

For WAV, FLAC, PNG, BMP or lossless AVI output, add the optional [`react-native-media-forge-ffmpeg`](ffmpeg.html) plugin. Once the plugin is linked, the same `Media` import routes those profiles to it.

## Installation
```install
react-native-media-forge@alpha
```
If you are installing this in an [existing React Native app](installation.html), it needs React Native 0.87 or later with the New Architecture. Run `pod install` in the ios directory, then rebuild the app. Reloading JavaScript alone does not load a new native module.

> Expo Go cannot load this module. Use a native build or an Expo development build.

## Usage
This component exports the first five seconds of an H.264 recording with the `small` preset, shows progress and can cancel the export.
```tsx
import { useRef, useState } from 'react';
import { Button, Text, View } from 'react-native';
import Media from 'react-native-media-forge';

type TSession = ReturnType<typeof Media.transform>;
type TExportPreviewProps = { input: string; output: string };

/**
 * ExportPreview
 * -----------------------------------------------------------------------------
 * Shows progress, cancellation and the final result of a five-second preview.
 */
export default function ExportPreview({ input, output }: TExportPreviewProps) {
  const job = useRef<TSession | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [status, setStatus] = useState('Ready');

  async function handleExport() {
    if (job.current) return;
    setIsExporting(true);
    setStatus('Starting…');
    try {
      job.current = Media.pipeline(input)
        .trim(0, 5000)
        .compress({ preset: 'small' })
        .export(output, {
          onProgress: event => {
            const percent = Math.min(100, Math.round(event.outTimeUs / 50_000));
            setStatus(percent + '%');
          },
        });
      const { returnCode, cancelled } = await job.current.result;
      if (cancelled) setStatus('Cancelled');
      else if (returnCode === 0) setStatus('Saved');
      else setStatus('Failed');
    } catch {
      setStatus('Failed');
    } finally {
      job.current = null;
      setIsExporting(false);
    }
  }

  function handleCancel() {
    job.current?.cancel();
  }

  return (
    <View>
      <Text accessibilityLiveRegion="polite">{status}</Text>
      <Button disabled={isExporting} onPress={handleExport} title="Export preview" />
      <Button disabled={!isExporting} onPress={handleCancel} title="Cancel" />
    </View>
  );
}
```
Pass absolute local paths and a new output path for each export. If the input is shorter than five seconds, the percentage is only an estimate; use the settled result to determine success. See [progress and cancellation](sessions.html) for how sessions report results.

## API
```ts
import Media from 'react-native-media-forge';
```
Top-level methods are also named exports; video helper methods are accessed through the exported `video` object. For example, `import { probe, video } from 'react-native-media-forge'`. Paths are absolute local paths or local `file:///` and `file://localhost/` URIs. Percent escapes are decoded once; remote authorities, URI queries and fragments are rejected (encode literal ? and # in URIs). Methods that start an export return a [`Session`](#session) immediately and throw synchronously when the request is invalid.

## Constants
### `Media.video.presets`
Type: `Readonly<{ small: number, balanced: number, high: number }>`

Target video bitrates in bits per second for each [`VideoPreset`](#videopreset). Also exported as `videoPresets`.

| Preset | Bitrate | Approximate video size per minute |
| --- | --- | --- |
| `small` | `1_000_000` | 7.5 MB |
| `balanced` (default) | `3_000_000` | 22.5 MB |
| `high` | `6_000_000` | 45 MB |

Sizes exclude audio and container overhead and depend on the device encoder.

## Methods
### `Media.capabilities()`
Lists the output profiles that each engine can write in this build. The `ffmpeg` list is empty when the plugin isn't linked. It doesn't check an input's codec or the device encoder.

**Returns:** `{ native: string[], ffmpeg: string[] }`

### `Media.extractAudio(input, output, options)`
| Parameter | Type | Description |
| --- | --- | --- |
| `input` | `string` | Local path of a video with an AAC track. |
| `output` | `string` | Destination M4A path. |
| `options` (optional) | [`Options`](#options) | Progress callback. Default: `{}` |

Copies the AAC track into an M4A file without re-encoding it. Same as `Media.transform` with the `m4a` profile and no edits. For part of the track, call [`Media.transform`](#media-transform) with a `trim` edit.

**Returns:** [`Session`](#session)

### `Media.getBuildInfo()`
Requires the [FFmpeg plugin](ffmpeg.html). Reads the plugin's FFmpeg version, license, configuration and compiled components. Throws when the plugin isn't linked.

**Returns:** [`BuildInfo`](#buildinfo)

### `Media.isFFmpegAvailable()`
Checks whether the FFmpeg plugin is registered in this build. `false` is expected for a core-only install.

**Returns:** `boolean`

### `Media.pipeline(input)`
| Parameter | Type | Description |
| --- | --- | --- |
| `input` | `string` | Local path of an H.264 video. |

Creates an immutable plan for a single-input video export. Nothing runs until you call [`export`](#export). The plan applies trim, crop, rotate and resize in that order, whatever the call order. Each edit can appear once. To join files, use [`Media.video.merge`](#media-video-merge).

**Returns:** A pipeline. See [Pipeline methods](#pipeline-methods).

### `Media.probe(path, engine)`
| Parameter | Type | Description |
| --- | --- | --- |
| `path` | `string` | Local path or `file://` URI. |
| `engine` (optional) | `'native' \| 'ffmpeg'` | Engine that reads the file. Pass `'ffmpeg'` for a plugin input, which requires the plugin. Default: `'native'` |

Reads the container format, duration and streams of a local file. An unsupported engine value rejects rather than falling back. Probe inputs before you plan an export, and outputs after the session succeeds.

```ts
const info = await Media.probe(input);
for (const stream of info.streams) {
  console.log(stream.type, stream.codec, stream.rotation);
}
```
**Returns:** [`Promise<ProbeInfo>`](#probeinfo)

### `Media.setLogLevel(level)`
| Parameter | Type | Description |
| --- | --- | --- |
| `level` | `number` | Integer FFmpeg log level, such as `16` for errors, `24` for warnings or `32` for information. |

Requires the [FFmpeg plugin](ffmpeg.html). Sets the log level of plugin sessions. Pass `onLog` in the options of [`Media.transform`](#media-transform) to receive messages. Throws when the plugin isn't linked.

**Returns:** `void`

### `Media.thumbnail(input, output, timeMs, options)`
| Parameter | Type | Description |
| --- | --- | --- |
| `input` | `string` | Local path of a video. |
| `output` | `string` | Destination JPEG path. |
| `timeMs` (optional) | `number` | Frame time in milliseconds, from 0 to 86,400,000. Default: `0` |
| `options` (optional) | [`Options`](#options) | Progress callback. Default: `{}` |

Saves one video frame as a JPEG. Same as `Media.transform` with the `jpeg` profile and a `frameAt` edit.

**Returns:** [`Session`](#session)

### `Media.transform(request, options)`
| Parameter | Type | Description |
| --- | --- | --- |
| `request` | [`Request`](#request) | Input, output, profile and edits. |
| `options` (optional) | [`Options`](#options) | Progress and log callbacks. Only plugin profiles send logs. Default: `{}` |

Starts a typed export. The output [`Profile`](#profile) chooses the engine, whatever the filename: `mp4`, `m4a` and `jpeg` run natively, and the other profiles require the plugin. Throws when the request is invalid, or when it names a plugin profile and the plugin isn't linked.

The `mp4` and `m4a` profiles copy streams without re-encoding, so a trim can differ from the requested time because cuts align to keyframes. Use [`Media.video.trim`](#media-video-trim) to re-encode instead.

```ts
const task = Media.transform({
  input,
  output,
  profile: 'mp4',
  edits: [
    { type: 'trim', startMs: 500, endMs: 2500 },
    { type: 'mute' },
  ],
}, { onProgress: event => console.log(event.outTimeUs) });
const result = await task.result;
```
**Returns:** [`Session`](#session)

### `Media.video.compress(input, output, options)`
| Parameter | Type | Description |
| --- | --- | --- |
| `input` | `string` | Local path of an H.264 video. |
| `output` | `string` | Destination MP4 path. |
| `options` (optional) | [`CompressionOptions`](#compressionoptions) & [`VideoOptions`](#videooptions) | A preset or a bitrate, plus `mute` and `onProgress`. Default: `{}`, the `balanced` preset |

Re-encodes the video at the target bitrate and keeps the frame dimensions. Resize separately to reduce resolution. A low-bitrate input can grow. Passing both a preset and a bitrate throws.

**Returns:** [`Session`](#session)

### `Media.video.crop(input, output, rect, options)`
| Parameter | Type | Description |
| --- | --- | --- |
| `input` | `string` | Local path of an H.264 video. |
| `output` | `string` | Destination MP4 path. |
| `rect` | [`CropRect`](#croprect) | Area to keep, measured from the top-left corner of the displayed frame. |
| `options` (optional) | [`VideoOptions`](#videooptions) | `mute` and `onProgress`. |

Crops the frame and re-encodes with the `balanced` preset. Keep the whole rectangle inside the source frame.

**Returns:** [`Session`](#session)

### `Media.video.merge(inputs, output, options)`
| Parameter | Type | Description |
| --- | --- | --- |
| `inputs` | `readonly string[]` | One to sixteen local H.264 clips, in playback order. |
| `output` | `string` | Destination MP4 path. Must not be one of the inputs. |
| `options` (optional) | [`VideoOptions`](#videooptions) | `mute` and `onProgress`. |

Joins clips into one MP4 with the `balanced` preset. Clips need matching display dimensions. Keep audio presence consistent, or pass `mute: true` to combine silent clips with clips that have audio. Trim clips in separate exports before merging them.

**Returns:** [`Session`](#session)

### `Media.video.resize(input, output, width, height, options)`
| Parameter | Type | Description |
| --- | --- | --- |
| `input` | `string` | Local path of an H.264 video. |
| `output` | `string` | Destination MP4 path. |
| `width` | `number` | Output width in pixels, from 1 to 8192. |
| `height` | `number` | Output height in pixels, from 1 to 8192. |
| `options` (optional) | [`VideoOptions`](#videooptions) | `mute` and `onProgress`. |

Scales the frame to exactly `width` × `height` and re-encodes with the `balanced` preset. Match the source aspect ratio to avoid stretching. Device encoders add limits, so prefer even dimensions.

**Returns:** [`Session`](#session)

### `Media.video.rotate(input, output, degrees, options)`
| Parameter | Type | Description |
| --- | --- | --- |
| `input` | `string` | Local path of an H.264 video. |
| `output` | `string` | Destination MP4 path. |
| `degrees` | `90 \| 180 \| 270` | Clockwise rotation. |
| `options` (optional) | [`VideoOptions`](#videooptions) | `mute` and `onProgress`. |

Rotates the frame clockwise and re-encodes with the `balanced` preset.

**Returns:** [`Session`](#session)

### `Media.video.trim(input, output, startMs, endMs, options)`
| Parameter | Type | Description |
| --- | --- | --- |
| `input` | `string` | Local path of an H.264 video. |
| `output` | `string` | Destination MP4 path. |
| `startMs` | `number` | Start in milliseconds, 0 or more and earlier than `endMs`. |
| `endMs` | `number` | End in milliseconds, at most 86,400,000. |
| `options` (optional) | [`VideoOptions`](#videooptions) | `mute` and `onProgress`. |

Keeps the time range and re-encodes it with the `balanced` preset. For a faster cut without re-encoding, use [`Media.transform`](#media-transform) with the `mp4` profile.

**Returns:** [`Session`](#session)

## Pipeline methods
[`Media.pipeline`](#media-pipeline) returns a pipeline with these methods. Each method except `export` returns a new pipeline and leaves the original unchanged, so you can branch from a shared base.
```ts
const base = Media.pipeline(input).trim(0, 3000);
const preview = base.resize(640, 360).compress({ preset: 'small' });
const full = base.compress({ preset: 'high' });
const first = await preview.export(previewPath).result;
if (first.returnCode === 0) {
  const second = await full.export(fullPath).result;
  console.log(second);
}
```
Use a different destination for every export. Adding the same edit twice throws.

### `compress(options)`
| Parameter | Type | Description |
| --- | --- | --- |
| `options` (optional) | [`CompressionOptions`](#compressionoptions) | A preset or a bitrate. Default: `{}`, the `balanced` preset |

Sets the export bitrate. Without this call, the export uses the `balanced` preset.

**Returns:** A new pipeline.

### `crop(rect)`
| Parameter | Type | Description |
| --- | --- | --- |
| `rect` | [`CropRect`](#croprect) | Area to keep, in displayed pixels before rotation and resizing. |

**Returns:** A new pipeline.

### `export(output, options)`
| Parameter | Type | Description |
| --- | --- | --- |
| `output` | `string` | Destination MP4 path. Must differ from the input. |
| `options` (optional) | [`VideoOptions`](#videooptions) | `mute` and `onProgress`. |

Starts the export and validates the bitrate. You can export the same pipeline more than once to different destinations.

**Returns:** [`Session`](#session)

### `resize(width, height)`
| Parameter | Type | Description |
| --- | --- | --- |
| `width` | `number` | Output width in pixels, from 1 to 8192. |
| `height` | `number` | Output height in pixels, from 1 to 8192. |

**Returns:** A new pipeline.

### `rotate(degrees)`
| Parameter | Type | Description |
| --- | --- | --- |
| `degrees` | `90 \| 180 \| 270` | Clockwise rotation. |

**Returns:** A new pipeline.

### `trim(startMs, endMs)`
| Parameter | Type | Description |
| --- | --- | --- |
| `startMs` | `number` | Start in milliseconds, 0 or more and earlier than `endMs`. |
| `endMs` | `number` | End in milliseconds, at most 86,400,000. |

**Returns:** A new pipeline.

## Types
### `BuildInfo`
Requires the [FFmpeg plugin](ffmpeg.html).

| Property | Type | Description |
| --- | --- | --- |
| `avutilVersion` | `string` | Version of the linked libavutil. |
| `components` | `Record<string, boolean>` | Compiled components, keyed `<kind>:<name>`, where kind is `decoder`, `encoder`, `muxer`, `demuxer` or `filter`. |
| `configuration` | `string` | FFmpeg build configuration. |
| `ffmpegVersion` | `string` | FFmpeg version. |
| `libraries` | `Record<'avutil' \| 'swresample' \| 'swscale' \| 'avcodec' \| 'avformat' \| 'avfilter', LibraryInfo>` | Version and license of each FFmpeg library, as [`LibraryInfo`](#libraryinfo). |
| `license` | `string` | FFmpeg license. |

### `CompressionOptions`
Pass a preset or a bitrate, not both.

| Property | Type | Description |
| --- | --- | --- |
| `bitrate` (optional) | `number` | Target video bitrate in bits per second, an integer from 100,000 to 100,000,000. |
| `preset` (optional) | [`VideoPreset`](#videopreset) | Named target bitrate. Default: `'balanced'` |

### `CropRect`
Integer pixels in the displayed frame, before rotation and resizing.

| Property | Type | Description |
| --- | --- | --- |
| `height` | `number` | From 1 to 8192. |
| `width` | `number` | From 1 to 8192. |
| `x` | `number` | Left edge, from 0 to 65,535. |
| `y` | `number` | Top edge, from 0 to 65,535. |

### `Edit`
Literal type: union of objects with a `type` and the fields below. All values are integers except `factor`. A request can hold up to 32 edits, and the native profiles accept each edit type once. All image profiles accept at most one `frameAt` edit. See the [audio and image recipes](audio.html).

| Type | Fields | Profiles |
| --- | --- | --- |
| `trim` | `startMs`: 0 or more. `endMs`: later than `startMs`, at most 86,400,000. | `mp4`, `m4a`, `wav-pcm16`, `flac`, `avi-ffv1` |
| `volume` | `gainDb`: −96 to 24. | `wav-pcm16`, `flac`, `avi-ffv1` |
| `resample` | `sampleRateHz`: 8,000 to 192,000. | `wav-pcm16`, `flac`, `avi-ffv1` |
| `channels` | `count`: `1` or `2`. | `wav-pcm16`, `flac`, `avi-ffv1` |
| `fadeIn`, `fadeOut` | `durationMs`: 1 to 86,400,000. | `wav-pcm16`, `flac`, `avi-ffv1` |
| `speed` | `factor`: 0.5 to 2. | `wav-pcm16`, `flac`, `avi-ffv1` |
| `resize` | `width`, `height`: 1 to 8192. | `png`, `bmp`, `avi-ffv1` |
| `crop` | `width`, `height`: 1 to 8192. `x`, `y`: 0 to 65,535. | `png`, `bmp`, `avi-ffv1` |
| `rotate` | `degrees`: `90`, `180` or `270`. | `png`, `bmp`, `avi-ffv1` |
| `flipHorizontal`, `flipVertical`, `grayscale` | None | `png`, `bmp`, `avi-ffv1` |
| `frameAt` | `timeMs`: 0 to 86,400,000. | `jpeg`, `png`, `bmp` |
| `fps` | `rate`: 1 to 120. | `avi-ffv1` |
| `mute` | None | `mp4`, `avi-ffv1` |

### `LibraryInfo`
| Property | Type | Description |
| --- | --- | --- |
| `license` | `string` | License, for example `LGPL version 2.1 or later`. |
| `version` | `string` | `major.minor.micro`, for example `62.28.100`. |

### `LogEvent`
| Property | Type | Description |
| --- | --- | --- |
| `level` | `number` | FFmpeg log level of the message. |
| `message` | `string` | Log text. |
| `sessionId` | `number` | Session that logged the message. |

### `Options`
Provided callbacks must be functions; other keys are rejected. The callbacks are captured when a session starts.

| Property | Type | Description |
| --- | --- | --- |
| `onLog` (optional) | `(event: LogEvent) => void` | Receives this session's plugin log messages. Native profiles send none. |
| `onProgress` (optional) | `(event: ProgressEvent) => void` | Receives this session's progress events. |

### `ProbeInfo`
| Property | Type | Description |
| --- | --- | --- |
| `durationUs` | `number \| null` | Duration in microseconds, or `null` when unknown. |
| `format` | `string` | Container format. |
| `streams` | `Array<{ index: number, type: string, codec: string, width: number, height: number, sampleRate: number, channels: number, rotation: number \| null }>` | One entry per stream. `index`, `type` and `codec` identify the stream. `width`, `height` and the nullable `rotation` describe video frames. `sampleRate` and `channels` describe audio. |

### `Profile`
Literal type: union. Acceptable values are: `'mp4'` | `'m4a'` | `'jpeg'` | `'wav-pcm16'` | `'flac'` | `'png'` | `'bmp'` | `'avi-ffv1'`

| Profile | Engine | Output |
| --- | --- | --- |
| `mp4` | Native | H.264 MP4, streams copied |
| `m4a` | Native | AAC in M4A, stream copied |
| `jpeg` | Native | One video frame as JPEG |
| `wav-pcm16` | Plugin | 16-bit PCM WAV |
| `flac` | Plugin | FLAC |
| `png` | Plugin | PNG |
| `bmp` | Plugin | BMP |
| `avi-ffv1` | Plugin | Lossless FFV1 video in AVI |

### `ProgressEvent`
Events arrive at no fixed rate. Fields a backend doesn't measure stay at `0`.

| Property | Type | Description |
| --- | --- | --- |
| `bitrateKbps` | `number` | Output bitrate in kbit/s. Plugin sessions only. |
| `fps` | `number` | Processing rate in frames per second. Plugin sessions only. |
| `frame` | `number` | Frames written so far. Plugin and Android native sessions. |
| `outTimeUs` | `number` | Output time reached, in microseconds. |
| `sessionId` | `number` | Session that sent the event. |
| `speed` | `number` | Processing speed relative to real time. Plugin sessions only. |
| `totalSizeBytes` | `number` | Bytes written so far. |

### `Request`
| Property | Type | Description |
| --- | --- | --- |
| `edits` (optional) | [`Edit[]`](#edit) | Up to 32 edits. Default: `[]` |
| `input` | `string` | Absolute local path or `file://` URI. |
| `output` | `string` | Destination path. Must differ from `input`. |
| `profile` | [`Profile`](#profile) | Output format, which also selects the engine. |

### `Session`
What every export method returns. The package doesn't export a type with this name. Use `ReturnType<typeof Media.transform>` where you need one. See [progress and cancellation](sessions.html).

| Property | Type | Description |
| --- | --- | --- |
| `cancel` | `() => void` | Requests cancellation. A job can finish before the request takes effect. |
| `id` | `number` | Session ID, sent as `sessionId` in events. IDs are local to the loaded module and can reset after a reload. |
| `result` | `Promise<{ returnCode: number, cancelled: boolean }>` | Settles when the job ends. `returnCode` is `0` on success and `255` when cancelled, which also sets `cancelled`. Invalid JS requests throw before dispatch; storage or native errors may reject the promise. |

### `VideoOptions`
| Property | Type | Description |
| --- | --- | --- |
| `mute` (optional) | `boolean` | Removes audio from the output. Default: `false` |
| `onProgress` (optional) | `(event: ProgressEvent) => void` | Receives this session's progress events. |

### `VideoPreset`
Literal type: union. Acceptable values are: `'small'` | `'balanced'` | `'high'`

See [`Media.video.presets`](#media-video-presets) for the bitrate of each preset.

## License
`react-native-media-forge` uses the MIT license. On Android it also uses AndroidX Media3 under the Apache License 2.0. List both on your app's open-source licenses screen. See [Licenses and limitations](licensing.html) for what each package lets you do.

# ffmpeg | Packages | react-native-media-forge-ffmpeg
An optional plugin that adds FFmpeg audio, image and lossless video profiles to Media Forge, compiled locally from pinned source.
!package react-native-media-forge-ffmpeg | Android, iOS | New Architecture | Source only

`react-native-media-forge-ffmpeg` writes WAV, FLAC, PNG, BMP and FFV1 AVI files with FFmpeg n9.1. The package ships source and build scripts, not binaries. Its build command fetches the pinned FFmpeg source and compiles it on your machine.

The plugin accepts typed edits only. It has no command-line API and takes no raw FFmpeg filters or codec options. It excludes H.264, HEVC and AAC, so use the [native core](api.html) for phone recordings.

## Installation
Install the [native core](api.html#installation) first, then the plugin.
```install
react-native-media-forge-ffmpeg@alpha
```
Installing runs no build scripts. Build FFmpeg for each platform from your app directory before you rebuild the app. Use a project path without spaces and writable node_modules. Install Git, Python 3, make, a C compiler, pkg-config and NASM.

## Build FFmpeg
On macOS with Xcode, build the iOS frameworks before installing pods.
```sh
npx media-forge-ffmpeg doctor ios
npx media-forge-ffmpeg build ios
(cd ios && bundle exec pod install)
npx react-native run-ios
```
On Linux or macOS, set `ANDROID_HOME` to your SDK directory and install NDK `28.2.13676358`. The plugin builds FFmpeg with this NDK. Your app keeps the NDK its React Native version asks for, such as `27.1.12297006` for React Native 0.87, so you may need both. Gradle usually installs the app's NDK by itself.
```sh
npx media-forge-ffmpeg doctor android
npx media-forge-ffmpeg build android
npx react-native run-android
```
| Command | Description |
| --- | --- |
| `media-forge-ffmpeg doctor ios` | Checks Xcode, the iOS SDKs and build tools without downloading FFmpeg. |
| `media-forge-ffmpeg doctor android [abis]` | Checks build tools and the Android NDK without downloading FFmpeg. |
| `media-forge-ffmpeg build ios` | Builds FFmpeg frameworks for iOS devices and simulators. |
| `media-forge-ffmpeg build android [abis]` | Builds for the listed ABIs: `arm64-v8a`, `armeabi-v7a`, `x86_64` or `x86`. Default: all four |

Configure Gradle for the same ABIs you build. Repeat the build after a clean dependency install. See the [plugin guide](plugin.html) for the full walkthrough.

Set these environment variables before `build` to change where it works or what it uses.

| Variable | Description |
| --- | --- |
| `RNFF_WORK_DIR` | Directory for the FFmpeg source and build files. Default: inside the package. Set a path outside node_modules to reuse the download after a reinstall. |
| `RNFF_PREBUILT_DIR` | Directory with `android/` or `ios/` from an earlier build by these scripts. The app uses it instead of the package's own prebuilt directory. |
| `RNFF_FFMPEG_SOURCE` | Absolute path to your own compatible FFmpeg source tree. It skips the pin check. The component checks still run. |
| `JOBS` | Number of parallel compile jobs. Default: the number of CPU cores |

## Usage
Once the plugin is linked, the core import routes plugin profiles to it. This converts a PCM WAV recording to FLAC.
```ts
import Media from 'react-native-media-forge';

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
Check `Media.isFFmpegAvailable()` first. Fade-out buffers audio in memory, so start with short clips.

## API
```ts
import Media from 'react-native-media-forge-ffmpeg';
```
Most apps should import from [`react-native-media-forge`](api.html), which routes plugin profiles and adds `isFFmpegAvailable`. Use this standalone import to call the plugin directly. Its sessions use negative IDs so they cannot collide with core sessions.

## Methods
### `Media.capabilities()`
Lists the FFmpeg components compiled into this build. Same as `getBuildInfo().components`.

**Returns:** `Record<string, boolean>`

### `Media.extractAudio(input, output, options)`
| Parameter | Type | Description |
| --- | --- | --- |
| `input` | `string` | Local path of an input the plugin can decode. |
| `output` | `string` | Destination WAV path. |
| `options` (optional) | [`Options`](api.html#options) | Progress and log callbacks. Default: `{}` |

Writes the audio as 16-bit PCM WAV, using the `wav-pcm16` profile. The core import's `extractAudio` writes M4A instead.

**Returns:** [`Session`](api.html#session)

### `Media.getBuildInfo()`
Reads the FFmpeg version, license, configuration and compiled components.

**Returns:** [`BuildInfo`](api.html#buildinfo)

### `Media.probe(path)`
| Parameter | Type | Description |
| --- | --- | --- |
| `path` | `string` | Local path or `file://` URI. |

Reads the container format, duration and streams with FFmpeg. Same as `Media.probe(path, 'ffmpeg')` in the core.

**Returns:** [`Promise<ProbeInfo>`](api.html#probeinfo)

### `Media.setLogLevel(level)`
| Parameter | Type | Description |
| --- | --- | --- |
| `level` | `number` | Integer FFmpeg log level, such as `16` for errors, `24` for warnings or `32` for information. |

Sets the log level of plugin sessions. Pass `onLog` in the options of `Media.transform` to receive messages.

**Returns:** `void`

### `Media.thumbnail(input, output, timeMs, options)`
| Parameter | Type | Description |
| --- | --- | --- |
| `input` | `string` | Local path of a video the plugin can decode. |
| `output` | `string` | Destination PNG path. |
| `timeMs` (optional) | `number` | Frame time in milliseconds, from 0 to 86,400,000. Default: `0` |
| `options` (optional) | [`Options`](api.html#options) | Progress and log callbacks. Default: `{}` |

Saves one video frame as a PNG, using the `png` profile with a `frameAt` edit. The core import's `thumbnail` writes JPEG instead.

**Returns:** [`Session`](api.html#session)

### `Media.transform(request, options)`
| Parameter | Type | Description |
| --- | --- | --- |
| `request` | [`Request`](api.html#request) | Input, output, a plugin [`Profile`](#profile) and edits. |
| `options` (optional) | [`Options`](api.html#options) | Progress and log callbacks. Default: `{}` |

Starts a plugin export. Throws when the request is invalid.

**Returns:** [`Session`](api.html#session)

## Types
`BuildInfo`, `Edit`, `LibraryInfo`, `LogEvent`, `Options`, `ProbeInfo`, `ProgressEvent` and `Request` have the same shape as in the [core reference](api.html#types). Only `Profile` differs.

### `Profile`
Literal type: union. Acceptable values are: `'wav-pcm16'` | `'flac'` | `'png'` | `'bmp'` | `'avi-ffv1'`

## License
The plugin's own code uses the MIT license. The FFmpeg libraries it builds use the LGPL version 2.1 or later. When you ship an app with the plugin, credit FFmpeg, let people download the exact FFmpeg source you built and don't block them from replacing it. [Licenses and limitations](licensing.html) explains each step in plain language.

Generate the notices for your build from the app directory.
```sh
bash node_modules/react-native-media-forge-ffmpeg/ffmpeg-build/notices.sh > THIRD_PARTY_NOTICES.txt
```
Keep the sources, patches, configuration and notices for your build. See the [FFmpeg licensing overview](https://ffmpeg.org/legal.html) for FFmpeg's own checklist.

## Learn more
[Optional FFmpeg plugin guide](plugin.html): prerequisites, platform builds and how to confirm registration.
