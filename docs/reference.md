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
Every event includes `sessionId`, `outTimeUs`, `frame`, `fps`, `totalSizeBytes`, `bitrateKbps` and `speed`. Some fields may stay at zero depending on the backend. For a percentage, divide output time by the expected edited duration in microseconds, when known.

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
Inspect the file with [probe](probe.html). A .mp4 extension alone does not guarantee H.264. For HEVC, record or export an H.264 copy before processing. For audio edits in the plugin, supply PCM WAV or FLAC.

## Invalid path or destination
Use a full local path or file URI. Copy content URIs and remote files into your app’s storage first. Ensure the output directory exists, is writable and has enough free space. Use a fresh filename.

## Unexpected output
For keyframe-aligned cuts, passthrough trim can differ from the exact requested time. Try `Media.video.trim` to re-encode. If resizing fails, try a smaller even frame size. For unexpected file sizes, compare the requested bitrate with the source bitrate.

## Report a problem
[Open a GitHub issue](https://github.com/divyansh0908/react-native-ffmpeg-classic/issues) with a minimal example. Remove private file paths and personal media from logs before sharing.

# api | API overview | Media
Import the default Media object from the native core. It routes supported plugin profiles automatically when the optional module is linked.

```ts
import Media from 'react-native-media-forge';
```
Examples assume absolute local paths, distinct destinations and an async function around each await.

## Methods
| Entry point | Use |
| [Media.video](helpers.html) | Encode, trim, crop, rotate, resize or merge H.264 MP4. |
| [Media.pipeline](pipeline.html) | Compose a single-input video export. |
| [Media.transform](transform.html) | Copy streams or apply typed edits by profile. |
| [Media.extractAudio](transform.html#shortcuts) | Save the AAC track as M4A. |
| [Media.thumbnail](transform.html#shortcuts) | Save one video frame as JPEG. |
| [Media.probe](probe.html) | Read format, duration and stream metadata. |
| [Media.capabilities](probe.html#capabilities) | List registered output profiles. |
| [Media.isFFmpegAvailable](probe.html#capabilities) | Check plugin registration. |
| [Media.getBuildInfo](probe.html#diagnostics) | Read the optional FFmpeg build details. |
| [Media.setLogLevel](probe.html#diagnostics) | Set the plugin log level. |

## Session
```ts
type Session = {
  id: number;
  cancel: () => void;
  result: Promise<{ returnCode: number; cancelled: boolean }>;
};
```
All export methods return this shape. The pipeline starts work only on export. See [progress and cancellation](sessions.html) for error handling and cleanup.

# helpers | Native video | Media.video
Each method returns a session. Input and output are path strings. The destination is an MP4 file. These operations use native encoding.

## compress
```ts
Media.video.compress(input, output, { preset: 'small' })
```
Pass `small`, `balanced` or `high` as preset. Alternatively pass an integer `bitrate` from 100,000 to 100,000,000 bits per second. `Media.video.presets` maps preset names to bitrates.

## trim
```ts
Media.video.trim(input, output, 1000, 4000)
```
Start and end are integer milliseconds. Start must be nonnegative and earlier than the end. End must be at most 86,400,000.

## crop
```ts
Media.video.crop(input, output, {
  x: 0, y: 0, width: 320, height: 240,
})
```
Position relative to the top-left corner of the displayed frame. Keep the entire rectangle inside the source.

## rotate
```ts
Media.video.rotate(input, output, 90)
```
Use 90, 180 or 270 degrees clockwise.

## resize
```ts
Media.video.resize(input, output, 640, 360)
```
Width and height are integer pixels from 1 to 8192. Device encoders impose additional limits. Match the source aspect ratio to avoid distortion.

## merge
```ts
Media.video.merge([first, second], output, { mute: true })
```
Pass one to sixteen compatible clips with matching display dimensions. Keep audio presence consistent or mute all inputs.

## Shared options
Every helper accepts a final options object with optional `mute` and `onProgress`. Only compress accepts preset or bitrate. Use [pipeline](pipeline.html) to set compression while applying other single-clip edits.

# pipeline | Native video | Media.pipeline
`Media.pipeline(input)` creates an immutable video edit plan. Store the returned value from each method or chain calls directly.

## Branch a pipeline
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
The original base remains reusable. Use unique destinations for every export.

## Methods
| Method | Parameters |
| trim(startMs, endMs) | Start and end in milliseconds. |
| crop(rect) | Object with x, y, width and height. |
| rotate(degrees) | 90, 180 or 270 clockwise. |
| resize(width, height) | Output dimensions in pixels. |
| compress(options) | A preset or target bitrate. Defaults to balanced. |
| export(output, options) | Optional mute and onProgress. Returns a session. |

## Execution order
Trim → crop → rotate → resize → encode. Supplying the same operation twice throws. The builder works on a single input. See [merge](helpers.html#merge) for joining files.

# transform | Transforms | Media.transform
`Media.transform(request, options?)` starts a session. The output profile chooses the backend, independently of the filename.

## Request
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
The request accepts only `input`, `output`, `profile` and an optional list of up to 32 edits. The optional second argument accepts onProgress and plugin-only onLog. Native profiles reject duplicate edit types.

## Profiles
| Profile | Supported edits |
| mp4 | H.264 passthrough with trim and mute. |
| m4a | AAC passthrough with trim. |
| jpeg | frameAt for a video frame. |
| wav-pcm16, flac | Plugin audio edits. |
| png, bmp | Plugin image edits and frameAt. |
| avi-ffv1 | Plugin audio and image edits except frameAt, plus fps and mute. |

## Shortcuts
```ts
Media.extractAudio(input, audioPath)
Media.thumbnail(input, jpegPath, 1500)
```
Both accept an optional final options object. Thumbnail defaults to zero milliseconds. With the core import these produce M4A and JPEG. The standalone plugin import has different defaults for these shortcuts, WAV and PNG.

## Edit parameters
All edits have a type. Parameter values are integers except speed. See the [audio and image recipes](audio.html).
| Type | Additional fields |
| trim | startMs ≥ 0, endMs greater than start and ≤ 86,400,000 |
| volume | gainDb from −96 to 24 |
| resample | sampleRateHz from 8,000 to 192,000 |
| channels | count of 1 or 2 |
| fadeIn, fadeOut | durationMs from 1 to 86,400,000 |
| speed | factor from 0.5 to 2 |
| resize | width and height from 1 to 8192 |
| crop | Same dimensions, plus x and y from 0 to 65,535 |
| rotate | degrees of 90, 180 or 270 |
| frameAt | timeMs from 0 to 86,400,000 |
| fps | rate from 1 to 120 |
| flipHorizontal, flipVertical, grayscale, mute | No additional fields |

# probe | Transforms | Metadata and capabilities
Inspect local inputs before planning an export, then check the resulting file after the session succeeds.

## probe
```ts
const info = await Media.probe(input);
for (const stream of info.streams) {
  console.log(stream.type, stream.codec, stream.rotation);
}
```
The optional second argument is `'native'` by default. Pass `'ffmpeg'` for a plugin input. Probe resolves to a format string, nullable durationUs and a streams array.

| Stream fields | Meaning |
| index, type, codec | Stream identity and encoding |
| width, height, rotation | Frame dimensions and nullable orientation |
| sampleRate, channels | Audio sampling rate and channel count |

## capabilities
```ts
const { native, ffmpeg } = Media.capabilities();
console.log(native, ffmpeg, Media.isFFmpegAvailable());
```
Lists registered profiles. Check the actual input codec and device encoder separately.

## Diagnostics
```ts
if (Media.isFFmpegAvailable()) {
  const build = Media.getBuildInfo();
  console.log(build.ffmpegVersion, build.license, build.components);
  Media.setLogLevel(24);
}
```
Build info includes configuration, avutilVersion, libraries and components. The numeric log level applies to the plugin. Pass `onLog` to transform to receive a sessionId, numeric level and message.
