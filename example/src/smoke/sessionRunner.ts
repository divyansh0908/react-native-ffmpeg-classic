import type { transform } from 'react-native-media-forge';

type TSession = ReturnType<typeof transform>;

/** Sequential smoke-test runner; owns the currently executing native session. */
export type TSessionRunner = {
  /** True until stop is called; used to suppress stale UI updates. */
  isActive(): boolean;
  /**
   * Run one session at a time; concurrent calls are not supported.
   * @param start - Factory that starts one native job; invoked only when active.
   * @param failureMessage - Context used when native execution returns a nonzero code.
   */
  run(start: () => TSession, failureMessage: string): Promise<void>;
  /** Prevent new work and request cancellation of the currently owned session. */
  stop(): void;
};

/**
 * Keep cancellation and settlement out of individual demo scenarios.
 * After stop, no further jobs may start; a late result cannot revive the run.
 */
export function createSessionRunner(): TSessionRunner {
  let active = true;
  let current: TSession | undefined;

  return {
    isActive: () => active,
    /**
     * Own and await the current session.
     * @param start - Factory for a single native operation.
     * @param failureMessage - Scenario label included in a nonzero-result error.
     */
    async run(start, failureMessage) {
      if (!active) throw Error('Stopped');
      const session = start();
      current = session;
      try {
        const { returnCode } = await session.result;
        if (!active) throw Error('Stopped');
        if (returnCode !== 0)
          throw Error(failureMessage + ' with code ' + returnCode);
      } finally {
        current = undefined;
      }
    },
    stop() {
      active = false;
      current?.cancel();
    },
  };
}
