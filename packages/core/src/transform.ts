import NativeMediaForge from './NativeMediaForge';
import { requireFFmpeg } from './backend';
import { encode, type Request } from './edits';
import { startSession, type Options } from './session';
import { assertExactKeys, assertOptionalCallback } from './validation';

/**
 * Validate and start a typed media operation, returning its ID, cancel function
 * and result promise. Validation may throw synchronously; native errors reject
 * the promise. Return code 0 indicates success and 255 indicates cancellation.
 * Supply a new local output path; existing outputs are not overwritten.
 *
 * @param request - Local paths, output profile and up to 32 compatible edit instructions.
 * @param options - Optional session callbacks; omitted callbacks register no listeners.
 * @returns A session handle with ID, cooperative cancellation and a result promise.
 * @throws If validation fails, the backend is unavailable or dispatch throws synchronously.
 */
export function transform(request: Request, options: Options = {}) {
  assertExactKeys(options, ['onLog', 'onProgress']);
  assertOptionalCallback(options.onLog, 'onLog');
  assertOptionalCallback(options.onProgress, 'onProgress');
  const { input, output, profile, values, native } = encode(request);

  if (native) {
    return startSession(NativeMediaForge, options, id =>
      NativeMediaForge.transform(id, input, output, profile, values)
    );
  }

  const plugin = requireFFmpeg();
  return startSession(
    plugin,
    options,
    id => plugin.transform(id, input, output, profile, values),
    plugin
  );
}
/**
 * Copy an AAC audio track to a new M4A path without re-encoding; returns a session.
 *
 * @param input - Absolute local input path or local file URI; source must be readable and supported.
 * @param output - New absolute local output path or local file URI; must not exist or alias an input.
 * @param options - Optional session callbacks; omitted callbacks register no listeners.
 * @returns A session handle; await result for the native status.
 */
export function extractAudio(input: string, output: string, options?: Options) {
  return transform({ input, output, profile: 'm4a' }, options);
}
/**
 * Save a JPEG frame to a new local path; time is in milliseconds (default 0).
 *
 * @param input - Absolute local input path or local file URI; source must be readable and supported.
 * @param output - New absolute local output path or local file URI; must not exist or alias an input.
 * @param timeMs - Requested frame position in milliseconds; defaults to 0. Backend/source may limit precision.
 * @param options - Optional session callbacks; omitted callbacks register no listeners.
 * @returns A session handle; await result before reading the generated image.
 */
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
