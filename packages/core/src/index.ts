import { TurboModuleRegistry, type CodegenTypes } from 'react-native';
import NativeMediaForge, {
  type ProgressEvent,
  type Spec,
} from './NativeMediaForge';
import {
  encode,
  encodeVideo,
  exact,
  localPath,
  validateCallback,
  type VideoEdit,
  type Request,
} from './edits';

export type { ProgressEvent };
/** Diagnostic message from a plugin-backed session. */
export type LogEvent = { sessionId: number; level: number; message: string };

// Look up the optional plugin lazily so the core can run without it installed.
function lookupFFmpeg() {
  return TurboModuleRegistry.get<
    Omit<Spec, 'exportVideo'> & {
      getBuildInfo(): string;
      setLogLevel(level: number): void;
      readonly onLog: CodegenTypes.EventEmitter<LogEvent>;
    }
  >('NativeFFmpegClassic');
}

/** Whether the FFmpeg native module is linked into this app. */
export function isFFmpegAvailable(): boolean {
  return lookupFFmpeg() != null;
}

// Fail explicitly instead of silently falling back to a different output profile.
function requireFFmpeg() {
  const plugin = lookupFFmpeg();
  if (!plugin)
    throw Error('Install react-native-media-forge-ffmpeg and rebuild the app');
  return plugin;
}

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
  return JSON.parse(requireFFmpeg().getBuildInfo()) as BuildInfo;
}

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
  const { input, output, profile, values, native } = encode(request);
  const plugin = native ? null : requireFFmpeg();
  return startSession(
    plugin ?? NativeMediaForge,
    options,
    (backend, id) => backend.transform(id, input, output, profile, values),
    plugin && options.onLog ? listener => plugin.onLog(listener) : undefined
  );
}

// Only lifecycle methods are shared by every backend. The plugin does not exportVideo.
type TSessionBackend = Pick<Spec, 'cancel' | 'onProgress'>;

/** Common session lifecycle for native and plugin jobs, including event isolation. */
function startSession<Backend extends TSessionBackend>(
  backend: Backend,
  options: Options,
  run: (backend: Backend, id: number) => Promise<number>,
  onLog?: CodegenTypes.EventEmitter<LogEvent>
) {
  const id = ++nextId;
  // Subscribe before dispatch so early progress is not lost. Always detach on settlement.
  const { onLog: handleLog, onProgress: handleProgress } = options;
  const subscriptions: Array<{ remove(): void }> = [];
  const cleanup = () => {
    for (const subscription of subscriptions) subscription.remove();
  };
  try {
    if (onLog && handleLog)
      subscriptions.push(
        onLog(event => {
          if (event.sessionId === id) handleLog(event);
        })
      );
    if (handleProgress)
      subscriptions.push(
        backend.onProgress(event => {
          if (event.sessionId === id) handleProgress(event);
        })
      );
    const result = run(backend, id)
      .then(returnCode => ({
        returnCode,
        cancelled: returnCode === CANCELLED_RETURN_CODE,
      }))
      .finally(cleanup);
    return { id, cancel: () => backend.cancel(id), result };
  } catch (error) {
    cleanup();
    throw error;
  }
}

/**
 * Inspect container and stream metadata without modifying a local file.
 * Rejects if the file cannot be read or the selected backend is unavailable.
 */
export async function probe(
  path: string,
  engine: 'native' | 'ffmpeg' = 'native'
): Promise<ProbeInfo> {
  if (engine !== 'native' && engine !== 'ffmpeg')
    throw Error('Unsupported probe engine');
  const module = engine === 'ffmpeg' ? requireFFmpeg() : NativeMediaForge;
  return JSON.parse(await module.probe(localPath(path))) as ProbeInfo;
}
/** Set the FFmpeg log verbosity (e.g. 16 errors, 24 warnings, 32 info). */
export function setLogLevel(level: number): void {
  if (!Number.isInteger(level) || level < -2147483648 || level > 2147483647)
    throw Error('Expected an integer FFmpeg log level');
  requireFFmpeg().setLogLevel(level);
}

/** Copy an AAC audio track to a new M4A path without re-encoding; returns a session. */
export function extractAudio(input: string, output: string, options?: Options) {
  return transform({ input, output, profile: 'm4a' }, options);
}
/** Save a JPEG frame to a new local path; time is in milliseconds (default 0). */
export function thumbnail(
  input: string,
  output: string,
  timeMs = 0,
  options?: Options
) {
  return transform(
    { input, output, profile: 'jpeg', edits: [{ type: 'frameAt', timeMs }] },
    options
  );
}
/** Report available output profiles by engine; this is not a device codec guarantee. */
export function capabilities() {
  return {
    native: ['mp4', 'm4a', 'jpeg'],
    ffmpeg: isFFmpegAvailable()
      ? ['flac', 'wav-pcm16', 'png', 'bmp', 'avi-ffv1']
      : [],
  };
}
/** Named target video bitrates in bits per second (not guaranteed output sizes). */
export const videoPresets = Object.freeze({
  small: 1_000_000,
  balanced: 3_000_000,
  high: 6_000_000,
});
/** Named compression presets supported by the native video encoder. */
export type VideoPreset = keyof typeof videoPresets;
/** Set a named preset or an explicit target bitrate, never both. */
export type CompressionOptions =
  | { preset?: VideoPreset; bitrate?: never }
  | { bitrate: number; preset?: never };
