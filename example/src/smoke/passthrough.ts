import { probe, transform, type ProbeInfo } from 'react-native-media-forge';
import type { TSessionRunner } from './sessionRunner';

/**
 * Check whether the probed container has a requested stream kind.
 * @param info - Container metadata returned by probe.
 * @param type - Stream kind to search for, audio or video.
 */
function hasTrack(info: ProbeInfo, type: 'audio' | 'video'): boolean {
  return info.streams.some(stream => stream.type === type);
}

/**
 * The synthetic source recording must contain both audio and video.
 *
 * @param input - Local synthetic MP4 path; must contain audio and video.
 */
export async function verifySource(input: string): Promise<void> {
  const info = await probe(input);
  if (!hasTrack(info, 'audio') || !hasTrack(info, 'video'))
    throw Error('Missing input tracks');
}

/**
 * Copy the first second of video without audio; passthrough trim is keyframe-based.
 *
 * @param runner - Sequential smoke runner; owns the operation until settlement.
 * @param input - Readable absolute path to the synthetic MP4 fixture.
 * @param output - Unused local destination for this scenario; output format must match the scenario.
 */
export async function trimAndMute(
  runner: TSessionRunner,
  input: string,
  output: string
): Promise<void> {
  await runner.run(
    () =>
      transform({
        input,
        output,
        profile: 'mp4',
        edits: [{ type: 'trim', startMs: 0, endMs: 1000 }, { type: 'mute' }],
      }),
    'mp4 failed'
  );

  const clip = await probe(output);
  if (
    hasTrack(clip, 'audio') ||
    !hasTrack(clip, 'video') ||
    !clip.durationUs ||
    clip.durationUs > 1_500_000
  )
    throw Error('Unexpected trimmed video');
}

/**
 * Copy the existing AAC audio track into M4A and confirm no video track remains.
 *
 * @param runner - Sequential smoke runner; owns the operation until settlement.
 * @param input - Readable absolute path to the synthetic MP4 fixture.
 * @param output - Unused local destination for this scenario; output format must match the scenario.
 */
export async function extractSoundtrack(
  runner: TSessionRunner,
  input: string,
  output: string
): Promise<void> {
  await runner.run(
    () => transform({ input, output, profile: 'm4a' }),
    'm4a failed'
  );
  const audio = await probe(output);
  if (!hasTrack(audio, 'audio') || hasTrack(audio, 'video'))
    throw Error('Unexpected audio extraction');
}

/**
 * Save a JPEG preview at 400 milliseconds from the synthetic recording.
 *
 * @param runner - Sequential smoke runner; owns the operation until settlement.
 * @param input - Readable absolute path to the synthetic MP4 fixture.
 * @param output - Unused local destination for this scenario; output format must match the scenario.
 */
export async function extractThumbnail(
  runner: TSessionRunner,
  input: string,
  output: string
): Promise<void> {
  await runner.run(
    () =>
      transform({
        input,
        output,
        profile: 'jpeg',
        edits: [{ type: 'frameAt', timeMs: 400 }],
      }),
    'jpeg failed'
  );
}

/**
 * Exercise the optional FFmpeg backend by converting WAV to 16 kHz FLAC.
 *
 * @param runner - Sequential smoke runner; owns the operation until settlement.
 * @param input - Readable absolute path to the synthetic WAV fixture.
 * @param output - Unused local destination for this scenario; output format must match the scenario.
 */
export async function convertAudio(
  runner: TSessionRunner,
  input: string,
  output: string
): Promise<void> {
  await runner.run(
    () =>
      transform({
        input,
        output,
        profile: 'flac',
        edits: [{ type: 'resample', sampleRateHz: 16000 }],
      }),
    'flac failed'
  );
}
