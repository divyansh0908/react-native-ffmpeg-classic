export type Profile =
  | "mp4"
  | "m4a"
  | "jpeg"
  | "wav-pcm16"
  | "flac"
  | "png"
  | "bmp"
  | "avi-ffv1";
export type Edit =
  | { type: "trim"; startMs: number; endMs: number }
  | { type: "volume"; gainDb: number }
  | { type: "resample"; sampleRateHz: number }
  | { type: "channels"; count: 1 | 2 }
  | { type: "fadeIn" | "fadeOut"; durationMs: number }
  | { type: "speed"; factor: number }
  | { type: "resize"; width: number; height: number }
  | { type: "crop"; width: number; height: number; x: number; y: number }
  | { type: "rotate"; degrees: 90 | 180 | 270 }
  | { type: "flipHorizontal" | "flipVertical" | "grayscale" | "mute" }
  | { type: "frameAt"; timeMs: number }
  | { type: "fps"; rate: number };
export type Request = {
  input: string;
  output: string;
  profile: Profile;
  edits?: readonly Edit[];
};

export function exact(value: unknown, keys: string[]) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !keys.includes(k))
  )
    throw Error("Unexpected media options");
}
export function localPath(value: string) {
  if (typeof value !== "string") throw Error("Expected local path");
  const path = /^file:\/\//i.test(value)
    ? decodeURIComponent(value.replace(/^file:\/\/(localhost)?/i, ""))
    : value;
  if (!path.startsWith("/") || path.includes("\0"))
    throw Error("Expected absolute local path");
  return path;
}
// Fixed numeric opcodes. Shared by both native modules.
export function encode(request: Request) {
  exact(request, ["input", "output", "profile", "edits"]);
  const { profile, edits = [] } = request;
  const input = localPath(request.input),
    output = localPath(request.output);
  const native = profile === "mp4" || profile === "m4a" || profile === "jpeg";
  const audio = profile === "wav-pcm16" || profile === "flac";
  const image = profile === "png" || profile === "bmp";
  if (!native && !audio && !image && profile !== "avi-ffv1")
    throw Error("Unsupported profile");
  if (input === output || !Array.isArray(edits) || edits.length > 32)
    throw Error("Invalid transform");
  const values = encodeEdits(edits, profile);
  return { input, output, profile, values, native };
}

function encodeEdits(edits: readonly Edit[], profile: Profile | "video") {
  const audio = profile === "wav-pcm16" || profile === "flac";
  const image = profile === "png" || profile === "bmp";
  const values: number[] = [];
  const seen = new Set<number>();
  const range = (n: number, min: number, max: number) => {
    if (!Number.isSafeInteger(n) || n < min || n > max)
      throw Error("Edit parameter outside supported range");
    return n;
  };
  for (const e of edits) {
    const op = (code: number, ...keys: string[]) => {
      exact(e, ["type", ...keys]);
      if (
        (profile === "video" && ![1, 8, 9, 10, 16].includes(code)) ||
        (profile === "mp4" && code !== 1 && code !== 16) ||
        (profile === "m4a" && code !== 1) ||
        (profile === "jpeg" && code !== 14) ||
        (audio && code >= 8) ||
        (image && code !== 14 && (code < 8 || code > 13)) ||
        (profile === "avi-ffv1" && code === 14)
      )
        throw Error("Edit incompatible with profile");
      if (["mp4", "m4a", "jpeg", "video"].includes(profile)) {
        if (seen.has(code)) throw Error("Duplicate native edit");
        seen.add(code);
      }
      values.push(code);
    };
    switch (e.type) {
      case "trim":
        op(1, "startMs", "endMs");
        values.push(
          range(e.startMs, 0, 86399999),
          range(e.endMs, e.startMs + 1, 86400000)
        );
        break;
      case "volume":
        op(2, "gainDb");
        values.push(range(e.gainDb, -96, 24));
        break;
      case "resample":
        op(3, "sampleRateHz");
        values.push(range(e.sampleRateHz, 8000, 192000));
        break;
      case "channels":
        op(4, "count");
        values.push(range(e.count, 1, 2));
        break;
      case "fadeIn":
      case "fadeOut":
        op(e.type === "fadeIn" ? 5 : 6, "durationMs");
        values.push(range(e.durationMs, 1, 86400000));
        break;
      case "speed":
        op(7, "factor");
        if (!Number.isFinite(e.factor) || e.factor < 0.5 || e.factor > 2)
          throw Error("Invalid speed");
        values.push(range(Math.round(e.factor * 1000), 500, 2000));
        break;
      case "resize":
      case "crop":
        op(
          e.type === "resize" ? 8 : 9,
          "width",
          "height",
          ...(e.type === "crop" ? ["x", "y"] : [])
        );
        values.push(range(e.width, 1, 8192), range(e.height, 1, 8192));
        if (e.type === "crop")
          values.push(range(e.x, 0, 65535), range(e.y, 0, 65535));
        break;
      case "rotate":
        op(10, "degrees");
        values.push(range(range(e.degrees, 90, 270) / 90, 1, 3));
        break;
      case "flipHorizontal":
        op(11);
        break;
      case "flipVertical":
        op(12);
        break;
      case "grayscale":
        op(13);
        break;
      case "frameAt":
        op(14, "timeMs");
        values.push(range(e.timeMs, 0, 86400000));
        break;
      case "fps":
        op(15, "rate");
        values.push(range(e.rate, 1, 120));
        break;
      case "mute":
        op(16);
        break;
      default:
        throw Error("Unknown edit");
    }
  }
  return values;
}

export type VideoEdit = Extract<
  Edit,
  { type: "trim" | "crop" | "rotate" | "resize" }
>;
const order = { trim: 0, crop: 1, rotate: 2, resize: 3 };

export function encodeVideo(
  edits: readonly VideoEdit[],
  mute: boolean,
  bitrate: number
) {
  if (typeof mute !== "boolean") throw Error("Invalid mute option");
  if (!Number.isSafeInteger(bitrate) || bitrate < 100000 || bitrate > 100000000)
    throw Error("Invalid video bitrate");
  const sorted = [...edits].sort((a, b) => order[a.type] - order[b.type]);
  const values = encodeEdits(sorted, "video");
  if (mute) values.push(16);
  values.push(17, bitrate);
  return values;
}
