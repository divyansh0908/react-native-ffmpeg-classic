import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

// Codegen spec. The file name must start with "Native" or codegen ignores it.
// Build information only, until the engine lands (PLAN.md section 8).
export interface Spec extends TurboModule {
  /** JSON: BuildInfo in index.ts */
  getBuildInfo(): string;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeFFmpegClassic');
