import { useEffect, useState } from 'react';
import { runReliability } from '../reliability/runReliability';
import { reportEngineSuccess } from './report';
import { runSmokeTest } from './runSmokeTest';
import { createSessionRunner } from './sessionRunner';

type TSmokeOptions = {
  /** Absolute path to the synthetic WAV fixture. */
  fixture: string;
  /** True when FFmpeg is linked; controls plugin-only scenarios. */
  hasPlugin: boolean;
  /** True to run device reliability scenarios after smoke success. */
  reliability: boolean;
  /** Absolute path to the synthetic MP4 fixture. */
  video: string;
};

const INITIAL_MESSAGE = 'Inspecting the sample recording…';
const SUCCESS_MESSAGE =
  'H.264 encode, crop, rotation, resize, merge, trim, mute, AAC extraction and JPEG export passed.';

/**
 * Own the startup test's view state and lifetime. Native smoke sessions are
 * cancelled when inputs change or the screen unmounts; stopped runs cannot
 * update the screen or report completion.
 *
 * @param options - Scenario inputs and callbacks documented on the options type.
 */
export function useSmokeTest({
  fixture,
  hasPlugin,
  reliability,
  video,
}: TSmokeOptions) {
  const [message, setMessage] = useState(INITIAL_MESSAGE);
  const [preview, setPreview] = useState('');

  useEffect(() => {
    const runner = createSessionRunner();
    const prefix = fixture + '.' + Date.now();
    setMessage(INITIAL_MESSAGE);
    setPreview('');

    /**
     * Report status only for the current mounted run.
     * @param status - New UI status text; ignored after the runner stops.
     */
    function reportStatus(status: string) {
      if (runner.isActive()) setMessage(status);
    }

    async function run() {
      await runSmokeTest({
        fixture,
        hasPlugin,
        onPreview: setPreview,
        onStatus: reportStatus,
        prefix,
        runner,
        video,
      });
      if (!runner.isActive()) return;
      reportEngineSuccess(hasPlugin);
      reportStatus(
        SUCCESS_MESSAGE + (hasPlugin ? ' FLAC export also passed.' : '')
      );

      if (reliability) {
        await runReliability({
          fixture,
          hasPlugin,
          isActive: runner.isActive,
          onStatus: reportStatus,
          prefix,
          video,
        });
      }
    }

    run().catch(error => {
      if (!runner.isActive()) return;
      reportStatus(String(error));
      console.log('RNFF_ENGINE_ERROR ' + String(error));
    });

    return () => runner.stop();
  }, [fixture, hasPlugin, reliability, video]);

  return { message, preview };
}
