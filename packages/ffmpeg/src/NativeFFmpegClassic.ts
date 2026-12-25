import type { TurboModule, CodegenTypes } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/** FFmpeg diagnostics associated with the currently executing session. */
export type LogEvent = { sessionId: number; level: number; message: string };
/** Codegen-compatible event payload. Unavailable native measurements are zero. */
export type ProgressEvent = {
  sessionId: number;
  frame: number;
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
  /** Execute a validated numeric edit plan. See docs/CONTRIBUTING.md. */
  transform(
    sessionId: number,
    input: string,
    output: string,
    profile: string,
    edits: ReadonlyArray<number>
  ): Promise<number>;
  /** Request cooperative cancellation of a queued or running job. */
  cancel(sessionId: number): void;
  /** Return JSON-encoded container and stream metadata. */
  probe(path: string): Promise<string>;
  /** Update process-wide FFmpeg log verbosity for subsequent jobs. */
  setLogLevel(level: number): void;
  readonly onLog: CodegenTypes.EventEmitter<LogEvent>;
  readonly onProgress: CodegenTypes.EventEmitter<ProgressEvent>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeFFmpegClassic');