/** Native video export options; mute removes audio and defaults to false. */
export type VideoOptions = Pick<Options, 'onProgress'> & { mute?: boolean };
/** Crop rectangle in displayed pixels, with a top-left origin. */
export type CropRect = Omit<Extract<VideoEdit, { type: 'crop' }>, 'type'>;
type TRotation = 90 | 180 | 270;

// Validate dynamically supplied compression options as well as typed callers.
function compressionRate({ preset, bitrate }: CompressionOptions) {
  if (preset === undefined)
    return bitrate === undefined ? videoPresets.balanced : bitrate;
  if (
    bitrate !== undefined ||
    typeof preset !== 'string' ||
    !Object.prototype.hasOwnProperty.call(videoPresets, preset)
  )
    throw Error('Invalid compression preset or conflicting bitrate');
  return videoPresets[preset];
}

/** Validate local paths and serialize a native video pipeline or merge request. */
function exportVideo(
  inputs: readonly string[],
  output: string,
  edits: readonly VideoEdit[],
  options: VideoOptions = {},
  bitrate: number = videoPresets.balanced
) {
  exact(options, ['mute', 'onProgress']);
  validateCallback(options.onProgress, 'onProgress');
  if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > 16)
    throw Error('Expected 1 to 16 video inputs');
  const paths = Array.from(inputs, localPath);
  const destination = localPath(output);
  if (paths.includes(destination)) throw Error('Cannot overwrite an input');
  if (paths.length > 1 && edits.some(e => e.type === 'trim'))
    throw Error('Trim requires a single input');
  const { mute = false } = options;
  const values = encodeVideo(edits, mute, bitrate);
  return startSession(NativeMediaForge, options, (backend, id) =>
    backend.exportVideo(id, paths, destination, values)
  );
}

/** Build an immutable chain; each edit returns a new pipeline without starting work. */
function buildPipeline(
  input: string,
  edits: readonly VideoEdit[],
  bitrate?: number
) {
  function add(edit: VideoEdit) {
    if (edits.some(e => e.type === edit.type))
      throw Error('Duplicate video edit');
    return buildPipeline(input, [...edits, edit], bitrate);
  }
  return {
    /** Keep the requested time range in milliseconds. */
    trim(startMs: number, endMs: number) {
      return add({ type: 'trim', startMs, endMs });
    },
    /** Coordinates in display pixels before rotation and resizing. */
    crop(rect: CropRect) {
      exact(rect, ['width', 'height', 'x', 'y']);
      return add({ ...rect, type: 'crop' });
    },
    /** Rotate the displayed frame clockwise. */
    rotate(degrees: TRotation) {
      return add({ type: 'rotate', degrees });
    },
    /** Stretch the frame to the requested pixel dimensions. */
    resize(width: number, height: number) {
      return add({ type: 'resize', width, height });
    },
    /** Choose the target bitrate for the eventual export. */
    compress(options: CompressionOptions = {}) {
      if (bitrate !== undefined) throw Error('Duplicate compression');
      exact(options, ['preset', 'bitrate']);
      return buildPipeline(input, edits, compressionRate(options));
    },
    /** Start one native export to a new local destination. */
    export(output: string, options?: VideoOptions) {
      return exportVideo([input], output, edits, options, bitrate);
    },
  };
}

/**
 * Create an immutable single-input video plan. Edits run in trim, crop,
 * rotate, resize order regardless of call order. Work starts on export.
 */
export function pipeline(input: string) {
  return buildPipeline(input, []);
}

/** Convenience methods for native H.264/AAC MP4 re-encoding. */
export const video = {
  presets: videoPresets,
  /** Re-encode at the selected target bitrate, balanced by default. */
  compress(
    input: string,
    output: string,
    options: CompressionOptions & VideoOptions = {}
  ) {
    exact(options, ['preset', 'bitrate', 'mute', 'onProgress']);
    const { mute, onProgress, ...compression } = options;
    return pipeline(input)
      .compress(compression)
      .export(output, { mute, onProgress });
  },
  /** Re-encode only the specified range of a single video. */
  trim(
    input: string,
    output: string,
    startMs: number,
    endMs: number,
    options?: VideoOptions
  ) {
    return pipeline(input).trim(startMs, endMs).export(output, options);
  },
  /** Crop the displayed frame and re-encode at the default bitrate. */
  crop(input: string, output: string, rect: CropRect, options?: VideoOptions) {
    return pipeline(input).crop(rect).export(output, options);
  },
  /** Rotate clockwise and re-encode at the default bitrate. */
  rotate(
    input: string,
    output: string,
    degrees: TRotation,
    options?: VideoOptions
  ) {
    return pipeline(input).rotate(degrees).export(output, options);
  },
  /** Resize to exact pixel dimensions and re-encode. */
  resize(
    input: string,
    output: string,
    width: number,
    height: number,
    options?: VideoOptions
  ) {
    return pipeline(input).resize(width, height).export(output, options);
  },
  /** Concatenate 1–16 compatible clips in input order. */
  merge(inputs: readonly string[], output: string, options?: VideoOptions) {
    return exportVideo(inputs, output, [], options);
  },
};
/** Default namespace for media operations and backend discovery. */
export const Media = {
  video,
  pipeline,
  transform,
  extractAudio,
  thumbnail,
  probe,
  setLogLevel,
  getBuildInfo,
  capabilities,
  isFFmpegAvailable,
};
export default Media;
