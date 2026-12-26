# Media Forge repository rules

Adapted from the supplied engineering guidelines for this source-only,
native-first React Native library. These rules override generic app-monorepo
conventions where the library's architecture differs. Keep this document
current when changing the toolchain or standards.

## 1. Toolchain and scope

- Use Node 24.x, npm 11.13.0 and the committed lockfiles for repository development.
  The existing native integration CI also tests Node 22 for consumer compatibility. Install with
  `npm ci` and `npm ci --prefix example`. Use npm workspaces and Turborepo;
  do not introduce pnpm, Expo Router, Next.js or a separate app architecture.
- Keep JavaScript/TypeScript tooling in the example's existing dev dependency
  tree so lint and typechecking use the same React Native types and tooling.
  ESLint plugins are direct dev dependencies pinned to their lockfile versions.
- TypeScript is strict: no implicit any, this or returns. Use no explicit
  `any`. Accept `unknown` at untrusted validation boundaries, then narrow it.
- Keep the example as a bare React Native application. Do not impose
  application-level API clients, routing, translation, token, Storybook,
  Zustand, TanStack Query or design-system dependencies on library consumers.
- Development tooling must never become a runtime dependency of either package.

## 2. Structure and public contracts

- Core must work without FFmpeg. Look up the optional plugin lazily, never import
  its enforcing native entry point in the core. Packages must install
  independently and use documented exports. Tests can import internals.
- Keep public API, profiles, names, units, default values and session semantics
  compatible unless a breaking change is explicitly approved and documented.
- React Native Codegen requires its existing module names, `Spec` interfaces,
  file names and bridge signatures. Preserve field order for native positional
  event construction. Review all consumers before changing any wire format.
- Maintain parity between independently published edit encoders. Native
  implementations must defensively validate instructions even when JS does.
- Use named exports and keep imports at the top. Do not export mocks, test
  helpers or fixtures from runtime barrels. Avoid unnecessary dependencies,
  deep imports and circular dependencies.
- Never edit generated outputs or downloaded upstream sources directly.
  Changes to embedded fftools go through the versioned patch workflow.

## 3. Formatting and lint

- Use the shared Prettier config: single quotes in JS/TS, double quotes in JSX,
  semicolons, ES5 trailing commas, 80-character print width, two-space JS/TS
  indent, LF, UTF-8, final newline and no trailing whitespace.
- Follow the native file's existing language-specific layout; do not mass
  reformat vendored, generated or unrelated code.
- ESLint rejects unused variables, shadowing, accidental duplicate imports,
  misplaced static imports, explicit any, debugger, eval, loose comparisons
  (except intentional nullish checks), and use before declaration (hoisted
  function declarations and type references are allowed).
- React example: enforce hook rules and exhaustive dependency lists,
  alphabetical JSX props, a maximum of seven JSX nesting levels, and no
  unstable nested components. TypeScript provides prop validation.
- No console logging in shipped TypeScript library source; expose per-session
  diagnostic callbacks rather than adding a telemetry vendor. CLI and example
  smoke/reliability logs are intentional interfaces consumed by CI.
- Run lint with zero warnings allowed. Fix violations instead of disabling
  rules. Any necessary exception must be narrow and explain why. Generated
  builds, vendored sources and binaries are outside ESLint scope.
- Format check handles formatting that ESLint does not duplicate (indentation,
  trailing commas, line wrapping and JSX quote style).

## 4. Types, naming and logic

- Components and classes use PascalCase; functions, hooks and variables use
  camelCase. Real constants use UPPER_SNAKE_CASE. Prefer descriptive names,
  `is`/`has`/`should`/`can` booleans and `handle` event handlers.
- For new internal interfaces/types prefer `IName`/`TName` and alphabetical
  type/prop members. Preserve established public names and Codegen field
  order; do not rename public symbols just to enforce a style convention.
- Use explicit discriminated unions, exhaustive switches with a `never`
  check, and clear early returns. Retain runtime rejection of unknown opcodes
  or untyped input even if a TypeScript union is exhaustive.
- Keep helper functions small and meaningful. Do not introduce wrappers
  that only forward arguments without providing ownership or behavior.
- Prefer immutability for edit pipelines, avoid mutating inputs, avoid nested
  ternaries and logic-heavy inline JSX handlers. Parallelize independent
  asynchronous operations only when the backend supports concurrency.
  Embedded FFmpeg commands intentionally run serially.

## 5. Documentation

- Every public method, exported meaningful utility/type and component must
  have useful JSDoc describing its contract, units, errors, defaults and result
  as applicable. For exported UI components, use the component name, a
  horizontal rule and a concise feature description.
