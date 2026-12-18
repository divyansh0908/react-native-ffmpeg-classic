import NativeFFmpegClassic from './NativeFFmpegClassic';

export type BuildInfo = {
  ffmpegVersion: string;
  license: string;
  configuration: string;
  avutilVersion: string;
};

export function getBuildInfo(): BuildInfo {
  return JSON.parse(NativeFFmpegClassic.getBuildInfo()) as BuildInfo;
}
