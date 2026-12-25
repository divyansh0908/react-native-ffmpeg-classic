// On-device reliability checks, run only when the app is launched with the
// reliability flag (see scripts/ci/android-reliability-test.sh). Each check
// logs what happened, so expected failures are recorded as well as tested.
import {
  pipeline,
  probe,
  transform,
  video as videoApi,
  type Request,
  type ProgressEvent,
} from 'react-native-media-forge';

type TSession = ReturnType<typeof transform>;
type TProgress = Pick<ProgressEvent, 'sessionId' | 'outTimeUs'>;

/** Local synthetic fixtures and a fresh output prefix for device checks. */
export type Files = {
  corrupt: string;
  prefix: string;
  truncated: string;
  video: string;
  wav: string;
};

async function exists(path: string) {
  try {
    await probe(path);
    return true;
  } catch {
    return false;
  }
}

function check(condition: unknown, message: string) {
  if (!condition) throw Error(message);
}

// Starts a session and records its progress without trusting the library's
// own filtering: every event must name this session, and the duration is checked by the caller.
function track(start: (onProgress: (event: TProgress) => void) => TSession) {
  const seen: TProgress[] = [];
  const s = start(e => seen.push(e));
  return {
    session: s,
    seen,
    maxUs: () => seen.reduce((m, e) => Math.max(m, e.outTimeUs), 0),
    async settle() {
      const first = await s.result;
      const again = await s.result;
      check(first === again, 'result settled twice');
      check(
        seen.every(e => e.sessionId === s.id),
        'progress for another session'
      );
      return first;
    },
  };
}

// Outcome of a request that should fail: how it failed, and whether it left
// an output behind.
async function outcome(start: () => TSession, output: string) {
  let how: string;
  try {
    const { returnCode } = await start().result;
    how = returnCode === 0 ? 'succeeded' : 'returned ' + returnCode;
  } catch (error) {
    how = 'rejected: ' + String(error).slice(0, 160);
  }
  return { how, leftOutput: output ? await exists(output) : false };
}

/** Run independent exports and verify session IDs, progress bounds and results. */
export async function concurrency(files: Files) {
  const { video, prefix } = files;
  const out = (name: string) => prefix + '.c.' + name;
  const jobs = {
    copy600ms: track(onProgress =>
      transform(
        {
          input: video,
          output: out('trim.mp4'),
          profile: 'mp4',
          edits: [{ type: 'trim', startMs: 0, endMs: 600 }],
        },
        { onProgress }
      )
    ),
    audio2s: track(onProgress =>
      transform(
        { input: video, output: out('audio.m4a'), profile: 'm4a' },
        { onProgress }
      )
    ),
    encode1s: track(onProgress =>
      pipeline(video)
        .trim(0, 1000)
        .compress({ preset: 'small' })
        .export(out('encode.mp4'), { onProgress })
    ),
    merge4s: track(onProgress =>
      videoApi.merge([video, video], out('merge.mp4'), {
        mute: true,
        onProgress,
      })
    ),
  };
  const limits = {
    copy600ms: 700_000,
    audio2s: 2_300_000,
    encode1s: 1_300_000,
    merge4s: 4_600_000,
  };
  const results: Record<string, { events: number; maxUs: number }> = {};
  for (const [name, job] of Object.entries(jobs)) {
    const result = await job.settle();
    const limit = limits[name as keyof typeof limits];
    check(result.returnCode === 0, name + ' failed with ' + result.returnCode);
    check(job.maxUs() <= limit, name + ' reported ' + job.maxUs() + ' us');
    results[name] = { events: job.seen.length, maxUs: job.maxUs() };
  }
  check(jobs.merge4s.maxUs() > 3_000_000, 'merge never reported its length');
  const ids = Object.values(jobs).map(job => job.session.id);
  check(new Set(ids).size === ids.length, 'session ids repeated');
  return results;
}

