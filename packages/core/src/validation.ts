/**
 * Reject arrays, non-objects and unknown enumerable option keys.
 *
 * @param value - Untrusted candidate object; arrays and null are rejected.
 * @param keys - Allowed enumerable own string keys; this check does not require every key to be present.
 */
export function assertExactKeys(value: unknown, keys: readonly string[]) {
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
 *
 * @param value - Absolute path or local file URI; remote authorities and malformed escapes are rejected.
 */
export function normalizeLocalPath(value: string): string {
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

/**
 * Validate optional event handlers before registering any native subscriptions.
 *
 * @param value - Callback candidate; undefined is allowed, all other non-functions are rejected.
 * @param name - Option name included in the validation error.
 */
export function assertOptionalCallback(value: unknown, name: string): void {
  if (value !== undefined && typeof value !== 'function')
    throw Error('Expected a function for ' + name);
}

/**
 * Check that the log level fits the native signed 32-bit integer.
 *
 * @param level - Candidate signed 32-bit integer; fractional or out-of-range values are rejected.
 */
export function assertLogLevel(level: number): void {
  if (!Number.isInteger(level) || level < -2147483648 || level > 2147483647)
    throw Error('Expected an integer FFmpeg log level');
}
