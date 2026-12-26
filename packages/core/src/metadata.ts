import NativeMediaForge from './NativeMediaForge';
import { isFFmpegAvailable, requireFFmpeg } from './backend';
import { assertLogLevel, normalizeLocalPath } from './validation';

/** Version and license reported by one linked FFmpeg library. */
export type LibraryInfo = {
  /** major.minor.micro, e.g. "62.28.100" */
  version: string;
  /** License text reported by the linked build; not a legal compliance guarantee. */
  license: string;
};

/** Runtime FFmpeg build metadata; components describe the queried allowlist. */
export type BuildInfo = {
  /** Version string reported by the linked FFmpeg engine. */
  ffmpegVersion: string;
  /** License text reported by the linked build; not a legal compliance guarantee. */
  license: string;
  /** Configure flags used to build the linked FFmpeg engine. */
  configuration: string;
  /** Version string reported by libavutil. */
  avutilVersion: string;
  /** Version and license metadata for each of the six linked libraries. */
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
  /** Backend-reported container format name; naming varies between engines. */
  format: string;
  /** Container duration in microseconds, when available. */
  durationUs: number | null;
  /** Detected media streams in backend-reported order. */
  streams: Array<{
    /** Stream index in the container; not necessarily contiguous. */
    index: number;
    /** Backend-reported stream kind, such as audio or video. */
    type: string;
    /** Backend-reported codec name; naming varies by engine. */
    codec: string;
    /** Coded video width in pixels; zero when unavailable or not applicable. */
    width: number;
    /** Coded video height in pixels; zero when unavailable or not applicable. */
    height: number;
    /** Audio sample rate in hertz; zero when unavailable or not applicable. */
    sampleRate: number;
    /** Number of audio channels; zero when unavailable or not applicable. */
    channels: number;
    /** Display rotation in degrees, or null when unknown. */
    rotation: number | null;
  }>;
};
/**
 * Inspect container and stream metadata without modifying a local file.
 * Rejects if the file cannot be read or the selected backend is unavailable.
 *
 * @param path - Absolute local input path or local file URI; source must be readable and supported.
 * @param engine - Defaults to native; ffmpeg requires the linked optional plugin.
 * @returns Container and stream metadata; unknown duration or rotation is null.
 * @throws Rejects on invalid paths, unreadable media or unavailable backend.
 */
export async function probe(
  path: string,
  engine: 'native' | 'ffmpeg' = 'native'
): Promise<ProbeInfo> {
  if (engine !== 'native' && engine !== 'ffmpeg')
    throw Error('Unsupported probe engine');
  const module = engine === 'ffmpeg' ? requireFFmpeg() : NativeMediaForge;
  return JSON.parse(await module.probe(normalizeLocalPath(path))) as ProbeInfo;
}
/**
 * Set the FFmpeg log verbosity (e.g. 16 errors, 24 warnings, 32 info).
 *
 * @param level - FFmpeg severity threshold as a signed 32-bit integer; affects subsequent plugin jobs.
 * @throws If the level is not a signed 32-bit integer or the plugin is unavailable.
 */
export function setLogLevel(level: number): void {
  assertLogLevel(level);
  requireFFmpeg().setLogLevel(level);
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
