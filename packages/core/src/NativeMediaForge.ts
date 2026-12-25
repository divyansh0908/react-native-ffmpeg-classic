import type { TurboModule, CodegenTypes } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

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
  transform(
    sessionId: number,
    input: string,
    output: string,
    profile: string,
    edits: ReadonlyArray<number>
  ): Promise<number>;
  exportVideo(
    sessionId: number,
    inputs: ReadonlyArray<string>,
    output: string,
    edits: ReadonlyArray<number>
  ): Promise<number>;
  cancel(sessionId: number): void;
  probe(path: string): Promise<string>;
  readonly onProgress: CodegenTypes.EventEmitter<ProgressEvent>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeMediaForge');
