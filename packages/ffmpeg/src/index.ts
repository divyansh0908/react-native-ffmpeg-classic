import NativeFFmpegClassic from "./NativeFFmpegClassic";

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
    "avutil" | "swresample" | "swscale" | "avcodec" | "avformat" | "avfilter",
    LibraryInfo
  >;
  /** "<kind>:<name>" (kind: decoder, encoder, muxer, demuxer or filter) -> present */
  components: Record<string, boolean>;
};

export function getBuildInfo(): BuildInfo {
  return JSON.parse(NativeFFmpegClassic.getBuildInfo()) as BuildInfo;
}

import type { LogEvent, ProgressEvent } from "./NativeFFmpegClassic";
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

import { encode, localPath, type Request } from "./edits";
export type { Edit, Profile, Request } from "./edits";
export function transform(request: Request, options: Options = {}) {
  const { input, output, profile, values } = encode(request);
  // Direct plugin calls use negative IDs so core sessions cannot collide.
  const id = --nextId;
  const subscriptions: Array<{ remove(): void }> = [];
  const cleanup = () => {
    for (const subscription of subscriptions) subscription.remove();
  };
  try {
    if (options.onLog)
      subscriptions.push(
        NativeFFmpegClassic.onLog((event) => {
          if (event.sessionId === id) options.onLog?.(event);
        })
      );
    if (options.onProgress)
      subscriptions.push(
        NativeFFmpegClassic.onProgress((event) => {
          if (event.sessionId === id) options.onProgress?.(event);
        })
      );
    const result = NativeFFmpegClassic.transform(
      id,
      input,
      output,
      profile,
      values
    )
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

export function extractAudio(input: string, output: string, options?: Options) {
  return transform({ input, output, profile: "wav-pcm16" }, options);
}
export function thumbnail(
  input: string,
  output: string,
  timeMs = 0,
  options?: Options
) {
  return transform(
    { input, output, profile: "png", edits: [{ type: "frameAt", timeMs }] },
    options
  );
}
export function capabilities() {
  return getBuildInfo().components;
}
export const Media = {
  transform,
  extractAudio,
  thumbnail,
  probe,
  setLogLevel,
  getBuildInfo,
  capabilities,
};
export default Media;
