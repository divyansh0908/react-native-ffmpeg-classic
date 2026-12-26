# Media Forge internals

This document is for maintainers working on the source, not for application
developers. The [API reference](reference.md) describes the public contracts;
the [repository README](../README.md) lists setup and development commands.
Follow the [repository rules](../rules.md) and [agent instructions](../AGENTS.md)
when contributing.

## Architecture and ownership

| Area | Responsibility |
| --- | --- |
| `packages/{core,ffmpeg}/src/index.ts` | Public API façades: named exports and the default Media namespace only. |
| `packages/{core,ffmpeg}/src/transform.ts` | Typed transformations, audio extraction and thumbnail helpers. Core selects the backend here. |
| `packages/{core,ffmpeg}/src/session.ts` | Session IDs, native dispatch, event routing and subscription cleanup. |
| `packages/{core,ffmpeg}/src/metadata.ts` | Probe, build information, log levels and capability reports. |
| `packages/{core,ffmpeg}/src/edits.ts` | Request validation and profile-specific allowlists; core also orders the video edit plan. |
| `packages/{core,ffmpeg}/src/editProtocol.ts` | Named opcodes, parameter bounds and pure instruction serialization. |
| `packages/{core,ffmpeg}/src/validation.ts` | Local paths and common argument validation. |
| `packages/core/src/backend.ts` | Optional FFmpeg lookup without importing the enforcing plugin entry point. |
| `packages/core/src/video.ts` | Immutable fluent pipeline, compression presets and native re-encoding helpers. |
| `packages/core/src/NativeMediaForge.ts` | React Native Codegen contract for the native backend. |
| `packages/core/android/src/main/java/com/mediaforge/` | Android TurboModule, MediaExtractor/MediaMuxer passthrough, JPEG thumbnails and Media3 Transformer exports. |
| `packages/core/ios/` | iOS TurboModule, AVFoundation passthrough and thumbnails, reader/writer exports, portable MP4 and edit parsers. |
| `packages/ffmpeg/src/` | Standalone typed FFmpeg API and Codegen contract. No dependency on the core at runtime. |
| `packages/ffmpeg/cpp/MediaPlan.h` | Validates the wire instructions and constructs internal allowlisted FFmpeg arguments. |
| `packages/ffmpeg/cpp/NativeFFmpegClassic.*` | C++ TurboModule, embedded fftools execution, cancellation, diagnostics and metadata. |
| `packages/ffmpeg/ffmpeg-build/` | Builds the restricted FFmpeg engine from a pinned source tree. |
| `example/App.tsx`, `example/src/components/` | Small presentation components; no native test orchestration. |
| `example/src/smoke/`, `example/src/reliability/` | Startup scenarios, session lifetime, CI reporting and independently owned reliability checks; see [example README](../example/README.md). |
| `scripts/ci/` and `.github/workflows/` | Source packaging, consumer builds, emulator/simulator checks and artifact validation. |
| `docs/` | Public documentation sources, static HTML generator and link checks. |

The core is useful without the plugin. Do not import the standalone plugin in
the core: its enforcing TurboModule lookup would make plugin installation
mandatory. The core checks availability lazily and dispatches plugin-only
profiles to it if linked. The two packages have independent encoders and
entry points to support their independent installation. The pure
`editProtocol.ts` and `validation.ts` files are deliberately identical in
both packages. The contract test checks their contents and wire output for
parity. Do not introduce a runtime dependency or cross-package source import
to remove this duplication.

## Request and session lifecycle

1. The TypeScript API validates the profile, edit parameters, local paths and
   callback options before native work starts.
   It routes `mp4`, `m4a` and `jpeg` to the native core; the other profiles
   go to FFmpeg. Video helpers always use the native re-encoding path.
2. The API allocates a session ID, captures the original callbacks and registers
   them before dispatch.
   Core calls use positive IDs; direct plugin calls use negative IDs. IDs are
   local to the loaded JS module, not globally persistent identifiers.
3. Native code validates again. A worker queues the operation and tracks a
   cancellation flag. The caller receives `{ id, cancel, result }` immediately.
4. Progress and log events carry the ID. JavaScript filters callbacks by ID
   and removes the subscriptions on resolve, reject or synchronous dispatch
   failure. Unavailable measurements are zero. Progress is best effort and
   does not represent guaranteed completion.
5. Successful jobs return code 0; cancellation normally returns 255. Other
   nonzero codes or rejected promises indicate failures. Cancellation is
   cooperative and can race with completion. Treat the settled result as
   authoritative; do not infer success solely from the output's existence.

All paths must be absolute local paths (the JS API also accepts
`file:///` and `file://localhost/` URIs without query or fragment components).
The URI path is percent-decoded once; raw absolute paths are unchanged. The destination must be new. Android reserves the output with
`createNewFile` and removes its own failed or cancelled outputs; the iOS core
renders to a sibling temporary path and publishes with an exclusive hard link.
The plugin renders to a temporary path and publishes with an exclusive rename.
Never use arbitrary command strings, network protocols or user-defined filter
expressions, and never replace an existing destination.

