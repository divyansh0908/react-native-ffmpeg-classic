import type { TurboModule, CodegenTypes } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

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
  /** Execute a validated numeric edit plan. See docs/CONTRIBUTING.md. */
  transform(
    sessionId: number,
    input: string,
    output: string,
    profile: string,
    edits: ReadonlyArray<number>
  ): Promise<number>;
  /** Re-encode one or more H.264 MP4 clips using the native video pipeline. */
  exportVideo(
    sessionId: number,
    inputs: ReadonlyArray<string>,
    output: string,
    edits: ReadonlyArray<number>
  ): Promise<number>;
  /** Request cooperative cancellation of a queued or running job. */
  cancel(sessionId: number): void;
  /** Return JSON-encoded container and stream metadata. */
  probe(path: string): Promise<string>;
  readonly onProgress: CodegenTypes.EventEmitter<ProgressEvent>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeMediaForge');
