import { TurboModuleRegistry, type CodegenTypes } from "react-native";
import NativeMediaForge, {
  type ProgressEvent,
  type Spec,
} from "./NativeMediaForge";
import {
  encode,
  encodeVideo,
  exact,
  localPath,
  type VideoEdit,
  type Request,
} from "./edits";

export type { ProgressEvent };
export type LogEvent = { sessionId: number; level: number; message: string };

function lookupFFmpeg() {
  return TurboModuleRegistry.get<
    Spec & {
      getBuildInfo(): string;
      setLogLevel(level: number): void;
      readonly onLog: CodegenTypes.EventEmitter<LogEvent>;
    }
  >("NativeFFmpegClassic");
}

export function isFFmpegAvailable(): boolean {
  return lookupFFmpeg() != null;
}

function requireFFmpeg() {
  const plugin = lookupFFmpeg();
  if (!plugin)
    throw Error("Install react-native-media-forge-ffmpeg and rebuild the app");
  return plugin;
}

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
  return JSON.parse(requireFFmpeg().getBuildInfo()) as BuildInfo;
}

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

export type { Edit, Profile, Request } from "./edits";
export function transform(request: Request, options: Options = {}) {
  const { input, output, profile, values, native } = encode(request);
  const plugin = native ? null : requireFFmpeg();
  return startSession(plugin, options, (backend, id) =>
    backend.transform(id, input, output, profile, values)
  );
}

function startSession(
  plugin: ReturnType<typeof lookupFFmpeg>,
  options: Options,
  run: (backend: Spec, id: number) => Promise<number>
) {
  const backend = plugin ?? NativeMediaForge;
  const id = ++nextId;
  const subscriptions: Array<{ remove(): void }> = [];
  const cleanup = () => {
    for (const subscription of subscriptions) subscription.remove();
  };
  try {
    if (plugin && options.onLog)
      subscriptions.push(
        plugin.onLog((event) => {
          if (event.sessionId === id) options.onLog?.(event);
        })
      );
    if (options.onProgress)
      subscriptions.push(
        backend.onProgress((event) => {
          if (event.sessionId === id) options.onProgress?.(event);
        })
      );
    const result = run(backend, id)
      .then((returnCode) => ({ returnCode, cancelled: returnCode === 255 }))
      .finally(cleanup);
    return { id, cancel: () => backend.cancel(id), result };
  } catch (error) {
    cleanup();
    throw error;
  }
}

export async function probe(
  path: string,
  engine: "native" | "ffmpeg" = "native"
): Promise<ProbeInfo> {
  const module = engine === "ffmpeg" ? requireFFmpeg() : NativeMediaForge;
  return JSON.parse(await module.probe(localPath(path)));
}
export function setLogLevel(level: number) {
  requireFFmpeg().setLogLevel(level);
}

export function extractAudio(input: string, output: string, options?: Options) {
  return transform({ input, output, profile: "m4a" }, options);
}
export function thumbnail(
  input: string,
  output: string,
  timeMs = 0,
  options?: Options
) {
  return transform(
    { input, output, profile: "jpeg", edits: [{ type: "frameAt", timeMs }] },
    options
  );
}
export function capabilities() {
  return {
    native: ["mp4", "m4a", "jpeg"],
    ffmpeg: isFFmpegAvailable()
      ? ["flac", "wav-pcm16", "png", "bmp", "avi-ffv1"]
      : [],
  };
}
export const videoPresets = Object.freeze({
  small: 1_000_000,
  balanced: 3_000_000,
  high: 6_000_000,
});
export type VideoPreset = keyof typeof videoPresets;
export type CompressionOptions =
  | { preset?: VideoPreset; bitrate?: never }
  | { bitrate: number; preset?: never };
export type VideoOptions = Pick<Options, "onProgress"> & { mute?: boolean };
export type CropRect = Omit<Extract<VideoEdit, { type: "crop" }>, "type">;
type Rotation = 90 | 180 | 270;

