import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

// Codegen spec. The file name must start with "Native" or codegen ignores it.
// Phase 0 surface only: prove the C++ module loads and is linked to FFmpeg.
export interface Spec extends TurboModule {
  /** JSON: { ffmpegVersion, license, configuration, avutilVersion } */
  getBuildInfo(): string;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeFFmpegClassic');
