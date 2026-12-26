import { pipeline, probe, video } from 'react-native-media-forge';
import type { TSessionRunner } from './sessionRunner';

/**
 * Re-encode a cropped, rotated and resized H.264/AAC clip using one immutable
 * pipeline. Verify display dimensions, codecs and duration (microseconds).
 *
 * @param runner - Sequential smoke runner; owns the operation until settlement.
 * @param input - Readable absolute path to the synthetic MP4 fixture.
 * @param output - Unused local destination for this scenario; output format must match the scenario.
 */
export async function encodeClip(
  runner: TSessionRunner,
  input: string,
  output: string
): Promise<void> {
  await runner.run(
    () =>
      pipeline(input)
        .trim(0, 1200)
        .crop({ width: 128, height: 96, x: 16, y: 12 })
        .rotate(90)
        .resize(192, 256)
        .compress({ bitrate: 400000 })
        .export(output),
    'Encode failed'
  );

  const info = await probe(output);
  const picture = info.streams.find(stream => stream.type === 'video');
  if (!picture) throw Error('Missing encoded video track');

  // Some devices store rotation as metadata instead of rotating the pixels.
  const swapsDimensions = Math.abs(picture.rotation ?? 0) % 180 === 90;
  const displayWidth = swapsDimensions ? picture.height : picture.width;
  const displayHeight = swapsDimensions ? picture.width : picture.height;
  const hasAudio = info.streams.some(stream => stream.codec === 'aac');
  if (
    picture.codec !== 'h264' ||
    displayWidth !== 192 ||
    displayHeight !== 256 ||
    !hasAudio ||
    !info.durationUs ||
    info.durationUs < 750_000 ||
    info.durationUs > 1_650_000
  )
    throw Error('Unexpected encoded tracks ' + JSON.stringify(info));
}

/**
 * Join two copies of the two-second input and verify a silent H.264 output.
 *
 * @param runner - Sequential smoke runner; owns the operation until settlement.
 * @param input - Readable absolute path to the synthetic MP4 fixture.
 * @param output - Unused local destination for this scenario; output format must match the scenario.
 */
export async function mergeClips(
  runner: TSessionRunner,
  input: string,
  output: string
): Promise<void> {
  await runner.run(
    () => video.merge([input, input], output, { mute: true }),
    'Merge failed'
  );

  const info = await probe(output);
  if (
    !info.durationUs ||
    info.durationUs < 3_500_000 ||
    info.durationUs > 4_600_000 ||
    info.streams.some(stream => stream.type === 'audio') ||
    !info.streams.some(stream => stream.codec === 'h264')
  )
    throw Error('Unexpected merge output ' + JSON.stringify(info));
}
