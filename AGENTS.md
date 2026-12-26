# Media Forge agent instructions

Read [rules.md](rules.md) before changing this repository. It is the canonical
coding and workflow policy, adapted specifically for these two npm libraries.

## Project map

- `packages/core`: `react-native-media-forge`, native-only TypeScript, Android
  Media3/MediaCodec and iOS AVFoundation.
- `packages/ffmpeg`: `react-native-media-forge-ffmpeg`, optional source-built,
  restricted FFmpeg plugin and CLI.
- `example`: bare React Native integration and native smoke/reliability tests.
- `docs`: public reference and guides; [internal architecture](docs/CONTRIBUTING.md).
- `scripts/ci`: packaging, consumer and device verification.

## Working agreement

1. Inspect the current diff and preserve unrelated changes.
2. Keep the existing npm/Turborepo setup, public exports, Codegen signatures,
   numeric edit protocol, source-only packaging and codec/license gates.
3. Make focused changes; document public APIs, native boundaries, units and
   resource ownership. Add regression tests for behavior changes.
4. For JavaScript/TypeScript changes run `npm run lint`, `npm run typecheck`,
   `npm test`, and relevant example tests. Run `npm run format:check` before
   submitting. For docs changes run `npm run docs`; for native changes select
   the affected host/device build and tests. Report any checks not run.
5. Never commit, push, publish, deploy, or alter release tags without the
   owner's explicit approval. Before committing, show the proposed micro-commit
   list using the `type: Subject` format and wait for approval.

Install dependencies with `npm ci` and `npm ci --prefix example` before
building or running quality checks. See the README for platform prerequisites.