## Numeric edit protocol

The Codegen contracts pass a flat number array (no command-line strings or
JSON edit objects). Each opcode is followed by a fixed number of operands; no
length prefix is required. The native decoder must reject malformed numbers,
unknown or incompatible instructions, and missing operands. Native profiles
reject duplicates; plugin filters can repeat where supported, except for
`frameAt` which is limited to one instruction.

| Opcode | Edit | Operands (in order) |
| ---: | --- | --- |
| 1 | trim | startMs, endMs |
| 2 | volume | gainDb |
| 3 | resample | sampleRateHz |
| 4 | channels | count |
| 5 | fadeIn | durationMs |
| 6 | fadeOut | durationMs |
| 7 | speed | factor × 1000, rounded |
| 8 | resize | width, height |
| 9 | crop | width, height, x, y |
| 10 | rotate | clockwise quarter-turns (1–3) |
| 11 | flipHorizontal | none |
| 12 | flipVertical | none |
| 13 | grayscale | none |
| 14 | frameAt | timeMs |
| 15 | fps | rate |
| 16 | mute | none |
| 17 | bitrate | bits per second (native video export only) |

The public [edit reference](reference.md#edit) lists profile compatibility
and parameter ranges. Times on the wire are milliseconds (progress and probe
durations are microseconds). Dimensions and offsets are integer pixels;
the native pipeline uses displayed coordinates with a top-left origin.
Native video pipelines sort edits into trim, crop, rotate, resize order,
then append optional mute and the target bitrate. Plugin edit order is
retained within each audio or video filter chain.

When changing an edit or range, review both TypeScript encoders, Android
`MediaForgeModule.java` / `VideoExport.java`, iOS `MediaForge.mm` /
`MFVideoEdits.hpp`, and plugin `MediaPlan.h`. Update the tests and reference
together. An opcode must not be reused for a different instruction.

## Native worker constraints

- Android: a single executor serializes core requests. Media3 Transformer
  must be accessed on its own looper, with completion marshalled back to the
  worker. Cancel through the job flag rather than calling Transformer from JS.
- iOS: a serial dispatch queue owns core requests; the reader/writer pump
  interleaves video and audio to avoid blocking one encoder behind the other.
  Apply the asset's preferred transform before crop coordinates are interpreted.
- FFmpeg: embedded fftools has process-wide CLI state. One command FIFO runs
  transformations and a separate FIFO reads probe metadata. The module's shared
  state outlives queued jobs, while the owner pointer is protected by a mutex.
  Do not issue parallel embedded commands or hold a JS runtime on the media worker.

The `transform` native MP4/M4A profiles copy compatible streams rather than
encoding new ones; passthrough trim can require a preceding keyframe. The
native `video` helpers decode and encode to H.264/AAC using device codecs.
Bitrate is a target, and device encoders impose additional limits.

## FFmpeg build pipeline

- `versions.env` pins upstream source, NDK, target architectures and build
  suffix. `variants/restricted.flags` defines the allowed components.
- The CLI `doctor` checks prerequisites without downloads; `build` selects the
  platform script. `lib/common.sh` fetches/verifies sources and common flags;
  `lib/toolchain.sh` selects each cross-compiler.
- `build-android.sh` builds shared libraries for each selected ABI.
  `build-ios.sh` builds device/simulator slices; `local-ios.sh` also runs
  `package-xcframeworks.sh`.
- `build-tools.sh` and `patches/fftools/` compile private source copies into
  the embeddable fftools library. The patches replace the CLI entry point,
  route diagnostics, reset command state and expose cancellation/progress.
  Review patch assumptions whenever upgrading the pinned FFmpeg version.
- `license-gate.sh`, `codec-policy.py`, `check-android-elf.sh` and
  `lib/privacy.py` validate the configured/built components, ELF binaries and
  iOS privacy requirements. `notices.sh` generates third-party notices.
- Android CMake autolinking and the iOS podspec resolve locally generated
  libraries, or the explicitly configured `RNFF_PREBUILT_DIR`. Do not add
  generated binaries, build trees or package tarballs to source control.

## Verification checklist

From the repository root (Node 24, npm 11, Python 3):

```sh
npm run lint
npm run typecheck
npm run format:check
npm test
npm run docs
(cd example && npm test -- --runInBand)
```

For native changes, also run the host and device checks described in the
repository README and workflow files. The FFmpeg host tests in
`packages/ffmpeg/host-tests/run.sh` and `media.sh` require the pinned source
and host compiler; the first exercises embedded execution and option resets,
while the second validates restricted media output and non-overwrite behavior.
The clean-app packaging check is `npm run pack:npm` (no publication).

JSDoc or native comments should explain contracts, units, ownership,
threading, security-sensitive boundaries and surprising implementation
choices. Avoid comments that simply restate a line of code. Update the
public reference when changing user-visible functionality and the changelog
when changing behavior.
