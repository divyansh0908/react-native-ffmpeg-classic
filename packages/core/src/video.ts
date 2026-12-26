import NativeMediaForge from './NativeMediaForge';
import { encodeVideo, type VideoEdit } from './edits';
import { startSession, type Options } from './session';
import {
  assertExactKeys,
  assertOptionalCallback,
  normalizeLocalPath,
} from './validation';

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
  | {
      /** Named target bitrate; defaults to balanced when omitted. */
      preset?: VideoPreset;
      /** Cannot specify a custom bitrate when selecting a preset. */
      bitrate?: never;
    }
  | {
      /** Target integer bitrate in bits per second, 100,000–100,000,000. */
      bitrate: number;
      /** Cannot select a preset alongside an explicit bitrate. */
      preset?: never;
    };
/** Native video export options; mute removes audio and defaults to false. */
export type VideoOptions = Pick<Options, 'onProgress'> & {
  /** Remove audio from the output; defaults to false. */
  mute?: boolean;
};
/** Crop rectangle in displayed pixels, with a top-left origin. */
export type CropRect = Omit<
  Extract<
    VideoEdit,
    {
      /** Select the crop edit variant; its discriminant is omitted from the rectangle. */
      type: 'crop';
    }
  >,
  'type'
>;
type TRotation = 90 | 180 | 270;

/** Immutable edit plan. Only export starts a native job. */
interface IVideoPipeline {
  /**
   * Set a target bitrate in bits per second, or use a named preset.
   *
   * @param options - Named preset or explicit bitrate, mutually exclusive; defaults to balanced.
   */
  compress(options?: CompressionOptions): IVideoPipeline;
  /**
   * Crop in displayed pixels before rotation and resize.
   *
   * @param rect - Crop rectangle in displayed pixels with a top-left origin; must fit the source.
   */
  crop(rect: CropRect): IVideoPipeline;
  /**
   * Start an export to a new absolute local destination.
   *
   * @param output - New absolute local output path or local file URI; must not exist or alias an input.
   * @param options - Optional mute and progress settings; audio is retained by default.
   */
  export(
    output: string,
    options?: VideoOptions
  ): ReturnType<typeof exportVideo>;
  /**
   * Resize to exact pixel dimensions.
   *
   * @param width - Target width in pixels, integer 1–8,192; device encoder limits may be stricter.
   * @param height - Target height in pixels, integer 1–8,192; device encoder limits may be stricter.
   */
  resize(width: number, height: number): IVideoPipeline;
  /**
   * Rotate clockwise by 90, 180 or 270 degrees.
   *
   * @param degrees - Clockwise rotation in degrees; 90, 180 or 270 only.
   */
  rotate(degrees: TRotation): IVideoPipeline;
  /**
   * Keep the requested time range in milliseconds.
   *
   * @param startMs - Start position in milliseconds, integer 0–86,399,999.
   * @param endMs - End position in milliseconds, integer greater than startMs, at most 86,400,000.
   */
  trim(startMs: number, endMs: number): IVideoPipeline;
}

// Validate dynamically supplied compression options as well as typed callers.
/**
 * Resolve compression settings; reject invalid or conflicting presets.
 * @param options - Mutually exclusive preset or explicit bitrate; omitted values use balanced.
 */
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

/**
 * Validate local paths and serialize a native video pipeline or merge request.
 *
 * @param inputs - One to sixteen local video inputs in merge order.
 * @param output - New absolute local output path or local file URI; must not exist or alias an input.
 * @param edits - Ordered geometry plan; trim requires a single input.
 * @param options - Optional mute and progress settings; audio is retained by default.
 * @param bitrate - Target integer bits per second, 100,000–100,000,000; not a size guarantee.
 */
function exportVideo(
  inputs: readonly string[],
  output: string,
  edits: readonly VideoEdit[],
  options: VideoOptions = {},
  bitrate: number = videoPresets.balanced
) {
  assertExactKeys(options, ['mute', 'onProgress']);
  assertOptionalCallback(options.onProgress, 'onProgress');
  if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > 16)
    throw Error('Expected 1 to 16 video inputs');
  const paths = Array.from(inputs, normalizeLocalPath);
  const destination = normalizeLocalPath(output);
  if (paths.includes(destination)) throw Error('Cannot overwrite an input');
  if (paths.length > 1 && edits.some(e => e.type === 'trim'))
    throw Error('Trim requires a single input');
  const { mute = false } = options;
  const values = encodeVideo(edits, mute, bitrate);
  return startSession(NativeMediaForge, options, id =>
    NativeMediaForge.exportVideo(id, paths, destination, values)
  );
}

/**
 * Build an immutable chain; each edit returns a new pipeline without starting work.
 *
 * @param input - Absolute local input path or local file URI; source must be readable and supported.
 * @param edits - Existing immutable geometry plan, copied when adding edits.
 * @param bitrate - Previously selected target bitrate; undefined until compression is selected.
 */
