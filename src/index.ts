import NativeFFmpegClassic from './NativeFFmpegClassic';

export type LibraryInfo = {
  /** major.minor.micro, e.g. "62.28.100" */
  version: string;
  /** e.g. "LGPL version 2.1 or later" */
  license: string;
};

export type BuildInfo = {
  ffmpegVersion: string;
  license: string;
  configuration: string;
  avutilVersion: string;
  libraries: Record<
    'avutil' | 'swresample' | 'swscale' | 'avcodec' | 'avformat' | 'avfilter',
    LibraryInfo
  >;
  /** "<kind>:<name>" (kind: decoder, encoder, muxer, demuxer or filter) -> present */
  components: Record<string, boolean>;
};

export function getBuildInfo(): BuildInfo {
  return JSON.parse(NativeFFmpegClassic.getBuildInfo()) as BuildInfo;
}

import type { LogEvent, ProgressEvent } from './NativeFFmpegClassic';
export type { LogEvent, ProgressEvent };
export type ProbeInfo = {
  format: string;
  durationUs: number | null;
  streams: Array<{
    index: number;
    type: string;
    codec: string;
    width: number;
    height: number;
    sampleRate: number;
    channels: number;
    rotation: number | null;
  }>;
};
export type Options = {
  onLog?: (event: LogEvent) => void;
  onProgress?: (event: ProgressEvent) => void;
};
let nextId = 0;

function localPath(value: string) {
  if (value.includes('\0')) throw new Error('NUL in FFmpeg argument');
  if (/^(ph|content):\/\//i.test(value))
    throw new Error('Export this asset to a local file first');
  if (!/^file:\/\//i.test(value)) return value;
  const path = decodeURIComponent(value.replace(/^file:\/\/(localhost)?/i, ''));
  if (!path.startsWith('/') || path.includes('\0'))
    throw new Error('Invalid local file URL');
  return path;
}

export function execute(args: readonly string[], options: Options = {}) {
  const values = args.map(localPath);
  const id = ++nextId;
  const logs =
    options.onLog &&
    NativeFFmpegClassic.onLog((event) => {
      if (event.sessionId === id) options.onLog?.(event);
    });
  const progress =
    options.onProgress &&
    NativeFFmpegClassic.onProgress((event) => {
      if (event.sessionId === id) options.onProgress?.(event);
    });
  const cleanup = () => {
    logs?.remove();
    progress?.remove();
  };
  try {
    const result = NativeFFmpegClassic.execute(id, values)
      .then((returnCode) => ({ returnCode, cancelled: returnCode === 255 }))
      .finally(cleanup);
    return { id, cancel: () => NativeFFmpegClassic.cancel(id), result };
  } catch (error) {
    cleanup();
    throw error;
  }
}

export async function probe(path: string): Promise<ProbeInfo> {
  return JSON.parse(await NativeFFmpegClassic.probe(localPath(path)));
}
export function setLogLevel(level: number) {
  NativeFFmpegClassic.setLogLevel(level);
}

/** Tokenize quotes and escapes without invoking a shell. */
export function parseCommand(command: string): string[] {
  const args: string[] = [];
  let quote = '',
    token = '',
    started = false,
    escaped = false;
  for (const ch of command) {
    if (escaped) {
      token += ch;
      escaped = false;
    } else if (ch === '\\' && quote !== "'") escaped = true;
    else if (quote) {
      if (ch === quote) quote = '';
      else token += ch;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (/\s/.test(ch)) {
      if (started) args.push(token);
      token = '';
      started = false;
      continue;
    } else token += ch;
    started = true;
  }
  if (quote || escaped) throw new Error('Unclosed quote or dangling escape');
  if (started) args.push(token);
  return args;
}
export const FFmpeg = {
  execute,
  probe,
  setLogLevel,
  parseCommand,
  getBuildInfo,
};
export default FFmpeg;
