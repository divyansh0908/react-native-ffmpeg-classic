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
