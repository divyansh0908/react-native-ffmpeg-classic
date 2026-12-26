import { assertExactKeys } from './validation';

/** Typed edit instructions. Times are milliseconds; sizes and offsets are pixels. */
export type Edit =
  | {
      /** Select time-range trimming; native passthrough may be keyframe-aligned. */
      type: 'trim';
      /** Start in milliseconds, integer 0–86,399,999. */
      startMs: number;
      /** End in milliseconds, integer greater than startMs and at most 86,400,000. */
      endMs: number;
    }
  | {
      /** Adjust audio gain; FFmpeg audio/AVI only. */
      type: 'volume';
      /** Integer gain in decibels, −96 to 24. */
      gainDb: number;
    }
  | {
      /** Change the audio sample rate; FFmpeg audio/AVI only. */
      type: 'resample';
      /** Target integer sample rate in hertz, 8,000–192,000. */
      sampleRateHz: number;
    }
  | {
      /** Set the number of output audio channels; FFmpeg audio/AVI only. */
      type: 'channels';
      /** Target channel count: 1 mono or 2 stereo. */
      count: 1 | 2;
    }
  | {
      /** Select an audio fade at the beginning or end; FFmpeg audio/AVI only. */
      type: 'fadeIn' | 'fadeOut';
      /** Fade duration in milliseconds, integer 1–86,400,000. */
      durationMs: number;
    }
  | {
      /** Change audio playback speed; FFmpeg audio/AVI only. */
      type: 'speed';
      /** Playback multiplier 0.5–2, rounded to thousandths on the wire. */
      factor: number;
    }
  | {
      /** Resize the image or video; not supported by native passthrough. */
      type: 'resize';
      /** Target width in pixels, integer 1–8,192; backend limits may be stricter. */
      width: number;
      /** Target height in pixels, integer 1–8,192; backend limits may be stricter. */
      height: number;
    }
  | {
      /** Crop image or video; native video uses displayed pixels before rotation. */
      type: 'crop';
      /** Crop width in pixels, integer 1–8,192; must fit the source. */
      width: number;
      /** Crop height in pixels, integer 1–8,192; must fit the source. */
      height: number;
      /** Horizontal offset from left, integer 0–65,535 pixels. */
      x: number;
      /** Vertical offset from top, integer 0–65,535 pixels. */
      y: number;
    }
  | {
      /** Rotate image or video clockwise; not native passthrough. */
      type: 'rotate';
      /** Clockwise rotation in degrees; only quarter-turns are supported. */
      degrees: 90 | 180 | 270;
    }
  | {
      /** Select a parameterless flip, grayscale conversion or audio removal; profile restrictions apply. */
      type: 'flipHorizontal' | 'flipVertical' | 'grayscale' | 'mute';
    }
  | {
      /** Extract one frame for an image output; may appear only once. */
      type: 'frameAt';
      /** Requested position in milliseconds, integer 0–86,400,000; source duration also limits it. */
      timeMs: number;
    }
  | {
      /** Set FFmpeg AVI output frame rate. */
      type: 'fps';
      /** Target integer frames per second, 1–120. */
      rate: number;
    };

/** Stable numeric bridge opcodes. Never renumber; native decoders use these values. */
export const OPCODE = {
  trim: 1,
  volume: 2,
  resample: 3,
  channels: 4,
  fadeIn: 5,
  fadeOut: 6,
  speed: 7,
  resize: 8,
  crop: 9,
  rotate: 10,
  flipHorizontal: 11,
  flipVertical: 12,
  grayscale: 13,
  frameAt: 14,
  fps: 15,
  mute: 16,
  bitrate: 17,
} as const;

type TOpcode = (typeof OPCODE)[keyof typeof OPCODE];

/** Edits permitted for restricted FFmpeg audio profiles. */
export const AUDIO_OPCODES = [
  OPCODE.trim,
  OPCODE.volume,
  OPCODE.resample,
  OPCODE.channels,
  OPCODE.fadeIn,
  OPCODE.fadeOut,
  OPCODE.speed,
] as const;

/** Edits permitted for FFmpeg image output. */
export const IMAGE_OPCODES = [
  OPCODE.resize,
  OPCODE.crop,
  OPCODE.rotate,
  OPCODE.flipHorizontal,
  OPCODE.flipVertical,
  OPCODE.grayscale,
  OPCODE.frameAt,
] as const;

/** Lossless AVI accepts audio and visual edits, but not frame extraction. */
export const AVI_OPCODES = [
  ...AUDIO_OPCODES,
  OPCODE.resize,
  OPCODE.crop,
  OPCODE.rotate,
  OPCODE.flipHorizontal,
  OPCODE.flipVertical,
  OPCODE.grayscale,
  OPCODE.fps,
  OPCODE.mute,
] as const;

