import NativeFFmpegClassic, {
  type LogEvent,
  type ProgressEvent,
} from './NativeFFmpegClassic';
import {
  encode,
  exact,
  localPath,
  validateCallback,
  type Request,
} from './edits';

/** Version and license reported by one linked FFmpeg library. */
export type LibraryInfo = {
  /** major.minor.micro, e.g. "62.28.100" */
  version: string;
  /** e.g. "LGPL version 2.1 or later" */
  license: string;
};

/** Runtime FFmpeg build metadata; components describe the queried allowlist. */
export type BuildInfo = {
  ffmpegVersion: string;
  license: string;
  configuration: string;
  avutilVersion: string;
  libraries: Record<
    'avutil' | 'swresample' | 'swscale' | 'avcodec' | 'avformat' | 'avfilter',
    LibraryInfo
  >;
  /** "<kind>:<name>" (kind: decoder, encoder, muxer, demuxer or filter) -> present */
  components: Record<string, boolean>;
};

/** Read the linked FFmpeg configuration and component availability. */
export function getBuildInfo(): BuildInfo {
  return JSON.parse(NativeFFmpegClassic.getBuildInfo()) as BuildInfo;
}

export type { LogEvent, ProgressEvent };
/** Container and stream metadata. Unknown duration or rotation is null. */
export type ProbeInfo = {
  format: string;
  /** Container duration in microseconds, when available. */
  durationUs: number | null;
  streams: Array<{
    index: number;
    type: string;
    codec: string;
    width: number;
    height: number;
    sampleRate: number;
    channels: number;
    rotation: number | null;
  }>;
};
/** Optional callbacks scoped to the session that registered them. */
export type Options = {
  /** FFmpeg diagnostic messages; native-only exports do not emit these. */
  onLog?: (event: LogEvent) => void;
  /** Best-effort progress updates; frequency and fields vary by backend. */
  onProgress?: (event: ProgressEvent) => void;
};
// Session IDs are runtime-local. Core uses positive IDs; direct plugin calls use negative IDs.
let nextId = 0;
const CANCELLED_RETURN_CODE = 255;

export type { Edit, Profile, Request } from './edits';
/**
 * Validate and start a typed media operation, returning its ID, cancel function
 * and result promise. Validation may throw synchronously; native errors reject
 * the promise. Return code 0 indicates success and 255 indicates cancellation.
 * Supply a new local output path; existing outputs are not overwritten.
 */
export function transform(request: Request, options: Options = {}) {
  exact(options, ['onLog', 'onProgress']);
  validateCallback(options.onLog, 'onLog');
  validateCallback(options.onProgress, 'onProgress');
  const { input, output, profile, values } = encode(request);
  // Direct plugin calls use negative IDs so core sessions cannot collide.
  const id = --nextId;
  // Subscribe before dispatch so early progress is not lost. Always detach on settlement.
  const { onLog: handleLog, onProgress: handleProgress } = options;
  const subscriptions: Array<{ remove(): void }> = [];
  const cleanup = () => {
    for (const subscription of subscriptions) subscription.remove();
  };
  try {
    if (handleLog)
      subscriptions.push(
        NativeFFmpegClassic.onLog(event => {
          if (event.sessionId === id) handleLog(event);
        })
      );
    if (handleProgress)
      subscriptions.push(
        NativeFFmpegClassic.onProgress(event => {
          if (event.sessionId === id) handleProgress(event);
        })
      );
    const result = NativeFFmpegClassic.transform(
      id,
      input,
      output,
      profile,
      values
    )
      .then(returnCode => ({
        returnCode,
        cancelled: returnCode === CANCELLED_RETURN_CODE,
      }))
      .finally(cleanup);
    return { id, cancel: () => NativeFFmpegClassic.cancel(id), result };
  } catch (error) {
    cleanup();
    throw error;
  }
}

/**
 * Inspect container and stream metadata without modifying a local file.
 * Rejects if the file cannot be read or the selected backend is unavailable.
 */
export async function probe(path: string): Promise<ProbeInfo> {
  return JSON.parse(
    await NativeFFmpegClassic.probe(localPath(path))
  ) as ProbeInfo;
}
/** Set the FFmpeg log verbosity (e.g. 16 errors, 24 warnings, 32 info). */
export function setLogLevel(level: number): void {
  if (!Number.isInteger(level) || level < -2147483648 || level > 2147483647)
    throw Error('Expected an integer FFmpeg log level');
  NativeFFmpegClassic.setLogLevel(level);
}

/** Decode supported audio to a new 16-bit PCM WAV path; returns a session. */
export function extractAudio(input: string, output: string, options?: Options) {
  return transform({ input, output, profile: 'wav-pcm16' }, options);
}
/** Save a PNG frame to a new local path; time is in milliseconds (default 0). */
export function thumbnail(
  input: string,
  output: string,
  timeMs = 0,
  options?: Options
) {
  return transform(
    { input, output, profile: 'png', edits: [{ type: 'frameAt', timeMs }] },
    options
  );
}
/** Report the queried FFmpeg component availability map. */
export function capabilities() {
  return getBuildInfo().components;
}
/** Default namespace for media operations and backend discovery. */
export const Media = {
  transform,
  extractAudio,
  thumbnail,
  probe,
  setLogLevel,
  getBuildInfo,
  capabilities,
};
export default Media;