- Document **every authored type/interface member**, including optional keys,
  nested object members, discriminated-union fields, component props, callback
  properties and method signatures. Place JSDoc immediately above each member
  so editors show it on hover. Derived/mapped members may inherit documentation
  from their original declaration. Do not rely on a type-level description alone.
- Document **every declared function/method parameter** with a named `@param`
  entry, including private helpers, hooks, constructors and object methods.
  For destructured options/props, use a named `@param` for the object and
  document every member in its type (or use `@param options.key` for inline
  objects). For callbacks, document the argument payload and invocation
  conditions at the defining contract; trivial inline callbacks implementing
  a documented contract do not need duplicate JSDoc.
- Explain purpose, units, valid ranges, defaults, optional/null semantics,
  incompatibilities, ownership, lifetime, side effects and error/cancellation
  behavior wherever applicable. Document return values and failure modes
  with `@returns` and `@throws` when meaningful. Never invent guarantees;
  verify caveats against validation code and the native implementation.
  Apply this standard to internal and public code in both packages and the
  example, and to authored native/CLI code using language-appropriate docs.
  Generated/vendor code is excluded. Missing or stale documentation is a
  review blocker even when lint and type checking pass.
- Comment native ownership, thread affinity, synchronization, resource
  release, numeric protocol and non-obvious implementation constraints.
  Avoid comments that merely repeat statements.
- Describe scripts' inputs, environment variables, output locations and
  non-obvious build decisions. Keep README, public docs and contract tests
  synchronized with API changes.
- Use actionable `TODO:` comments with context. Record user-facing changes
  and verified platforms in the changelog; do not claim unrun tests passed.

## 6. Native safety, privacy and licensing

- Validate local paths, media profiles, parameter ranges and edit
  compatibility. Never expose arbitrary shell commands, FFmpeg flags,
  filters, network protocols or raw command execution.
- Use cooperative cancellation and session-specific event routing. Remove
  subscriptions on success, failure or synchronous errors; release native
  resources and clean up only outputs owned by the job.
- Never overwrite an existing output or a user-owned input. Preserve
  exclusive publication and backend-specific threading constraints.
- No secrets, tokens, personal file paths or customer media in fixtures,
  logs or source. Use clearly synthetic media in tests.
- Keep FFmpeg source-only and version-pinned, with restricted codec/license
  gates and reproducible builds. Do not add GPL/nonfree codecs, enable network
  protocols, distribute prebuilt binaries or remove provenance/notices
  without an explicitly reviewed change.
- Keep H.264/AAC operations in platform-native APIs. Do not assume a platform
  encoder supports every advertised size or bitrate.

## 7. Testing and quality gates

- Test observable public behavior, edge cases, invalid arguments, optional
  plugin absence, concurrent session isolation, cancellation and failures.
  Exercise each affected encoder and native backend when changing the bridge.
- Use Node's test runner for package tests and Jest for the example. Keep
  fixtures synthetic and mocks isolated from production exports. Add
  regression tests for defects rather than weakening assertions.
- Example UI should handle pending, success and failure states, label meaningful
  controls, use accessible touch targets and avoid unnecessary memoization or
  changes to the native smoke harness.
- Coverage should prioritize meaningful behavior and regressions; the supplied
  web-UI 100% coverage and axe/Storybook gates do not apply to this library.
- Before submitting, run these from the root:
  - `npm run lint` (or `npm run lint:root`): zero warnings.
  - `npm run typecheck`: both package sources and example.
  - `npm run format:check`: authored JS/TS formatting.
  - `npm test`: package tests.
  - `npm --prefix example test -- --runInBand`: example tests.
  - `npm run docs`: documentation build and link checks when relevant.
- For native/build changes run relevant FFmpeg host tests, Android/iOS
  smoke/reliability checks, license/codec checks and source-only consumer
  packaging checks (`npm run pack:npm`). Never substitute JS mocks for native
  validation. Clearly report unavailable environments or blocked commands.

## 8. Git, CI and releases

- Keep changes task-related and preserve existing work. Never bypass hooks
  or suppress lint to get a green check.
- Plan micro-commits with one concern each: `type: Subject`, lowercase type,
  capitalized present-tense subject, no scope or co-author trailers.
  Types: feat, fix, refactor, perf, test, docs, chore, ci, style.
- AI agents must show the complete proposed commit list and wait for owner
  approval before committing. Do not push, publish or deploy without
  explicit authorization. CI is for verification, not publication.
- Check that PR descriptions match the actual diff and verified checks.
  Only the repository owner approves and publishes releases.
