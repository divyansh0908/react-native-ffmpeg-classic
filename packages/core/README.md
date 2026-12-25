# react-native-media-forge

Trim, crop, rotate, resize, compress and merge video, extract audio and save
thumbnails in React Native. Media Forge uses the platform's own media APIs:
AndroidX Media3 on Android and AVFoundation on iOS. There is no FFmpeg and
no native library to build yourself.

**[Documentation](https://divyansh0908.github.io/react-native-ffmpeg-classic/)** ·
[Installation](https://divyansh0908.github.io/react-native-ffmpeg-classic/installation.html) ·
[Your first export](https://divyansh0908.github.io/react-native-ffmpeg-classic/first.html) ·
[API reference](https://divyansh0908.github.io/react-native-ffmpeg-classic/api.html) ·
[Troubleshooting](https://divyansh0908.github.io/react-native-ffmpeg-classic/troubleshooting.html)

> **Alpha.** This release is for testing, and the API can change before 1.0.
> [Report problems on GitHub](https://github.com/divyansh0908/react-native-ffmpeg-classic/issues).

## Requirements

| | Minimum |
| --- | --- |
| React Native | 0.87, New Architecture |
| iOS | 15.1 |
| Android | API 24 (Android 7.0) |

Expo Go can't load native modules. Use a native build or an Expo development
build.

## Install

```sh
npm install --save-exact react-native-media-forge@alpha
(cd ios && bundle exec pod install)   # or plain pod install without Bundler
```

Then rebuild the native app with `npx react-native run-ios` or
`npx react-native run-android`. Reloading JavaScript isn't enough after
adding a native package.

Check that the module is linked:

```ts
import Media from 'react-native-media-forge';

console.log(Media.capabilities()); // { native: ['mp4', 'm4a', 'jpeg'], ffmpeg: [] }
```

## Quick start

Trim a recording to its first five seconds and compress it:

```ts
import Media from 'react-native-media-forge';

export async function shrinkClip(input: string, output: string) {
  const session = Media.pipeline(input)
    .trim(0, 5000)
    .compress({ preset: 'small' })
    .export(output, {
      onProgress: ({ outTimeUs }) => console.log(`${outTimeUs / 1e6} s written`),
    });

  // Call session.cancel() from a Cancel button to stop the export.
  const { returnCode, cancelled } = await session.result;
  if (cancelled) return null;
  if (returnCode !== 0) throw new Error(`Export failed with code ${returnCode}`);
  return Media.probe(output); // format, duration and streams
}
```

`input` and `output` are absolute paths or `file://` URIs in your app's
storage. Use `file:///` or `file://localhost/` URIs without query strings or
fragments; percent-encode special path characters. `output` must not exist
yet. Media Forge never overwrites a file. Invalid requests or callback
options throw synchronously; check the session result for native failures.

## What you can do

| Task | API | Guide |
| --- | --- | --- |
| Several edits in one export | `Media.pipeline(input).trim().crop().rotate().resize().compress().export(output)` | [Edit and compress video](https://divyansh0908.github.io/react-native-ffmpeg-classic/video.html#compose-edits) |
| One edit | `Media.video.trim`, `crop`, `rotate`, `resize`, `compress` | [API reference](https://divyansh0908.github.io/react-native-ffmpeg-classic/api.html#media-video-trim) |
| Join clips | `Media.video.merge([first, second], output)` | [Join clips](https://divyansh0908.github.io/react-native-ffmpeg-classic/video.html#join-clips) |
| Cut fast without re-encoding | `Media.transform({ input, output, profile: 'mp4', edits })` | [Media.transform](https://divyansh0908.github.io/react-native-ffmpeg-classic/api.html#media-transform) |
| Save the soundtrack as M4A | `Media.extractAudio(input, output)` | [Extract AAC](https://divyansh0908.github.io/react-native-ffmpeg-classic/audio.html#extract-aac) |
| Save a frame as JPEG | `Media.thumbnail(input, output, timeMs)` | [Save a JPEG](https://divyansh0908.github.io/react-native-ffmpeg-classic/audio.html#save-a-jpeg) |
| Read duration, streams and codecs | `Media.probe(path)` | [Media.probe](https://divyansh0908.github.io/react-native-ffmpeg-classic/api.html#media-probe) |
| Show progress and cancel | `onProgress`, `session.cancel()` | [Progress and cancellation](https://divyansh0908.github.io/react-native-ffmpeg-classic/sessions.html) |

Every export call returns a session right away: `{ id, cancel(), result }`.
`result` resolves to `{ returnCode, cancelled }`, where `0` means success
and `255` means cancelled.

## Good to know

- **Input:** H.264 video with optional AAC audio, the format most phones
  record. HEVC isn't supported in this alpha; see
  [Unsupported recording](https://divyansh0908.github.io/react-native-ffmpeg-classic/troubleshooting.html#unsupported-recording).
- **Fast or exact cuts:** `Media.transform` with `mp4` or `m4a` copies the
  streams, so it is fast but cuts land on keyframes. `Media.pipeline` and
  `Media.video.*` re-encode and cut where you ask.
- **Edit order:** a pipeline always runs trim, crop, rotate and resize in
  that order, whatever order you call them in. Crop uses display pixels.
  Resize stretches to the size you give.
- **Bitrate:** presets are `small` (1 Mbps), `balanced` (3 Mbps, the
  default) and `high` (6 Mbps). Or pass `{ bitrate }` in bits per second,
  from 100000 to 100000000.
- **Merge:** up to 16 clips with the same dimensions and either all with
  audio or all without. Pass `{ mute: true }` to join a mix.
- **Errors:** invalid options throw synchronously. File problems, such as a
  missing input or an existing output, reject `session.result`.

## More formats with the FFmpeg plugin

For WAV, FLAC, PNG, BMP and lossless AVI, add the optional
[react-native-media-forge-ffmpeg](https://www.npmjs.com/package/react-native-media-forge-ffmpeg)
plugin. It builds FFmpeg from source on your machine. Once it is installed,
the same `Media` API sends those profiles to it. See the
[plugin guide](https://divyansh0908.github.io/react-native-ffmpeg-classic/plugin.html).

## License

MIT. On Android the core uses AndroidX Media3, under the Apache License 2.0.
[Licenses and limitations](https://divyansh0908.github.io/react-native-ffmpeg-classic/licensing.html)
says what to include when you ship.
