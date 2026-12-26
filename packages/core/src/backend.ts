import { TurboModuleRegistry, type CodegenTypes } from 'react-native';
import type { Spec } from './NativeMediaForge';
import type { LogEvent } from './session';

// Look up the optional plugin lazily so the core can run without it installed.
function lookupFFmpeg() {
  return TurboModuleRegistry.get<
    Omit<Spec, 'exportVideo'> & {
      /** Return FFmpeg build information as JSON. */
      getBuildInfo(): string;
      /**
       * Set process-wide verbosity for subsequent FFmpeg operations.
       * @param level - Signed 32-bit FFmpeg log threshold.
       */
      setLogLevel(level: number): void;
      /** Native diagnostic emitter; caller owns subscription removal. */
      readonly onLog: CodegenTypes.EventEmitter<LogEvent>;
    }
  >('NativeFFmpegClassic');
}

/** Whether the FFmpeg native module is linked into this app. */
export function isFFmpegAvailable(): boolean {
  return lookupFFmpeg() != null;
}

/** Obtain the linked plugin or fail with installation guidance; never fall back silently. */
export function requireFFmpeg() {
  const plugin = lookupFFmpeg();
  if (!plugin)
    throw Error('Install react-native-media-forge-ffmpeg and rebuild the app');
  return plugin;
}
