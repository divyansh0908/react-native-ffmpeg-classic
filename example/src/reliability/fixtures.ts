import { probe } from 'react-native-media-forge';

/** Local synthetic fixtures and a fresh output prefix for device checks. */
export type Files = {
  /** Absolute path to intentionally corrupt MP4 media. */
  corrupt: string;
  /** Unique absolute output prefix for one reliability run. */
  prefix: string;
  /** Absolute path to intentionally truncated MP4 media. */
  truncated: string;
  /** Absolute path to the valid synthetic two-second MP4. */
  video: string;
  /** Absolute path to the valid synthetic WAV fixture. */
  wav: string;
};

/**
 * Report whether a local media output can be probed.
 *
 * @param path - Candidate local output path; false can also mean a corrupt or unreadable file.
 */
export async function canProbeOutput(path: string) {
  try {
    await probe(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Fail a reliability scenario with the assertion message consumed by CI.
 *
 * @param condition - Assertion value; falsy values fail the scenario.
 * @param message - Failure context included in the thrown error and CI log.
 */
export function check(condition: unknown, message: string) {
  if (!condition) throw Error(message);
}