function buildPipeline(
  input: string,
  edits: readonly VideoEdit[],
  bitrate?: number
): IVideoPipeline {
  /**
   * Return a new pipeline without modifying the current plan.
   * @param edit - New geometry edit; an existing edit of the same type is rejected.
   */
  function add(edit: VideoEdit) {
    if (edits.some(e => e.type === edit.type))
      throw Error('Duplicate video edit');
    return buildPipeline(input, [...edits, edit], bitrate);
  }
  return {
    /**
     * Implement the immutable pipeline operation.
     * @param startMs - Start position in milliseconds, integer 0–86,399,999.
     * @param endMs - End position in milliseconds, integer greater than startMs, at most 86,400,000.
     */
    trim(startMs: number, endMs: number) {
      return add({ type: 'trim', startMs, endMs });
    },
    /**
     * Implement the immutable pipeline operation.
     * @param rect - Crop rectangle in displayed pixels with a top-left origin; must fit the source.
     */
    crop(rect: CropRect) {
      assertExactKeys(rect, ['width', 'height', 'x', 'y']);
      return add({ ...rect, type: 'crop' });
    },
    /**
     * Implement the immutable pipeline operation.
     * @param degrees - Clockwise rotation in degrees; 90, 180 or 270 only.
     */
    rotate(degrees: TRotation) {
      return add({ type: 'rotate', degrees });
    },
    /**
     * Implement the immutable pipeline operation.
     * @param width - Target width in pixels, integer 1–8,192; device encoder limits may be stricter.
     * @param height - Target height in pixels, integer 1–8,192; device encoder limits may be stricter.
     */
    resize(width: number, height: number) {
      return add({ type: 'resize', width, height });
    },
    /**
     * Implement the immutable pipeline operation.
     * @param options - Named preset or bitrate; a duplicate compression edit throws.
     */
    compress(options: CompressionOptions = {}) {
      if (bitrate !== undefined) throw Error('Duplicate compression');
      assertExactKeys(options, ['preset', 'bitrate']);
      return buildPipeline(input, edits, compressionRate(options));
    },
    /**
     * Implement the immutable pipeline operation.
     * @param output - New absolute local output path or local file URI; must not exist or alias an input.
     * @param options - Optional mute and progress settings; audio is retained by default.
     */
    export(output: string, options?: VideoOptions) {
      return exportVideo([input], output, edits, options, bitrate);
    },
  };
}

/**
 * Create an immutable single-input video plan. Edits run in trim, crop,
 * rotate, resize order regardless of call order. Work starts on export.
 *
 * @param input - Absolute local input path or local file URI; source must be readable and supported.
 */
export function pipeline(input: string) {
  return buildPipeline(input, []);
}

/** Convenience methods for native H.264/AAC MP4 re-encoding. */
export const video = {
  presets: videoPresets,
  /**
   * Re-encode at the selected target bitrate, balanced by default.
   *
   * @param input - Absolute local input path or local file URI; source must be readable and supported.
   * @param output - New absolute local output path or local file URI; must not exist or alias an input.
   * @param options - Compression preset or target bitrate plus optional mute/progress settings.
   */
  compress(
    input: string,
    output: string,
    options: CompressionOptions & VideoOptions = {}
  ) {
    assertExactKeys(options, ['preset', 'bitrate', 'mute', 'onProgress']);
    const { mute, onProgress, ...compression } = options;
    return pipeline(input)
      .compress(compression)
      .export(output, { mute, onProgress });
  },
  /**
   * Re-encode only the specified range of a single video.
   *
   * @param input - Absolute local input path or local file URI; source must be readable and supported.
   * @param output - New absolute local output path or local file URI; must not exist or alias an input.
   * @param startMs - Start position in milliseconds, integer 0–86,399,999.
   * @param endMs - End position in milliseconds, integer greater than startMs, at most 86,400,000.
   * @param options - Optional mute and progress settings; audio is retained by default.
   */
  trim(
    input: string,
    output: string,
    startMs: number,
    endMs: number,
    options?: VideoOptions
  ) {
    return pipeline(input).trim(startMs, endMs).export(output, options);
  },
  /**
   * Crop the displayed frame and re-encode at the default bitrate.
   *
   * @param input - Absolute local input path or local file URI; source must be readable and supported.
   * @param output - New absolute local output path or local file URI; must not exist or alias an input.
   * @param rect - Crop rectangle in displayed pixels with a top-left origin; must fit the source.
   * @param options - Optional mute and progress settings; audio is retained by default.
   */
  crop(input: string, output: string, rect: CropRect, options?: VideoOptions) {
    return pipeline(input).crop(rect).export(output, options);
  },
  /**
   * Rotate clockwise and re-encode at the default bitrate.
   *
   * @param input - Absolute local input path or local file URI; source must be readable and supported.
   * @param output - New absolute local output path or local file URI; must not exist or alias an input.
   * @param degrees - Clockwise rotation in degrees; 90, 180 or 270 only.
   * @param options - Optional mute and progress settings; audio is retained by default.
   */
  rotate(
    input: string,
    output: string,
    degrees: TRotation,
    options?: VideoOptions
  ) {
    return pipeline(input).rotate(degrees).export(output, options);
  },
  /**
   * Resize to exact pixel dimensions and re-encode.
   *
   * @param input - Absolute local input path or local file URI; source must be readable and supported.
   * @param output - New absolute local output path or local file URI; must not exist or alias an input.
   * @param width - Target width in pixels, integer 1–8,192; device encoder limits may be stricter.
   * @param height - Target height in pixels, integer 1–8,192; device encoder limits may be stricter.
   * @param options - Optional mute and progress settings; audio is retained by default.
   */
  resize(
    input: string,
    output: string,
    width: number,
    height: number,
    options?: VideoOptions
  ) {
    return pipeline(input).resize(width, height).export(output, options);
  },
  /**
   * Concatenate 1–16 compatible clips in input order.
   *
   * @param inputs - One to sixteen compatible local clips in playback order.
   * @param output - New absolute local output path or local file URI; must not exist or alias an input.
   * @param options - Optional mute and progress settings; audio is retained by default.
   */
  merge(inputs: readonly string[], output: string, options?: VideoOptions) {
    return exportVideo(inputs, output, [], options);
  },
};
