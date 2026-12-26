import {
  AUDIO_OPCODES,
  AVI_OPCODES,
  IMAGE_OPCODES,
  encodeEdits,
  type Edit,
} from './editProtocol';
import { assertExactKeys, normalizeLocalPath } from './validation';

export type { Edit };
/** Supported FFmpeg output profiles; the profile selects the container and codecs. */
export type Profile = 'wav-pcm16' | 'flac' | 'png' | 'bmp' | 'avi-ffv1';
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

const PROFILE_OPCODES = {
  'wav-pcm16': AUDIO_OPCODES,
  flac: AUDIO_OPCODES,
  png: IMAGE_OPCODES,
  bmp: IMAGE_OPCODES,
  'avi-ffv1': AVI_OPCODES,
} as const;

/**
 * Validate an FFmpeg-only request and serialize its allowlisted edit plan.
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

  const values = encodeEdits(edits, PROFILE_OPCODES[profile], true);
  return { input, output, profile, values };
}
