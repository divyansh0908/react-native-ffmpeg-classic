import { capabilities, getBuildInfo, probe, setLogLevel } from './metadata';
import { extractAudio, thumbnail, transform } from './transform';

export type { LogEvent, ProgressEvent } from './NativeFFmpegClassic';
export type { Edit, Profile, Request } from './edits';
export type { BuildInfo, LibraryInfo, ProbeInfo } from './metadata';
export type { Options } from './session';

export { capabilities, getBuildInfo, probe, setLogLevel };
export { extractAudio, thumbnail, transform };

/** Default namespace for media operations and backend discovery. */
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
