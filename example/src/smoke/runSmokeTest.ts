import {
  convertAudio,
  extractSoundtrack,
  extractThumbnail,
  trimAndMute,
  verifySource,
} from './passthrough';
import { encodeClip, mergeClips } from './videoExport';
import type { TSessionRunner } from './sessionRunner';

type TSmokeTestOptions = {
  /** Absolute path to the synthetic WAV fixture. */
  fixture: string;
  /** True when FFmpeg is linked; controls plugin-only scenarios. */
  hasPlugin: boolean;
  /** Callback receiving a local JPEG file URI after extraction completes. */
  onPreview: (uri: string) => void;
  /** Callback receiving human-readable status text; invoked as scenarios progress. */
  onStatus: (message: string) => void;
  /** Unique absolute output prefix for this run; generated files must not exist. */
  prefix: string;
  /** Sequential session owner; prevents new jobs after cleanup. */
  runner: TSessionRunner;
  /** Absolute path to the synthetic MP4 fixture. */
  video: string;
};

/**
 * Run the startup media scenarios in order; each scenario owns its requests
 * and assertions. The output prefix must be unique for this launch.
 *
 * @param options - Scenario inputs and callbacks documented on the options type.
 */
export async function runSmokeTest({
  fixture,
  hasPlugin,
  onPreview,
  onStatus,
  prefix,
  runner,
  video,
}: TSmokeTestOptions): Promise<void> {
  await verifySource(video);
  await trimAndMute(runner, video, prefix + '.mp4');
  await extractSoundtrack(runner, video, prefix + '.m4a');

  const thumbnail = prefix + '.jpg';
  await extractThumbnail(runner, video, thumbnail);
  if (!runner.isActive()) return;
  onPreview('file://' + thumbnail);

  onStatus('Encoding a cropped and rotated H.264 clip…');
  await encodeClip(runner, video, prefix + '.encoded.mp4');
  if (!runner.isActive()) return;

  onStatus('Joining two clips…');
  await mergeClips(runner, video, prefix + '.joined.mp4');
  if (hasPlugin) await convertAudio(runner, fixture, prefix + '.flac');
}
