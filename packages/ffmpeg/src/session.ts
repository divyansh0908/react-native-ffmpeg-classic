import NativeFFmpegClassic, {
  type LogEvent,
  type ProgressEvent,
} from './NativeFFmpegClassic';

/** Optional callbacks scoped to the session that registered them. */
export type Options = {
  /** FFmpeg diagnostic messages for this direct plugin session. */
  onLog?: (event: LogEvent) => void;
  /** Best-effort progress updates; frequency and fields vary by backend. */
  onProgress?: (event: ProgressEvent) => void;
};

/** Result of a settled native media operation. */
type TSessionResult = {
  /** Native status: 0 success, 255 cancellation, other values failure. */
  returnCode: number;
  /** True only when native execution reports cancellation (code 255). */
  cancelled: boolean;
};

/** Handle for a single native operation. */
type TSession = {
  /** Session identifier used for progress routing and cancellation. */
  id: number;
  /** Request cooperative cancellation; completion may win the race. */
  cancel(): void;
  /** Settles after execution and listener cleanup; native errors may reject. */
  result: Promise<TSessionResult>;
};

// Direct plugin sessions use negative IDs so they cannot collide with core sessions.
let nextId = 0;
const CANCELLED_RETURN_CODE = 255;

/**
 * Subscribe before native dispatch, filter events by session ID and release
 * listeners on success, rejection or synchronous failure.
 *
 * @param options - Optional session callbacks; omitted callbacks register no listeners.
 * @param run - Dispatch callback receiving the allocated session ID and returning the native status promise.
 * @returns The job handle; subscriptions are released before its result settles.
 * @throws If listener registration or native dispatch fails synchronously.
 */
export function startSession(
  options: Options,
  run: (id: number) => Promise<number>
): TSession {
  const id = --nextId;
  const { onLog, onProgress } = options;
  const subscriptions: Array<{
    /** Detach the native event listener; called during session cleanup. */
    remove(): void;
  }> = [];
  const cleanup = () => {
    for (const subscription of subscriptions) subscription.remove();
  };

  try {
    if (onLog) {
      subscriptions.push(
        NativeFFmpegClassic.onLog(event => {
          if (event.sessionId === id) onLog(event);
        })
      );
    }
    if (onProgress) {
      subscriptions.push(
        NativeFFmpegClassic.onProgress(event => {
          if (event.sessionId === id) onProgress(event);
        })
      );
    }
    const result = run(id)
      .then(returnCode => ({
        returnCode,
        cancelled: returnCode === CANCELLED_RETURN_CODE,
      }))
      .finally(cleanup);
    return { id, cancel: () => NativeFFmpegClassic.cancel(id), result };
  } catch (error) {
    cleanup();
    throw error;
  }
}
