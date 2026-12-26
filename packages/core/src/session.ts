import type { CodegenTypes } from 'react-native';
import type { ProgressEvent, Spec } from './NativeMediaForge';

/** Diagnostic message from a plugin-backed session. */
export type LogEvent = {
  /** Identifier of the plugin-backed core session that emitted this message. */
  sessionId: number;
  /** Numeric FFmpeg log severity; lower values indicate more severe messages. */
  level: number;
  /** Diagnostic text; not a stable machine-readable format. */
  message: string;
};
/** Optional callbacks scoped to the session that registered them. */
export type Options = {
  /** FFmpeg diagnostic messages; native-only exports do not emit these. */
  onLog?: (event: LogEvent) => void;
  /** Best-effort progress updates; frequency and fields vary by backend. */
  onProgress?: (event: ProgressEvent) => void;
};

type TSessionBackend = Pick<Spec, 'cancel' | 'onProgress'>;
type TLogSource = {
  /** Optional backend's native log emitter; subscriptions belong to the session. */
  readonly onLog: CodegenTypes.EventEmitter<LogEvent>;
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

// Core sessions always use positive IDs, even when routed to the plugin.
let nextId = 0;
const CANCELLED_RETURN_CODE = 255;

/**
 * Allocate a session, capture callbacks and subscribe before native dispatch.
 * Only the supplied log source can emit diagnostics. Subscriptions belong to
 * this session and are released on resolution, rejection or a synchronous error.
 *
 * @param backend - Native module that owns progress events and cancellation for this job.
 * @param options - Optional session callbacks; omitted callbacks register no listeners.
 * @param run - Dispatch callback receiving the allocated session ID and returning the native status promise.
 * @param logSource - Plugin diagnostic emitter, omitted for native-only operations.
 * @returns The job handle; subscriptions are released before its result settles.
 * @throws If listener registration or native dispatch fails synchronously.
 */
export function startSession(
  backend: TSessionBackend,
  options: Options,
  run: (id: number) => Promise<number>,
  logSource?: TLogSource
): TSession {
  const id = ++nextId;
  const { onLog, onProgress } = options;
  const subscriptions: Array<{
    /** Detach the native event listener; called during session cleanup. */
    remove(): void;
  }> = [];
  const cleanup = () => {
    for (const subscription of subscriptions) subscription.remove();
  };

  try {
    if (logSource && onLog) {
      subscriptions.push(
        logSource.onLog(event => {
          if (event.sessionId === id) onLog(event);
        })
      );
    }
    if (onProgress) {
      subscriptions.push(
        backend.onProgress(event => {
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
    return { id, cancel: () => backend.cancel(id), result };
  } catch (error) {
    cleanup();
    throw error;
  }
}
