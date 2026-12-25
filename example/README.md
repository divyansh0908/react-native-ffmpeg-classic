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

## What to look at

- `App.tsx` is the integration screen and startup smoke-test entry point.
- `reliability.ts` runs device reliability checks when the app receives the
  reliability launch flag.
- `fixtures/` contains the synthetic input recording and its provenance.
- `react-native.config.js` opts the checkout into native autolinking.
- `metro.config.js`, `jest.config.js` and `tsconfig.json` resolve local
  TypeScript API code rather than a published package.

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
