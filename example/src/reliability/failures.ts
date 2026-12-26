import {
  pipeline,
  probe,
  transform,
  video as videoApi,
} from 'react-native-media-forge';
import { check, canProbeOutput, type Files } from './fixtures';

type TSession = ReturnType<typeof transform>;
type TFailureCase = {
  /** Scenario label used for CI reporting. */
  name: string;
  /** Destination path passed to the failing operation. */
  output: string;
  /** Starts the intentionally invalid job using the supplied destination. */
  start: (output: string) => TSession;
  /** True if the destination already exists and must remain intact; defaults to false. */
  existingOutput?: boolean;
};

// An existing destination must remain intact. For a new destination, a failed
// request must not leave probeable media (CI also checks the actual filesystem).
/**
 * Verify the job fails without leaving probeable new output.
 * @param testCase - Descriptor of the invalid request and destination ownership.
 */
async function runFailureCase(testCase: TFailureCase) {
  let how: string;
  try {
    const { returnCode } = await testCase.start(testCase.output).result;
    how = returnCode === 0 ? 'succeeded' : 'returned ' + returnCode;
  } catch (error) {
    how = 'rejected: ' + String(error).slice(0, 160);
  }
  const leftOutput = testCase.existingOutput
    ? false
    : await canProbeOutput(testCase.output);
  check(how !== 'succeeded', testCase.name + ' succeeded');
  check(!leftOutput, testCase.name + ' left an output file');
  return { how, leftOutput };
}

/**
 * Exercise invalid media and existing outputs without overwriting the fixture.
 *
 * @param files - Synthetic input paths and fresh output prefix; see Files.
 * @param hasPlugin - True if the plugin is linked; adds plugin failure cases.
 */
export async function failures(files: Files, hasPlugin: boolean) {
  const { video, wav, corrupt, truncated, prefix } = files;
  /**
   * Derive a scenario-specific output path; does not create the file.
   * @param suffix - Unique filename suffix including the media extension.
   */
  const outputPath = (suffix: string) => prefix + '.f.' + suffix;

  // Prepare an existing destination and a video-only recording.
  const taken = outputPath('taken.m4a');
  const audio = transform({ input: video, output: taken, profile: 'm4a' });
  check((await audio.result).returnCode === 0, 'setup audio');
  const silent = outputPath('silent.mp4');
  const muted = transform({
    input: video,
    output: silent,
    profile: 'mp4',
    edits: [{ type: 'mute' }],
  });
  check((await muted.result).returnCode === 0, 'setup silent clip');

  // Keep the output suffixes stable: the device CI script checks those paths.
  const cases: TFailureCase[] = [
    {
      name: 'existing output (copy)',
      output: taken,
      existingOutput: true,
      start: output => transform({ input: video, output, profile: 'mp4' }),
    },
    {
      name: 'existing output (encode)',
      output: taken,
      existingOutput: true,
      start: output =>
        pipeline(video).compress({ preset: 'small' }).export(output),
    },
    {
      name: 'missing input',
      output: outputPath('a.mp4'),
      start: output =>
        transform({ input: prefix + '.absent.mp4', output, profile: 'mp4' }),
    },
    {
      name: 'corrupt input (copy)',
      output: outputPath('b.mp4'),
      start: output => transform({ input: corrupt, output, profile: 'mp4' }),
    },
    {
      name: 'corrupt input (encode)',
      output: outputPath('c.mp4'),
      start: output =>
        pipeline(corrupt).compress({ preset: 'small' }).export(output),
    },
    {
      name: 'truncated input (copy)',
      output: outputPath('d.mp4'),
      start: output => transform({ input: truncated, output, profile: 'mp4' }),
    },
    {
      name: 'truncated input (encode)',
      output: outputPath('e.mp4'),
      start: output =>
        pipeline(truncated).compress({ preset: 'small' }).export(output),
    },
    {
      name: 'no audio track (m4a)',
      output: outputPath('f.m4a'),
      start: output => transform({ input: silent, output, profile: 'm4a' }),
    },
    {
      name: 'WAV into the mp4 profile',
      output: outputPath('g.mp4'),
      start: output => transform({ input: wav, output, profile: 'mp4' }),
    },
    {
      name: 'merge with and without audio',
      output: outputPath('h.mp4'),
      start: output => videoApi.merge([video, silent], output),
    },
  ];
  if (hasPlugin) {
    cases.push({
      name: 'corrupt input (plugin flac)',
      output: outputPath('i.flac'),
      start: output => transform({ input: corrupt, output, profile: 'flac' }),
    });
  }

  const results: Record<
    string,
    {
      /** Observed rejection or native return code, formatted for CI. */
      how: string;
      /** Whether a failed job left probeable new media; false for existing destinations. */
      leftOutput: boolean;
    }
  > = {};
  for (const testCase of cases) {
    results[testCase.name] = await runFailureCase(testCase);
  }

  const existing = await probe(taken);
  check(
    existing.streams.every(stream => stream.type === 'audio'),
    'existing output was changed'
  );
  return results;
}
