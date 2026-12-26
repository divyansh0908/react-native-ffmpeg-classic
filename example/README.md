# Media Forge example

This React Native app exercises the native core and optional FFmpeg plugin
from the local checkout. It is both a sample integration and the smoke-test
harness used in CI.

## Run the native core

From the repository root:

```sh
cd example
npm ci
unset MEDIA_FORGE_FFMPEG
npm run android
```

On macOS with Xcode, install the project's CocoaPods dependencies before
running iOS:

```sh
bundle install
(cd ios && bundle exec pod install)
npm run ios
```

Start Metro with `npm start` in a separate terminal if it is not already
running.

## Run with the optional plugin

First build FFmpeg from the repository root for your target platform:

```sh
bash packages/ffmpeg/ffmpeg-build/build-android.sh
# On macOS for iOS instead:
# bash packages/ffmpeg/ffmpeg-build/local-ios.sh
```

Then enable the plugin before React Native autolinking, Gradle or CocoaPods:

```sh
cd example
export MEDIA_FORGE_FFMPEG=1
npm run android
```

For iOS, repeat `(cd ios && bundle exec pod install)` with the flag set before
running `npm run ios`. Unset the flag and rebuild (reinstall pods on iOS) to
return to core-only mode. See the [repository README](../README.md) for
toolchain prerequisites and the [plugin guide](../docs/guide.md) for details.

## Read the example

Start with `App.tsx`. The screen is deliberately just a header, status
message and a generated JPEG preview. It receives the synthetic WAV and MP4
paths from the native app and does not implement media operations itself.

| Path | What to read here |
| --- | --- |
| `src/components/` | Presentation-only header, status and thumbnail components. |
| `src/smoke/useSmokeTest.ts` | Starts the scenario runner when the screen mounts, owns UI state and cancels the active smoke session on cleanup. |
| `src/smoke/runSmokeTest.ts` | The ordered startup flow: inspect, trim/mute, extract audio, thumbnail, encode, merge and optionally convert to FLAC. |
| `src/smoke/passthrough.ts` | Small examples of typed transform requests and their output checks. |
| `src/smoke/videoExport.ts` | Fluent video pipeline and merge examples with output checks. |
| `src/smoke/sessionRunner.ts` | Starts one session at a time and checks its return code; owns cancellation during startup. |
| `src/smoke/report.ts` | CI log markers and the iOS nonce-tagged report. |
| `src/reliability/` | Separate concurrency, cancellation, failure and background scenarios; only run when launched with the reliability flag. |
| `fixtures/` | Synthetic input recording and its provenance. |
| `__tests__/` | Mocked native session tests and startup success/failure tests. |

If you are integrating the library into your own app, read the transform and
video export scenarios first. The assertions and CI logging are specific to
this repository; you do not need them in a consumer app.

The smoke test intentionally runs automatically on launch because the native
CI scripts expect that behavior. The reliability runner starts after the
smoke test and owns its own concurrent sessions. Native autolinking and local
source resolution are configured by `react-native.config.js`,
`metro.config.js`, `jest.config.js` and `tsconfig.json`.

Run the JavaScript tests and type checker:

```sh
npm test -- --runInBand
npx tsc --noEmit
```

Jest mocks the native boundary. For a real native smoke test, build the
release example and run the relevant scripts under
[`scripts/ci/`](../scripts/ci/). The native tests are separate from the Jest
suite.

For maintainers, see [Media Forge internals](../docs/CONTRIBUTING.md).