/** Request cancellation before and during work and verify subsequent jobs still run. */
export async function cancellation(files: Files) {
  const { video, prefix } = files;
  const long = [video, video, video, video];
  const runs: string[] = [];
  for (let i = 0; i < 5; i++) {
    const output = prefix + '.cancel' + i + '.mp4';
    let cancelAt = -1;
    const session = videoApi.merge(long, output, {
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
    check(!(await exists(output)), 'cancel ' + i + ' left ' + output);
    runs.push(cancelAt < 0 ? 'before progress' : 'at ' + cancelAt + ' us');
  }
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
      check(!(await exists(path)), 'cancelled copy left ' + path);
    else check(copied[i].returnCode === 0, 'copy ' + i + ' failed');
  }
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
  return {
    merges: runs,
    immediateCopies: copied.map(r => (r.cancelled ? 'cancelled' : 'finished')),
  };
}

/** Exercise invalid media and existing outputs without overwriting the fixture. */
export async function failures(files: Files, plugin: boolean) {
  const { video, wav, corrupt, truncated, prefix } = files;
  const out = (name: string) => prefix + '.f.' + name;
  const copy = (input: string, output: string, profile: Request['profile']) =>
    transform({ input, output, profile });
  // Prepare an existing destination and a video-only recording.
  const taken = out('taken.m4a');
  check((await copy(video, taken, 'm4a').result).returnCode === 0, 'setup');
  const silent = out('silent.mp4');
  check(
    (
      await transform({
        input: video,
        output: silent,
        profile: 'mp4',
        edits: [{ type: 'mute' }],
      }).result
    ).returnCode === 0,
    'setup'
  );
  const cases: Record<
    string,
    () => Promise<{ how: string; leftOutput: boolean }>
  > = {
    // The destination exists, so only its contents are checked (below).
    'existing output (copy)': () =>
      outcome(() => copy(video, taken, 'mp4'), ''),
    'existing output (encode)': () =>
      outcome(
        () => pipeline(video).compress({ preset: 'small' }).export(taken),
        ''
      ),
    'missing input': () =>
      outcome(
        () => copy(prefix + '.absent.mp4', out('a.mp4'), 'mp4'),
        out('a.mp4')
      ),
    'corrupt input (copy)': () =>
      outcome(() => copy(corrupt, out('b.mp4'), 'mp4'), out('b.mp4')),
    'corrupt input (encode)': () =>
      outcome(
        () =>
          pipeline(corrupt).compress({ preset: 'small' }).export(out('c.mp4')),
        out('c.mp4')
      ),
    'truncated input (copy)': () =>
      outcome(() => copy(truncated, out('d.mp4'), 'mp4'), out('d.mp4')),
    'truncated input (encode)': () =>
      outcome(
        () =>
          pipeline(truncated)
            .compress({ preset: 'small' })
            .export(out('e.mp4')),
        out('e.mp4')
      ),
    'no audio track (m4a)': () =>
      outcome(() => copy(silent, out('f.m4a'), 'm4a'), out('f.m4a')),
    'WAV into the mp4 profile': () =>
      outcome(() => copy(wav, out('g.mp4'), 'mp4'), out('g.mp4')),
    'merge with and without audio': () =>
      outcome(
        () => videoApi.merge([video, silent], out('h.mp4')),
        out('h.mp4')
      ),
  };
  if (plugin)
    cases['corrupt input (plugin flac)'] = () =>
      outcome(() => copy(corrupt, out('i.flac'), 'flac'), out('i.flac'));
  const results: Record<string, { how: string; leftOutput: boolean }> = {};
  for (const [name, run] of Object.entries(cases)) {
    let result;
    try {
      result = await run();
    } catch (error) {
      result = {
        how: 'threw: ' + String(error).slice(0, 160),
        leftOutput: false,
      };
    }
    results[name] = result;
    check(result.how !== 'succeeded', name + ' succeeded');
    check(!result.leftOutput, name + ' left an output file');
  }
  check(
    (await probe(taken)).streams.every(s => s.type === 'audio'),
    'existing output was changed'
  );
  return results;
}

/** Run a long export while the device harness backgrounds the app. */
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
