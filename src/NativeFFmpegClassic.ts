import type { TurboModule, CodegenTypes } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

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
  execute(sessionId: number, args: ReadonlyArray<string>): Promise<number>;
  cancel(sessionId: number): void;
  probe(path: string): Promise<string>;
  setLogLevel(level: number): void;
  readonly onLog: CodegenTypes.EventEmitter<LogEvent>;
  readonly onProgress: CodegenTypes.EventEmitter<ProgressEvent>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeFFmpegClassic');
