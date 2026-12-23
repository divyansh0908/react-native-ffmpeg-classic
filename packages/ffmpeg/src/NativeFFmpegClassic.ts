import type { TurboModule, CodegenTypes } from "react-native";
import { TurboModuleRegistry } from "react-native";

export type LogEvent = { sessionId: number; level: number; message: string };
export type ProgressEvent = {
  sessionId: number;
  frame: number;
  fps: number;
  outTimeUs: number;
  totalSizeBytes: number;
  bitrateKbps: number;
  speed: number;
};
export interface Spec extends TurboModule {
  getBuildInfo(): string;
  transform(
    sessionId: number,
    input: string,
    output: string,
    profile: string,
    edits: ReadonlyArray<number>
  ): Promise<number>;
  cancel(sessionId: number): void;
  probe(path: string): Promise<string>;
  setLogLevel(level: number): void;
  readonly onLog: CodegenTypes.EventEmitter<LogEvent>;
  readonly onProgress: CodegenTypes.EventEmitter<ProgressEvent>;
}

export default TurboModuleRegistry.getEnforcing<Spec>("NativeFFmpegClassic");