/**
 * Validate an integer operand before serialization.
 * @param value - Candidate numeric operand; must be a safe integer.
 * @param min - Inclusive minimum accepted by the protocol.
 * @param max - Inclusive maximum accepted by the protocol.
 */
function boundedInteger(value: number, min: number, max: number): number {
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw Error('Edit parameter outside supported range');
  return value;
}

/**
 * Serialize a single instruction after validating its exact keys and operands.
 * Each result starts with the opcode followed by its fixed-order numeric operands.
 *
 * @param edit - One discriminated edit; exact keys and operand ranges are validated.
 */
function encodeInstruction(edit: Edit): [TOpcode, ...number[]] {
  if (!edit || typeof edit !== 'object') throw Error('Invalid edit');

  switch (edit.type) {
    case 'trim':
      assertExactKeys(edit, ['type', 'startMs', 'endMs']);
      return [
        OPCODE.trim,
        boundedInteger(edit.startMs, 0, 86399999),
        boundedInteger(edit.endMs, edit.startMs + 1, 86400000),
      ];
    case 'volume':
      assertExactKeys(edit, ['type', 'gainDb']);
      return [OPCODE.volume, boundedInteger(edit.gainDb, -96, 24)];
    case 'resample':
      assertExactKeys(edit, ['type', 'sampleRateHz']);
      return [OPCODE.resample, boundedInteger(edit.sampleRateHz, 8000, 192000)];
    case 'channels':
      assertExactKeys(edit, ['type', 'count']);
      return [OPCODE.channels, boundedInteger(edit.count, 1, 2)];
    case 'fadeIn':
    case 'fadeOut':
      assertExactKeys(edit, ['type', 'durationMs']);
      return [OPCODE[edit.type], boundedInteger(edit.durationMs, 1, 86400000)];
    case 'speed':
      assertExactKeys(edit, ['type', 'factor']);
      if (!Number.isFinite(edit.factor) || edit.factor < 0.5 || edit.factor > 2)
        throw Error('Invalid speed');
      // Fractional speed travels as integer thousandths.
      return [
        OPCODE.speed,
        boundedInteger(Math.round(edit.factor * 1000), 500, 2000),
      ];
    case 'resize':
      assertExactKeys(edit, ['type', 'width', 'height']);
      return [
        OPCODE.resize,
        boundedInteger(edit.width, 1, 8192),
        boundedInteger(edit.height, 1, 8192),
      ];
    case 'crop':
      assertExactKeys(edit, ['type', 'width', 'height', 'x', 'y']);
      return [
        OPCODE.crop,
        boundedInteger(edit.width, 1, 8192),
        boundedInteger(edit.height, 1, 8192),
        boundedInteger(edit.x, 0, 65535),
        boundedInteger(edit.y, 0, 65535),
      ];
    case 'rotate':
      assertExactKeys(edit, ['type', 'degrees']);
      // Native code expects clockwise quarter-turns rather than degrees.
      return [
        OPCODE.rotate,
        boundedInteger(boundedInteger(edit.degrees, 90, 270) / 90, 1, 3),
      ];
    case 'flipHorizontal':
    case 'flipVertical':
    case 'grayscale':
    case 'mute':
      assertExactKeys(edit, ['type']);
      return [OPCODE[edit.type]];
    case 'frameAt':
      assertExactKeys(edit, ['type', 'timeMs']);
      return [OPCODE.frameAt, boundedInteger(edit.timeMs, 0, 86400000)];
    case 'fps':
      assertExactKeys(edit, ['type', 'rate']);
      return [OPCODE.fps, boundedInteger(edit.rate, 1, 120)];
    default: {
      const _unhandledEdit: never = edit;
      throw Error('Unknown edit');
    }
  }
}

/**
 * Enforce the profile's allowlist and duplicate policy, then concatenate the
 * validated instructions in caller order. Frame extraction never repeats.
 *
 * @param edits - Ordered edit list; inputs are not mutated.
 * @param allowedOpcodes - Profile-specific allowlist; unsupported instructions throw.
 * @param allowRepeatedEdits - Whether duplicate opcodes are permitted; frameAt never repeats.
 */
export function encodeEdits(
  edits: readonly Edit[],
  allowedOpcodes: readonly TOpcode[],
  allowRepeatedEdits: boolean
): number[] {
  const seen = new Set<TOpcode>();
  const values: number[] = [];
  for (const edit of edits) {
    const instruction = encodeInstruction(edit);
    const opcode = instruction[0];
    if (!allowedOpcodes.includes(opcode))
      throw Error('Edit incompatible with profile');
    if (seen.has(opcode)) {
      if (opcode === OPCODE.frameAt)
        throw Error('Only one frame time is permitted');
      if (!allowRepeatedEdits) throw Error('Duplicate native edit');
    }
    seen.add(opcode);
    values.push(...instruction);
  }
  return values;
}
