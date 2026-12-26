import { background } from './background';
import { cancellation } from './cancellation';
import { concurrency } from './concurrency';
import { failures } from './failures';
import type { Files } from './fixtures';

type TReliabilityOptions = {
  /** Absolute path to the synthetic WAV fixture. */
  fixture: string;
  /** True when FFmpeg is linked; controls plugin-only scenarios. */
  hasPlugin: boolean;
  /** Returns false after screen cleanup; stops later scenarios and reporting, not in-flight batches. */
  isActive: () => boolean;
  /** Callback receiving human-readable status text; invoked as scenarios progress. */
  onStatus: (message: string) => void;
  /** Unique absolute output prefix for this run; generated files must not exist. */
  prefix: string;
  /** Absolute path to the synthetic MP4 fixture. */
  video: string;
};

/**
 * Run the device-only reliability scenarios after startup succeeds.
 * Each scenario owns its sessions (some deliberately run concurrently).
 * Log markers and output filenames are consumed by the Android CI harness.
 *
 * @param options - Scenario inputs and callbacks documented on the options type.
 */
export async function runReliability({
  fixture,
  hasPlugin,
  isActive,
  onStatus,
  prefix,
  video,
}: TReliabilityOptions): Promise<void> {
  const directory = video.slice(0, video.lastIndexOf('/') + 1);
  const files: Files = {
    video,
    wav: fixture,
    corrupt: directory + 'corrupt.mp4',
    truncated: directory + 'truncated.mp4',
    prefix,
  };
  const steps: Array<[string, () => Promise<unknown>]> = [
    ['concurrency', () => concurrency(files)],
    ['cancellation', () => cancellation(files)],
    ['failures', () => failures(files, hasPlugin)],
    ['background', () => background(files, console.log)],
  ];

  for (const [name, step] of steps) {
    if (!isActive()) return;
    onStatus('Reliability: ' + name + '…');
    try {
      const result = await step();
      if (!isActive()) return;
      console.log('RNFF_RELIABILITY ' + name + ' ' + JSON.stringify(result));
    } catch (error) {
      if (!isActive()) return;
      console.log('RNFF_RELIABILITY_ERROR ' + name + ': ' + String(error));
      onStatus('Reliability ' + name + ' failed: ' + String(error));
      return;
    }
  }

  if (!isActive()) return;
  console.log('RNFF_RELIABILITY_OK');
  onStatus('Reliability checks passed.');
}
