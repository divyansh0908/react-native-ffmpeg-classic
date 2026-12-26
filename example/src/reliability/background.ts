import { probe, video as videoApi } from 'react-native-media-forge';
import { check, type Files } from './fixtures';

/**
 * Run a long export while the device harness backgrounds the app.
 *
 * @param files - Synthetic input paths and fresh output prefix; see Files.
 * @param log - Callback receiving CI synchronization markers; used to signal the background harness.
 */
export async function background(files: Files, log: (line: string) => void) {
  const { video, prefix } = files;
  const output = prefix + '.background.mp4';
  const clips = Array.from({ length: 8 }, () => video);
  const started = Date.now();
  const session = videoApi.merge(clips, output, { mute: true });
  log('RNFF_BACKGROUND_STARTED');
  const result = await session.result;
  check(
    result.returnCode === 0,
    'background export returned ' + result.returnCode
  );
  const info = await probe(output);
  check((info.durationUs ?? 0) > 14_000_000, 'background export too short');
  return { ms: Date.now() - started, durationUs: info.durationUs };
}
