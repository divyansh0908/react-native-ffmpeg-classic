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
/** Typed edit instructions. Times are milliseconds; sizes and offsets are pixels. */
export type Edit =
  | { type: 'trim'; startMs: number; endMs: number }
  | { type: 'volume'; gainDb: number }
  | { type: 'resample'; sampleRateHz: number }
  | { type: 'channels'; count: 1 | 2 }
  | { type: 'fadeIn' | 'fadeOut'; durationMs: number }
  | { type: 'speed'; factor: number }
  | { type: 'resize'; width: number; height: number }
  | { type: 'crop'; width: number; height: number; x: number; y: number }
  | { type: 'rotate'; degrees: 90 | 180 | 270 }
  | { type: 'flipHorizontal' | 'flipVertical' | 'grayscale' | 'mute' }
  | { type: 'frameAt'; timeMs: number }
  | { type: 'fps'; rate: number };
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

/** Reject arrays, non-objects and unknown enumerable option keys. */
export function exact(value: unknown, keys: readonly string[]) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some(k => !keys.includes(k))
  )
    throw Error('Unexpected media options');
}
/**
 * Normalize an absolute local path or file URI with an empty/localhost authority.
 * Reject remote authorities, URI queries/fragments, malformed escapes and NULs.
 * Raw absolute paths are not URL-decoded.
 */
export function localPath(value: string): string {
  if (typeof value !== 'string') throw Error('Expected local path');
  let path = value;
  if (/^file:\/\//i.test(value)) {
    const match = /^file:\/\/(?:localhost)?(\/[^?#]*)$/i.exec(value);
    if (!match) throw Error('Expected local file URI');
    path = decodeURIComponent(match[1]);
  }
  if (!path.startsWith('/') || path.includes('\0'))
    throw Error('Expected absolute local path');
  return path;
}

/** Validate optional event handlers before registering any native subscriptions. */
export function validateCallback(value: unknown, name: string): void {
  if (value !== undefined && typeof value !== 'function')
    throw Error('Expected a function for ' + name);
}

/**
 * Encode validated edits using the numeric bridge protocol in docs/CONTRIBUTING.md.
 * Keep the independent core and plugin encoders in sync; the contract test checks parity.
 * Native code validates this plan again before performing media operations.
 */
export function encode(request: Request) {
  exact(request, ['input', 'output', 'profile', 'edits']);
  const { profile, edits = [] } = request;
  const input = localPath(request.input);
  const output = localPath(request.output);
  const native = profile === 'mp4' || profile === 'm4a' || profile === 'jpeg';
  const audio = profile === 'wav-pcm16' || profile === 'flac';
  const image = profile === 'png' || profile === 'bmp';
  if (!native && !audio && !image && profile !== 'avi-ffv1')
    throw Error('Unsupported profile');
  if (input === output || !Array.isArray(edits) || edits.length > 32)
    throw Error('Invalid transform');
  const values = encodeEdits(edits, profile);
  return { input, output, profile, values, native };
}

/** Encode only the edits permitted by the output profile; native edits cannot repeat. */
function encodeEdits(edits: readonly Edit[], profile: Profile | 'video') {
  const audio = profile === 'wav-pcm16' || profile === 'flac';
  const image = profile === 'png' || profile === 'bmp';
  const values: number[] = [];
  const seen = new Set<number>();
  let hasFrameTime = false;
  // The bridge uses numbers; require bounded integers before emitting operands.
  const range = (n: number, min: number, max: number) => {
    if (!Number.isSafeInteger(n) || n < min || n > max)
      throw Error('Edit parameter outside supported range');
    return n;
  };
  for (const edit of edits) {
    if (!edit || typeof edit !== 'object') throw Error('Invalid edit');
    const op = (code: number, ...keys: string[]) => {
      exact(edit, ['type', ...keys]);
      if (
        (profile === 'video' && ![1, 8, 9, 10, 16].includes(code)) ||
        (profile === 'mp4' && code !== 1 && code !== 16) ||
        (profile === 'm4a' && code !== 1) ||
        (profile === 'jpeg' && code !== 14) ||
        (audio && code >= 8) ||
        (image && code !== 14 && (code < 8 || code > 13)) ||
        (profile === 'avi-ffv1' && code === 14)
      )
        throw Error('Edit incompatible with profile');
      if (['mp4', 'm4a', 'jpeg', 'video'].includes(profile)) {
        if (seen.has(code)) throw Error('Duplicate native edit');
        seen.add(code);
      }
      values.push(code);
    };
    switch (edit.type) {
      case 'trim':
        op(1, 'startMs', 'endMs');
        values.push(
          range(edit.startMs, 0, 86399999),
          range(edit.endMs, edit.startMs + 1, 86400000)
        );
        break;
      case 'volume':
        op(2, 'gainDb');
        values.push(range(edit.gainDb, -96, 24));
        break;
      case 'resample':
        op(3, 'sampleRateHz');
        values.push(range(edit.sampleRateHz, 8000, 192000));
        break;
      case 'channels':
        op(4, 'count');
        values.push(range(edit.count, 1, 2));
        break;
      case 'fadeIn':
      case 'fadeOut':
        op(edit.type === 'fadeIn' ? 5 : 6, 'durationMs');
        values.push(range(edit.durationMs, 1, 86400000));
        break;
      // Encode fractional speed as integer thousandths to keep the wire format uniform.
      case 'speed':
        op(7, 'factor');
        if (
          !Number.isFinite(edit.factor) ||
          edit.factor < 0.5 ||
          edit.factor > 2
        )
          throw Error('Invalid speed');
        values.push(range(Math.round(edit.factor * 1000), 500, 2000));
        break;
      case 'resize':
      case 'crop':
        op(
          edit.type === 'resize' ? 8 : 9,
          'width',
          'height',
          ...(edit.type === 'crop' ? ['x', 'y'] : [])
        );
        values.push(range(edit.width, 1, 8192), range(edit.height, 1, 8192));
        if (edit.type === 'crop')
          values.push(range(edit.x, 0, 65535), range(edit.y, 0, 65535));
        break;
      // Native consumers expect clockwise quarter-turns, not degrees.
      case 'rotate':
        op(10, 'degrees');
        values.push(range(range(edit.degrees, 90, 270) / 90, 1, 3));
        break;
      case 'flipHorizontal':
        op(11);
        break;
      case 'flipVertical':
        op(12);
        break;
      case 'grayscale':
        op(13);
        break;
      case 'frameAt':
        if (hasFrameTime) throw Error('Only one frame time is permitted');
        hasFrameTime = true;
        op(14, 'timeMs');
        values.push(range(edit.timeMs, 0, 86400000));
        break;
      case 'fps':
        op(15, 'rate');
        values.push(range(edit.rate, 1, 120));
        break;
      case 'mute':
        op(16);
        break;
      default: {
        // The compile-time check also retains rejection of untyped JS input.
        const _unhandledEdit: never = edit;
        throw Error('Unknown edit');
      }
    }
  }
  return values;
}

/** Edits supported by the native re-encoding pipeline. */
export type VideoEdit = Extract<
  Edit,
  { type: 'trim' | 'crop' | 'rotate' | 'resize' }
>;
// Apply geometry consistently even when the fluently chained calls are out of order.
const EDIT_ORDER = { trim: 0, crop: 1, rotate: 2, resize: 3 };

/** Canonical native video plan: ordered geometry, optional mute, then bitrate. */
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
  const values = encodeEdits(sorted, 'video');
  if (mute) values.push(16);
  values.push(17, bitrate);
  return values;
}