function compressionRate({ preset, bitrate }: CompressionOptions) {
  if (preset === undefined)
    return bitrate === undefined ? videoPresets.balanced : bitrate;
  if (
    bitrate !== undefined ||
    typeof preset !== "string" ||
    !Object.prototype.hasOwnProperty.call(videoPresets, preset)
  )
    throw Error("Invalid compression preset or conflicting bitrate");
  return videoPresets[preset];
}

function exportVideo(
  inputs: readonly string[],
  output: string,
  edits: readonly VideoEdit[],
  options: VideoOptions = {},
  bitrate: number = videoPresets.balanced
) {
  exact(options, ["mute", "onProgress"]);
  if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > 16)
    throw Error("Expected 1 to 16 video inputs");
  const paths = Array.from(inputs, localPath);
  const destination = localPath(output);
  if (paths.includes(destination)) throw Error("Cannot overwrite an input");
  if (paths.length > 1 && edits.some((e) => e.type === "trim"))
    throw Error("Trim requires a single input");
  const { mute = false } = options;
  const values = encodeVideo(edits, mute, bitrate);
  return startSession(null, options, (backend, id) =>
    backend.exportVideo(id, paths, destination, values)
  );
}

function buildPipeline(
  input: string,
  edits: readonly VideoEdit[],
  bitrate?: number
) {
  function add(edit: VideoEdit) {
    if (edits.some((e) => e.type === edit.type))
      throw Error("Duplicate video edit");
    return buildPipeline(input, [...edits, edit], bitrate);
  }
  return {
    trim(startMs: number, endMs: number) {
      return add({ type: "trim", startMs, endMs });
    },
    /** Coordinates in display pixels before rotation and resizing. */
    crop(rect: CropRect) {
      exact(rect, ["width", "height", "x", "y"]);
      return add({ ...rect, type: "crop" });
    },
    rotate(degrees: Rotation) {
      return add({ type: "rotate", degrees });
    },
    resize(width: number, height: number) {
      return add({ type: "resize", width, height });
    },
    compress(options: CompressionOptions = {}) {
      if (bitrate !== undefined) throw Error("Duplicate compression");
      exact(options, ["preset", "bitrate"]);
      return buildPipeline(input, edits, compressionRate(options));
    },
    export(output: string, options?: VideoOptions) {
      return exportVideo([input], output, edits, options, bitrate);
    },
  };
}

/** Edits run in trim, crop, rotate, resize order regardless of call order. */
export function pipeline(input: string) {
  return buildPipeline(input, []);
}

export const video = {
  presets: videoPresets,
  compress(
    input: string,
    output: string,
    options: CompressionOptions & VideoOptions = {}
  ) {
    exact(options, ["preset", "bitrate", "mute", "onProgress"]);
    const { mute, onProgress, ...compression } = options;
    return pipeline(input)
      .compress(compression)
      .export(output, { mute, onProgress });
  },
  trim(
    input: string,
    output: string,
    startMs: number,
    endMs: number,
    options?: VideoOptions
  ) {
    return pipeline(input).trim(startMs, endMs).export(output, options);
  },
  crop(input: string, output: string, rect: CropRect, options?: VideoOptions) {
    return pipeline(input).crop(rect).export(output, options);
  },
  rotate(
    input: string,
    output: string,
    degrees: Rotation,
    options?: VideoOptions
  ) {
    return pipeline(input).rotate(degrees).export(output, options);
  },
  resize(
    input: string,
    output: string,
    width: number,
    height: number,
    options?: VideoOptions
  ) {
    return pipeline(input).resize(width, height).export(output, options);
  },
  merge(inputs: readonly string[], output: string, options?: VideoOptions) {
    return exportVideo(inputs, output, [], options);
  },
};
export const Media = {
  video,
  pipeline,
  transform,
  extractAudio,
  thumbnail,
  probe,
  setLogLevel,
  getBuildInfo,
  capabilities,
  isFFmpegAvailable,
};
export default Media;
