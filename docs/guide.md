# index | Getting started | Introduction
React Native Media Forge lets you trim, compress and combine local media files on iOS and Android. Start with the native engine. Add FFmpeg when you need lossless video, image filters or audio conversion.

!art

## Choose an engine
The output profile determines which engine runs a job. You can use the same `Media` import for both.

| Task | Package | Output | License |
| Edit a phone recording | [Native core](installation.html) | H.264 MP4 | MIT |
| Save a soundtrack or cover frame | [Native core](audio.html) | M4A, JPEG | MIT |
| Convert audio or edit images | [FFmpeg plugin](plugin.html) | WAV, FLAC, PNG, BMP | MIT, with LGPL FFmpeg |
| Edit lossless video | [FFmpeg plugin](plugin.html) | FFV1 in AVI | MIT, with LGPL FFmpeg |

> Shipping an app with the FFmpeg plugin comes with a few license duties. Read [Licenses and limitations](licensing.html) before you release.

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
This guide covers `0.2.0-alpha.2`. To reproduce it exactly, replace `@alpha` with `@0.2.0-alpha.2`.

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

## Tested setups
| Setup | Tested |
| Android emulators | Android 15 and 17 with 16 KB memory pages, core only and with the plugin |
| Reliability on Android 15 | Four jobs at once, repeated cancellation, expected failures and an export that continues in the background |
| A new React Native 0.87.0 app | Core only, with the plugin for all four Android ABIs, and core only again after removing it. With 0.2.0-alpha.1 the plugin step needs the [workaround](troubleshooting.html#app-crashes-after-adding-the-plugin); 0.2.0-alpha.2 fixes it. |
| iOS simulator | Core only and with the plugin, Xcode 26 on macOS 26 |

Physical phones and the plugin's iOS build command on your own Mac have not been tested yet. The [changelog](https://github.com/divyansh0908/react-native-ffmpeg-classic/blob/codex/media-forge-native-alpha/CHANGELOG.md) lists every test with its result.

# first | Getting started | Your first export
Turn a phone recording into a short, muted MP4. Use a local H.264 file at least five seconds long, with optional AAC audio.

## Prepare the files
Your app supplies the paths. Copy a picker result into app storage if it gives you a content or photo-library URI. Pass an absolute path or a local `file:///` or `file://localhost/` URI. Create the destination directory first and choose a filename that does not exist.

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

# licensing | Getting started | Licenses and limitations
What you can and can't do with Media Forge, and what you have to do when you ship an app with it, explained without legal jargon.

> This page explains the licenses in plain language. It is not legal advice. For a commercial app, or if anything here is unclear for your situation, ask a lawyer.

## The short version
| What you install | Can you use it in a paid, closed-source app? | What you have to do |
| --- | --- | --- |
| Native core only | Yes | List Media Forge and, on Android, AndroidX Media3 on your app's open-source licenses screen. |
| Core and FFmpeg plugin | Yes, if you follow the FFmpeg rules below | Everything above, plus credit FFmpeg, let people download the exact FFmpeg source you shipped, and don't block them from replacing FFmpeg. |

If you only need H.264 video, AAC audio and JPEG frames, the native core is enough, and its terms are the simplest.

## The native core
`react-native-media-forge` uses the MIT license. You can use it in any app, free or paid, open or closed source, and change it as you like. The only condition is that you keep its copyright and license notice, which most apps do on an open-source licenses screen.

On Android, the core uses AndroidX Media3 1.6.1, which is under the Apache License 2.0. Its terms are similar: include its license notice. On iOS, the core uses only Apple's own frameworks, which come with iOS. The core contains no FFmpeg code.

## The FFmpeg plugin
The plugin's own code also uses the MIT license. The FFmpeg libraries it builds are different. They use the GNU Lesser General Public License (LGPL), version 2.1 or later.

The LGPL lets you put FFmpeg in a paid, closed-source app. In return, everyone who gets your app must be able to see FFmpeg's source code, change it and use their changed version instead of yours. Your own app code stays under your terms. The LGPL covers FFmpeg and any changes to FFmpeg, not the code that calls it.

The npm package contains FFmpeg build scripts, not FFmpeg itself. You build the FFmpeg libraries on your own machine, so the copy inside your app is one you made and distribute. That's why the steps below are yours to follow.

## What the plugin handles for you
The build is set up to follow the parts of FFmpeg's own [license compliance checklist](https://ffmpeg.org/legal.html) that a build can control.

| Built into the plugin | Why it matters |
| --- | --- |
| LGPL parts of FFmpeg only | The build checks the configuration and the finished libraries, and stops if a GPL, non-free or version 3 option is switched on. GPL parts would require you to publish your whole app's source code under the GPL. |
| No extra libraries | The build stops if FFmpeg links any outside library except parts of the operating system: zlib, and the Java bridge on Android. Each outside library would bring its own license. |
| Separate, replaceable libraries | FFmpeg ships as its own files: shared `.so` libraries on Android and dynamic frameworks on iOS. That keeps it possible to swap in another build of FFmpeg. |
| Recognizable library names | Android library names only gain a `_rnff` suffix, which FFmpeg's checklist allows. |
| A notices file | `notices.sh` writes the FFmpeg version, the exact source commit, what the plugin changes, the build flags, the license text and a suggested credit line. |

## What you have to do when you ship
These steps apply when you ship an app that includes the plugin. They don't apply to an app with the native core only.

### Credit FFmpeg in your app
Add this sentence to your app's About or Licenses screen: "This software uses libraries from the FFmpeg project under the LGPLv2.1". Include the notices file in your app too. Generate it from your app directory with the same plugin version you built.
```sh
bash node_modules/react-native-media-forge-ffmpeg/ffmpeg-build/notices.sh > THIRD_PARTY_NOTICES.txt
```

### Share the exact source
Let anyone who has your app download the FFmpeg source that matches the libraries you shipped, free of charge. That source has two parts: FFmpeg at the tag and commit named in the notices file, and the plugin's `ffmpeg-build` folder from the same plugin version. The folder holds the plugin's changes to FFmpeg, in `patches/fftools/prepare.py`, and the build flags.

A link to the FFmpeg website alone isn't enough, because it doesn't include the plugin's changes. FFmpeg's checklist suggests putting both parts in one zip or tarball, hosting it next to your app's download, and linking to it from your download pages and your app's licenses screen.

### Keep FFmpeg replaceable
The LGPL wants people to be able to use their own build of FFmpeg with your app. The plugin's separate library files make that possible, so keep them separate. Don't merge FFmpeg into your app's own binary, and don't rename its libraries beyond adding a prefix or suffix.

### Check your terms of use
If your app has an end-user license agreement (EULA), say that the app uses FFmpeg under the LGPLv2.1. If the EULA claims ownership of the app's code, say that you don't own FFmpeg. Remove any ban on reverse engineering. The LGPL requires that people may reverse engineer the app to debug their own changes to FFmpeg. Make the same changes in every translation of the EULA.

### If you change FFmpeg yourself
Changing the plugin's build scripts, patches or flags changes the FFmpeg you ship. Your changes then become part of the source you have to share, and they stay under the LGPL.

## Apple's App Store
The App Store applies Apple's own terms to every app it distributes. The LGPL says you can't add restrictions to the rights it grants. Some lawyers think the two clash. Others disagree, and many App Store apps use LGPL FFmpeg. There's no clear answer. If iOS distribution of the plugin matters to your business, get legal advice.

## Patents are a separate question
A software license is about copyright in the code. Some media formats are also covered by patents, and a software license can't settle those.

The native core doesn't include its own H.264 or AAC encoder. It uses the encoders built into iOS and Android. The plugin leaves out H.264, HEVC and AAC entirely. Its build includes only uncompressed PCM audio in WAV, FLAC, PNG, BMP, uncompressed video and FFV1, and it stops if any other format is enabled.

FFmpeg's own FAQ points out that nobody can promise a format is free of patents. Media Forge doesn't promise that either. If patents matter for your product, for example because you sell or broadcast video, ask a lawyer.

## Limits that come from these choices
Some missing features are deliberate. They keep the licensing simple and predictable.

| You can't | Because | Instead |
| --- | --- | --- |
| Read or write H.264, HEVC or AAC with the plugin | The plugin leaves out codecs known for patent licensing. | Use the native core for phone recordings. |
| Add x264, FDK AAC or other GPL or non-free FFmpeg add-ons | GPL parts would put your whole app under the GPL, and non-free parts can't be redistributed. | Use the native core's H.264 and AAC support. |
| Link extra libraries into the plugin's FFmpeg | Each library brings its own license and duties. | Ask for a format through a [GitHub issue](https://github.com/divyansh0908/react-native-ffmpeg-classic/issues). |
| Install FFmpeg without building it | The npm package ships FFmpeg build scripts, not FFmpeg itself. | Run the [plugin build](plugin.html) on your machine. |

## Release checklist
Before you release an app that includes the plugin, check each item.

| Item | Done when |
| --- | --- |
| Licenses screen | It lists Media Forge (MIT), AndroidX Media3 (Apache 2.0) on Android and FFmpeg (LGPLv2.1) with the notices file. |
| FFmpeg credit | Your About or Licenses screen says "This software uses libraries from the FFmpeg project under the LGPLv2.1". |
| Source download | The FFmpeg source at the pinned commit and the plugin's `ffmpeg-build` folder are available for download from a place you control. |
| Download pages | Every page with a download link to your app says it uses FFmpeg under the LGPLv2.1 and links to the source. |
| EULA | It says the app uses FFmpeg under the LGPLv2.1, doesn't claim ownership of FFmpeg and doesn't forbid reverse engineering. |

For an app with the native core only, the licenses screen item is the only one that applies, without FFmpeg.

## Read the originals
[FFmpeg license and legal considerations](https://ffmpeg.org/legal.html), including the compliance checklist and the patent FAQ. The [GNU LGPL version 2.1](https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html) license text. The [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) for AndroidX Media3.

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

> FFmpeg uses the LGPL license, which asks you to credit FFmpeg and share its source when you ship your app. [Licenses and limitations](licensing.html) explains what to do, in plain language.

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
Use Linux or macOS. Set `ANDROID_HOME` to your SDK directory and install NDK `28.2.13676358`. The plugin builds FFmpeg with this NDK. Your app keeps the NDK its React Native version asks for, such as `27.1.12297006` for React Native 0.87, so you may need both. Gradle usually installs the app's NDK by itself.
```sh
npx media-forge-ffmpeg doctor android
npx media-forge-ffmpeg build android
npx react-native run-android
```
The default covers arm64-v8a, armeabi-v7a, x86_64 and x86. To build only selected ABIs, append their names after android and configure Gradle for the same ABIs.

> With 0.2.0-alpha.1, if you built the app before adding the plugin, run `rm -rf android/app/.cxx` before `run-android`. Otherwise the APK can ship without the FFmpeg libraries and crash at startup. 0.2.0-alpha.2 fixes this. See [App crashes after adding the plugin](troubleshooting.html#app-crashes-after-adding-the-plugin).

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
Keep the sources, patches, configuration and notices for your build. Before you distribute your app, follow [Licenses and limitations](licensing.html#what-you-have-to-do-when-you-ship).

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
The core increments an in-memory ID for each new session. IDs are local to the loaded module and can reset after a reload. Direct plugin imports use negative IDs to avoid collisions. Each session captures the supplied callbacks and registers requested listeners before starting work, then forwards only events with that ID. Options must use documented keys and any supplied callbacks must be functions. Use the same core import throughout an app that uses both engines.

Subscriptions are removed when the promise resolves or rejects, and if starting the job throws; updating an options object later does not replace callbacks on an active session. You do not need to unsubscribe manually. Avoid assuming a fixed event frequency.

## Read the result
| Signal | How to respond |
| returnCode 0 | Open the new output file. |
| returnCode 255 | Treat as cancelled. The cancelled flag is true. |
| Other return code | Report a failed export. |
| Throw or rejected promise | Handle validation, storage or native errors in a try/catch. |

The two engines report errors differently. The native core rejects the promise when an input is missing, unreadable or unsupported, or when the destination already exists. The FFmpeg plugin resolves with a negative FFmpeg error code when FFmpeg itself fails, such as `-1094995529` for corrupt input. Check `returnCode` and catch errors for every job.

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

## App crashes after adding the plugin
On Android with 0.2.0-alpha.1, adding the plugin to an app you have already built can produce an APK without the FFmpeg libraries. The app closes as soon as it starts, and logcat shows `couldn't find DSO to load: libswresample_rnff.so` or another `_rnff` library. Delete the app's native build cache and rebuild.
```sh
rm -rf android/app/.cxx
npx react-native run-android
```
To check an APK, run `unzip -l app-release.apk | grep _rnff` and expect seven libraries for each ABI you build. 0.2.0-alpha.2 fixes this, so the extra step is only needed with 0.2.0-alpha.1.

## Unsupported recording
Inspect the file with [`Media.probe`](api.html#media-probe). A .mp4 extension alone does not guarantee H.264. For HEVC, record or export an H.264 copy before processing. For audio edits in the plugin, supply PCM WAV or FLAC.

## Invalid path or destination
Use a full local path or a `file:///` or `file://localhost/` URI with no query or fragment. Percent-encode literal ? or # characters in file URIs. Copy content URIs and remote files into your app’s storage first. Ensure the output directory exists, is writable and has enough free space. Use a fresh filename.

## Unexpected output
For keyframe-aligned cuts, passthrough trim can differ from the exact requested time. Try `Media.video.trim` to re-encode. If resizing fails, try a smaller even frame size. For unexpected file sizes, compare the requested bitrate with the source bitrate.

## Report a problem
[Open a GitHub issue](https://github.com/divyansh0908/react-native-ffmpeg-classic/issues) with a minimal example. Remove private file paths and personal media from logs before sharing.
