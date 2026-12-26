import {
  pipeline,
  transform,
  video as videoApi,
  type ProgressEvent,
} from 'react-native-media-forge';
import { check, type Files } from './fixtures';

type TSession = ReturnType<typeof transform>;
type TProgress = Pick<ProgressEvent, 'sessionId' | 'outTimeUs'>;

type TConcurrentJob = {
  /** Unique scenario name used in CI results and assertion messages. */
  name: string;
  /** Maximum permitted reported progress time, in microseconds. */
  maxDurationUs: number;
  /** Starts one native session with the supplied progress callback; event contains session ID and output time. */
  start: (onProgress: (event: TProgress) => void) => TSession;
};

// Subscribe as each job starts. Keep the received IDs so we can verify that
// independent sessions did not send progress to one another.
/**
 * Capture the progress emitted by a single concurrent native session.
 * @param job - Scenario descriptor with a start callback and progress limit.
 */
function startTrackedJob(job: TConcurrentJob) {
  const events: TProgress[] = [];
  const session = job.start(event => events.push(event));
  return { job, session, events };
}

/**
 * Start independent exports before awaiting any result; verify each session's progress and return code.
 *
 * @param files - Synthetic input paths and fresh output prefix; see Files.
 */
export async function concurrency(files: Files) {
  const { video, prefix } = files;
  /**
   * Derive a scenario-specific output path; does not create the file.
   * @param suffix - Unique filename suffix including the media extension.
   */
  const outputPath = (suffix: string) => prefix + '.c.' + suffix;

  const jobs: TConcurrentJob[] = [
    {
      name: 'copy600ms',
      maxDurationUs: 700_000,
      start: onProgress =>
        transform(
          {
            input: video,
            output: outputPath('trim.mp4'),
            profile: 'mp4',
            edits: [{ type: 'trim', startMs: 0, endMs: 600 }],
          },
          { onProgress }
        ),
    },
    {
      name: 'audio2s',
      maxDurationUs: 2_300_000,
      start: onProgress =>
        transform(
          {
            input: video,
            output: outputPath('audio.m4a'),
            profile: 'm4a',
          },
          { onProgress }
        ),
    },
    {
      name: 'encode1s',
      maxDurationUs: 1_300_000,
      start: onProgress =>
        pipeline(video)
          .trim(0, 1000)
          .compress({ preset: 'small' })
          .export(outputPath('encode.mp4'), { onProgress }),
    },
    {
      name: 'merge4s',
      maxDurationUs: 4_600_000,
      start: onProgress =>
        videoApi.merge([video, video], outputPath('merge.mp4'), {
          mute: true,
          onProgress,
        }),
    },
  ];

  const runningJobs = jobs.map(startTrackedJob);
  const results: Record<
    string,
    {
      /** Number of progress callbacks captured for this job. */
      events: number;
      /** Highest processed output time reported, in microseconds. */
      maxUs: number;
    }
  > = {};
  for (const { job, session, events } of runningJobs) {
    const result = await session.result;
    check(result === (await session.result), 'result settled twice');
    check(
      events.every(event => event.sessionId === session.id),
      'progress for another session'
    );

    const maxUs = events.reduce(
      (max, event) => Math.max(max, event.outTimeUs),
      0
    );
    check(
      result.returnCode === 0,
      job.name + ' failed with ' + result.returnCode
    );
    check(maxUs <= job.maxDurationUs, job.name + ' reported ' + maxUs + ' us');
    results[job.name] = { events: events.length, maxUs };
  }

  check(results.merge4s.maxUs > 3_000_000, 'merge never reported its length');
  const ids = runningJobs.map(({ session }) => session.id);
  check(new Set(ids).size === ids.length, 'session ids repeated');
  return results;
}
