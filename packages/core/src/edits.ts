import {
  AUDIO_OPCODES,
  AVI_OPCODES,
  IMAGE_OPCODES,
  OPCODE,
  encodeEdits,
  type Edit,
} from './editProtocol';
import { assertExactKeys, normalizeLocalPath } from './validation';

export type { Edit };
/** Supported output profiles; the profile selects the container and codecs. */
export type Profile =
  | 'mp4'
  | 'm4a'
  | 'jpeg'
  | 'wav-pcm16'
  | 'flac'
  | 'png'
  | 'bmp'
  | 'avi-ffv1';
/** Local input and new output paths, with up to 32 typed edit instructions. */
export type Request = {
  /** Absolute input path or local file URI. */
  input: string;
  /** New absolute destination path or local file URI. */
  output: string;
  /** Selects the output format and codecs. */
  profile: Profile;
  /** Typed edits applied before export; defaults to an empty list. */
  edits?: readonly Edit[];
};

const NATIVE_PROFILES = ['mp4', 'm4a', 'jpeg'] as const;
const PROFILE_OPCODES = {
  mp4: [OPCODE.trim, OPCODE.mute],
  m4a: [OPCODE.trim],
  jpeg: [OPCODE.frameAt],
  'wav-pcm16': AUDIO_OPCODES,
  flac: AUDIO_OPCODES,
  png: IMAGE_OPCODES,
  bmp: IMAGE_OPCODES,
  'avi-ffv1': AVI_OPCODES,
} as const;

/**
 * Identify whether the core native backend owns a profile.
 * @param profile - Output profile to test against the native engine allowlist.
 */
function isNativeProfile(profile: Profile): boolean {
  return NATIVE_PROFILES.some(nativeProfile => nativeProfile === profile);
}

/**
 * Validate a typed request and select the engine before native dispatch.
 *
 * @param request - Untrusted typed request; unknown keys, incompatible edits and nonlocal paths are rejected.
 * @returns Normalized paths, profile and numeric instructions for native dispatch.
 * @throws If paths, profile, instruction count or edits fail validation.
 */
export function encode(request: Request) {
  assertExactKeys(request, ['input', 'output', 'profile', 'edits']);
  const { profile, edits = [] } = request;
  const input = normalizeLocalPath(request.input);
  const output = normalizeLocalPath(request.output);
  if (
    typeof profile !== 'string' ||
    !Object.prototype.hasOwnProperty.call(PROFILE_OPCODES, profile)
  )
    throw Error('Unsupported profile');
  if (input === output || !Array.isArray(edits) || edits.length > 32)
    throw Error('Invalid transform');

  const native = isNativeProfile(profile);
  const values = encodeEdits(edits, PROFILE_OPCODES[profile], !native);
  return { input, output, profile, values, native };
}

/** Edits supported by the native re-encoding pipeline. */
export type VideoEdit = Extract<
  Edit,
  {
    /** Select only geometry edit discriminants supported by the native pipeline. */
    type: 'trim' | 'crop' | 'rotate' | 'resize';
  }
>;

const VIDEO_OPCODES = [
  OPCODE.trim,
  OPCODE.crop,
  OPCODE.rotate,
  OPCODE.resize,
  OPCODE.mute,
];
// Geometry always runs in display-space order, regardless of chain call order.
const EDIT_ORDER = { trim: 0, crop: 1, rotate: 2, resize: 3 };

/**
 * Canonical native video plan: ordered geometry, optional mute, then bitrate.
 *
 * @param edits - Native geometry edits; duplicates are rejected and order is canonicalized.
 * @param mute - True to remove audio; must be a boolean.
 * @param bitrate - Target integer bits per second, 100,000–100,000,000; not a size guarantee.
 */
export function encodeVideo(
  edits: readonly VideoEdit[],
  mute: boolean,
  bitrate: number
) {
  if (typeof mute !== 'boolean') throw Error('Invalid mute option');
  if (!Number.isSafeInteger(bitrate) || bitrate < 100000 || bitrate > 100000000)
    throw Error('Invalid video bitrate');

  const sorted = [...edits].sort(
    (a, b) => EDIT_ORDER[a.type] - EDIT_ORDER[b.type]
  );
  const values = encodeEdits(sorted, VIDEO_OPCODES, false);
  if (mute) values.push(OPCODE.mute);
  values.push(OPCODE.bitrate, bitrate);
  return values;
}
