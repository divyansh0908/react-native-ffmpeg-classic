import { transform, video as videoApi } from 'react-native-media-forge';
import { check, canProbeOutput, type Files } from './fixtures';

// Exercise repeated cancellation both while queued and after progress starts.
/**
 * Run the named reliability scenario against the synthetic fixtures.
 * @param files - Synthetic input paths and fresh output prefix; see Files.
 */
async function cancelMerges(files: Files) {
  const { video, prefix } = files;
  const clips = [video, video, video, video];
  const runs: string[] = [];
  for (let i = 0; i < 5; i++) {
    const output = prefix + '.cancel' + i + '.mp4';
    let cancelAt = -1;
    const session = videoApi.merge(clips, output, {
      mute: true,
      onProgress: e => {
        if (cancelAt < 0 && e.outTimeUs > 0) {
          cancelAt = e.outTimeUs;
          session.cancel();
          session.cancel();
        }
      },
    });
    // Cancel early when no progress arrives first.
    const timer = setTimeout(() => session.cancel(), i % 2 ? 50 : 1500);
    const result = await session.result.finally(() => clearTimeout(timer));
    check(
      result.cancelled && result.returnCode === 255,
      'cancel ' + i + ' returned ' + JSON.stringify(result)
    );
    check(!(await canProbeOutput(output)), 'cancel ' + i + ' left ' + output);
    runs.push(cancelAt < 0 ? 'before progress' : 'at ' + cancelAt + ' us');
  }
  return runs;
}

// Short native copies can complete before cancellation is delivered.
/**
 * Run the named reliability scenario against the synthetic fixtures.
 * @param files - Synthetic input paths and fresh output prefix; see Files.
 */
async function cancelCopies(files: Files) {
  const { video, prefix } = files;
  const copies = [0, 1, 2].map(i =>
    transform({
      input: video,
      output: prefix + '.cancelcopy' + i + '.mp4',
      profile: 'mp4',
    })
  );
  copies.forEach(copy => copy.cancel());
  const copied = await Promise.all(copies.map(copy => copy.result));
  // A copy of a short file may finish before the cancel lands. Either way
  // it must settle, and a cancelled copy must leave no file.
  for (let i = 0; i < copies.length; i++) {
    const path = prefix + '.cancelcopy' + i + '.mp4';
    if (copied[i].cancelled)
      check(!(await canProbeOutput(path)), 'cancelled copy left ' + path);
    else check(copied[i].returnCode === 0, 'copy ' + i + ' failed');
  }
  return copied.map(result => (result.cancelled ? 'cancelled' : 'finished'));
}

// Cancelled jobs must not poison later requests; cancellation after completion is harmless.
/**
 * Run the named reliability scenario against the synthetic fixtures.
 * @param files - Synthetic input paths and fresh output prefix; see Files.
 */
async function verifyRecovery(files: Files) {
  const { video, prefix } = files;
  const after = transform({
    input: video,
    output: prefix + '.aftercancel.mp4',
    profile: 'mp4',
  });
  after.cancel();
  const late = transform({
    input: video,
    output: prefix + '.late.m4a',
    profile: 'm4a',
  });
  check((await late.result).returnCode === 0, 'export after cancels failed');
  late.cancel();
  await after.result;
}

/**
 * Request cancellation before and during work and verify subsequent jobs still run.
 *
 * @param files - Synthetic input paths and fresh output prefix; see Files.
 */
export async function cancellation(files: Files) {
  const merges = await cancelMerges(files);
  const immediateCopies = await cancelCopies(files);
  await verifyRecovery(files);
  return { merges, immediateCopies };
}
