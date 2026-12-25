# react-native-media-forge-ffmpeg

Optional FFmpeg plugin for
[react-native-media-forge](https://www.npmjs.com/package/react-native-media-forge).
It adds WAV, FLAC, PNG, BMP and lossless AVI (FFV1) edits through the same
typed `Media` API, with no raw FFmpeg commands. The package ships source
only: one command fetches FFmpeg n9.1 and builds it on your machine, under
the LGPL 2.1 or later.

**[Plugin guide](https://divyansh0908.github.io/react-native-ffmpeg-classic/plugin.html)** ·
[API reference](https://divyansh0908.github.io/react-native-ffmpeg-classic/ffmpeg.html) ·
[Licenses and limitations](https://divyansh0908.github.io/react-native-ffmpeg-classic/licensing.html) ·
[Troubleshooting](https://divyansh0908.github.io/react-native-ffmpeg-classic/troubleshooting.html#ffmpeg-is-unavailable) ·
[Full documentation](https://divyansh0908.github.io/react-native-ffmpeg-classic/)

> **Alpha.** This release is for testing, and the API can change before 1.0.
> [Report problems on GitHub](https://github.com/divyansh0908/react-native-ffmpeg-classic/issues).

## Do you need it?

| You want to | Install |
| --- | --- |
| Edit, compress or merge H.264/AAC phone recordings, save JPEG frames | The core only |
| Edit or convert WAV and FLAC audio | The core and this plugin |
| Resize, crop, rotate or filter PNG and BMP images | The core and this plugin |
| Write lossless FFV1 video in AVI | The core and this plugin |

The plugin can't read H.264, HEVC or AAC. Use the core for phone recordings.

## Requirements

- `react-native-media-forge` at the same version, and React Native 0.87 or
  later with the New Architecture.
- Build tools: Git, Python 3, make, a C compiler, pkg-config and NASM.
- An app path without spaces, and a writable `node_modules`.
- **iOS:** macOS with Xcode and CocoaPods, and an iOS 15.1 or later target.
- **Android:** Linux or macOS, `ANDROID_HOME` pointing at your SDK, and NDK
  28.2.13676358 for the FFmpeg build. Your app keeps the NDK its React
  Native version asks for. API 24 is the minimum.

## Install and build

```sh
npm install --save-exact react-native-media-forge@alpha react-native-media-forge-ffmpeg@alpha
```

Installing runs no scripts. Build FFmpeg for each platform you ship, then
rebuild the app.

**Android**

```sh
npx media-forge-ffmpeg doctor android   # checks your tools, offline
npx media-forge-ffmpeg build android    # all four ABIs
npx react-native run-android
```

To build fewer ABIs, list them and enable the same ones in Gradle, for
example `npx media-forge-ffmpeg build android arm64-v8a x86_64`.

**iOS**

```sh
brew install nasm pkgconf               # if they are missing
npx media-forge-ffmpeg doctor ios
npx media-forge-ffmpeg build ios        # before pod install
(cd ios && bundle exec pod install)
npx react-native run-ios
```

The libraries are written to the package's `prebuilt` directory, so run the
build again after every clean install, such as `npm ci`.

## Check that it's linked

```ts
import Media from 'react-native-media-forge';

Media.isFFmpegAvailable();          // true
Media.capabilities().ffmpeg;        // ['flac', 'wav-pcm16', 'png', 'bmp', 'avi-ffv1']
Media.getBuildInfo().ffmpegVersion; // 'n9.1'
```

## Example: WAV to FLAC

Import from the core. It sends the plugin's profiles to FFmpeg.

```ts
import Media from 'react-native-media-forge';

export async function toFlac(input: string, output: string) {
  const task = Media.transform({
    input,             // a PCM WAV file
    output,            // a new .flac path
    profile: 'flac',
    edits: [
      { type: 'trim', startMs: 1000, endMs: 9000 },
      { type: 'volume', gainDb: -3 },
      { type: 'resample', sampleRateHz: 48000 },
      { type: 'fadeOut', durationMs: 500 },
    ],
  }, { onProgress: ({ outTimeUs }) => console.log(outTimeUs) });

  const { returnCode, cancelled } = await task.result;
  if (cancelled) return null;
  if (returnCode !== 0) throw new Error(`FFmpeg failed with code ${returnCode}`);
  return Media.probe(output, 'ffmpeg');
}
```

More examples are in
[Audio and thumbnails](https://divyansh0908.github.io/react-native-ffmpeg-classic/audio.html#convert-wav-to-flac).

## Profiles and edits

| Output profile | Edits |
| --- | --- |
| `wav-pcm16`, `flac` | trim, volume, resample, channels, fadeIn, fadeOut, speed |
| `png`, `bmp` | frameAt, resize, crop, rotate, flipHorizontal, flipVertical, grayscale |
| `avi-ffv1` | trim, speed, fps, mute, the audio edits, and the image edits except frameAt |

- One input and up to 32 edits per request. Image profiles accept at most
  one `frameAt` edit. The profile picks the encoder, not the file extension.
- Use absolute paths or `file:///` and `file://localhost/` URIs without query
  strings or fragments. Percent-encode special path characters.
- Supply only documented options and function-valued callbacks; a session
  captures the callbacks before native dispatch.
- Inputs must be PCM WAV, FLAC, PNG, BMP or AVI with compatible codecs.
  There is no network input, mixing or concatenation.
- `fadeOut` buffers the audio in memory, so keep clips short on small
  devices. FFV1 is lossless, and its files are large.
- The output must be a new path. A temporary file is written beside it and
  renamed when the job finishes.
- Invalid requests throw synchronously, and some file errors reject
  `result`. Errors inside FFmpeg resolve with a negative code instead, such
  as `-1094995529` for invalid data, so always check `returnCode`. `255`
  means cancelled.

## Build settings

| Variable | Effect |
| --- | --- |
| `RNFF_WORK_DIR` | Where the FFmpeg source and build files go. The default is inside the package. Set a path outside `node_modules` to reuse them after a reinstall. |
| `RNFF_PREBUILT_DIR` | Use your own matching build: a directory with `android/` or `ios/` made by these scripts. |
| `RNFF_FFMPEG_SOURCE` | Absolute path to your own compatible FFmpeg source tree. It skips the pin check. The component checks still run. |
| `JOBS` | Parallel compile jobs. The default is the number of CPU cores. |

## Shipping an app with the plugin

FFmpeg's LGPL license asks three things of you. The
[release checklist](https://divyansh0908.github.io/react-native-ffmpeg-classic/licensing.html#release-checklist)
walks through them in plain language.

1. **Credit FFmpeg** on your About or Licenses screen, and include the
   notices file. Generate it with the plugin version you built:
   `bash node_modules/react-native-media-forge-ffmpeg/ffmpeg-build/notices.sh > THIRD_PARTY_NOTICES.txt`
2. **Share the exact source** free of charge: FFmpeg at the tag and commit
   named in the notices file, plus this package's `ffmpeg-build` folder,
   which holds the changes and build flags. A link to the FFmpeg website
   alone isn't enough.
3. **Keep FFmpeg replaceable.** The build makes separate library files.
   Don't merge them into your app's binary or rename them.

This is not legal advice, and the component list does not settle patent
questions.

## License

The plugin's own code is MIT. The FFmpeg libraries it builds are under the
LGPL 2.1 or later.
