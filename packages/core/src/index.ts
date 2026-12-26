import { isFFmpegAvailable } from './backend';
import { capabilities, getBuildInfo, probe, setLogLevel } from './metadata';
import { extractAudio, thumbnail, transform } from './transform';
import { pipeline, video } from './video';

export type { ProgressEvent } from './NativeMediaForge';
export type { Edit, Profile, Request } from './edits';
export type { BuildInfo, LibraryInfo, ProbeInfo } from './metadata';
export type { LogEvent, Options } from './session';
export type {
  CompressionOptions,
  CropRect,
  VideoOptions,
  VideoPreset,
} from './video';

export { isFFmpegAvailable, capabilities, getBuildInfo, probe, setLogLevel };
export { extractAudio, thumbnail, transform, pipeline, video };
export { videoPresets } from './video';

/** Default namespace for media operations and backend discovery. */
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
