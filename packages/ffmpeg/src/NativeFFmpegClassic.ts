import type { TurboModule, CodegenTypes } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/** FFmpeg diagnostics associated with the currently executing session. */
export type LogEvent = {
  /** Identifier of the plugin session that emitted this message. */
  sessionId: number;
  /** Numeric FFmpeg log severity; lower values indicate more severe messages. */
  level: number;
  /** Diagnostic message from FFmpeg; not a stable machine-readable format. */
  message: string;
};
/** Codegen-compatible event payload. Unavailable native measurements are zero. */
export type ProgressEvent = {
  /** Identifier of the originating session; use it to filter events. */
  sessionId: number;
  /** Reported output frame count; zero when unavailable. */
  frame: number;
  /** Reported processing rate in frames per second; zero when unavailable. */
  fps: number;
  /** Processed output time in microseconds, not input duration or a percentage. */
  outTimeUs: number;
  /** Output bytes reported so far. */
  totalSizeBytes: number;
  /** Output bitrate in kilobits per second. */
  bitrateKbps: number;
  /** Processing speed relative to real time (1 = real time). */
  speed: number;
};
/** React Native Codegen contract; keep signatures in sync with native implementations. */
export interface Spec extends TurboModule {
  /** Report the linked FFmpeg version, license and component availability as JSON. */
  getBuildInfo(): string;
  /**
   * Execute a validated numeric edit plan. See docs/CONTRIBUTING.md.
   *
   * @param sessionId - Unique caller-assigned job identifier.
   * @param input - Absolute local input path or local file URI; source must be readable and supported.
   * @param output - New absolute local output path or local file URI; must not exist or alias an input.
   * @param profile - Allowlisted output profile supported by this module.
   * @param edits - Validated numeric opcode stream in native operand order; never arbitrary CLI arguments.
   */
  transform(
    sessionId: number,
    input: string,
    output: string,
    profile: string,
    edits: ReadonlyArray<number>
  ): Promise<number>;
  /**
   * Request cooperative cancellation of a queued or running job.
   *
   * @param sessionId - Identifier of the queued or running job; completed or unknown jobs may be ignored.
   */
  cancel(sessionId: number): void;
  /**
   * Return JSON-encoded container and stream metadata.
   *
   * @param path - Absolute local input path or local file URI; source must be readable and supported.
   */
  probe(path: string): Promise<string>;
  /**
   * Update process-wide FFmpeg log verbosity for subsequent jobs.
   *
   * @param level - Signed 32-bit FFmpeg log threshold; process-wide.
   */
  setLogLevel(level: number): void;
  /** Native diagnostic emitter; subscriptions must be removed by the caller. */
  readonly onLog: CodegenTypes.EventEmitter<LogEvent>;
  /** Native progress emitter; subscriptions must be removed by the caller. */
  readonly onProgress: CodegenTypes.EventEmitter<ProgressEvent>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeFFmpegClassic');
