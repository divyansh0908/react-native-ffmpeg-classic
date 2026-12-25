#import "MFVideoExport.h"
#include "MFVideoEdits.hpp"
#include "MFMP4.hpp"

// Check every format description, including tracks that change format.
static BOOL matchesCodec(AVAssetTrack *track, FourCharCode codec) {
  if (!track.formatDescriptions.count) return NO;
  for (id description in track.formatDescriptions) {
    if (CMFormatDescriptionGetMediaSubType((__bridge CMFormatDescriptionRef)description) != codec)
      return NO;
  }
  return YES;
}

// Owns a single validated AVFoundation video composition and export.
@implementation MFVideoExport {
  MFVideoEdits _edit;
}

// Convert Codegen numbers to the portable, bounded C++ edit parser.
- (BOOL)parseVideo:(NSArray *)values count:(NSUInteger)count {
  double numbers[16]; // Sum of the six instructions including operands.
  if (!values || values.count > 16) return NO;
  NSUInteger i = 0;
  for (id n in values) {
    if (![n isKindOfClass:NSNumber.class]) return NO;
    numbers[i++] = [n doubleValue];
  }
  return _edit.parse(numbers, i, count);
}

- (BOOL)configure:(AVMutableVideoComposition *)video source:(AVAssetTrack *)source
            layer:(AVMutableVideoCompositionLayerInstruction *)layer at:(CMTime)time {
  // Normalize the entire displayed frame before measuring the crop.
  CGAffineTransform t = source.preferredTransform;
  CGRect display = CGRectApplyAffineTransform((CGRect){CGPointZero, source.naturalSize}, t);
  CGRect crop = CGRectMake(0, 0, round(display.size.width), round(display.size.height));
  if (_edit.cropWidth) {
    CGRect requested = CGRectMake(_edit.x, _edit.y, _edit.cropWidth, _edit.cropHeight);
    if (!CGRectContainsRect(crop, requested)) return NO;
    crop = requested;
  }
  t.tx -= display.origin.x + crop.origin.x;
  t.ty -= display.origin.y + crop.origin.y;
  CGAffineTransform rotation = CGAffineTransformMakeRotation(_edit.turns * M_PI_2);
  CGRect rotated = CGRectApplyAffineTransform((CGRect){CGPointZero, crop.size}, rotation);
  t = CGAffineTransformConcat(t, rotation);
  t.tx -= rotated.origin.x;
  t.ty -= rotated.origin.y;
  CGSize size = CGSizeMake(round(rotated.size.width), round(rotated.size.height));
  if (!(size.width > 0 && size.height > 0)) return NO;
  // The render canvas clips the crop and stays constant across cuts.
  if (CMTimeCompare(time, kCMTimeZero) == 0)
    video.renderSize = _edit.width ? CGSizeMake(_edit.width, _edit.height) : size;
  CGSize canvas = video.renderSize;
  if (!(canvas.width <= 8192 && canvas.height <= 8192)) return NO;
  t = CGAffineTransformConcat(t, CGAffineTransformMakeScale(
      canvas.width / size.width, canvas.height / size.height));
  [layer setTransform:t atTime:time];
  return YES;
}

// Assemble the ordered timeline before configuring the reader and H.264/AAC writer.
- (BOOL)writeInputs:(NSArray<NSString *> *)inputs to:(NSURL *)url
           progress:(void (^)(double))progress error:(NSError **)error {
  AVMutableComposition *timeline = [AVMutableComposition composition];
  AVMutableCompositionTrack *picture = [timeline addMutableTrackWithMediaType:AVMediaTypeVideo
      preferredTrackID:kCMPersistentTrackID_Invalid];
  AVMutableCompositionTrack *sound = nil;
  AVMutableVideoComposition *video = [AVMutableVideoComposition videoComposition];
  NSMutableArray *instructions = [NSMutableArray array];
  CMTime cursor = kCMTimeZero;
  float fps = 0;
  for (NSString *path in inputs) {
    if (self.cancelled) return NO;
    FILE *file = fopen(path.fileSystemRepresentation, "rb");
    if (!file) return NO;
    bool mp4 = mf::mp4Header(file);
    fclose(file);
    if (!mp4) return NO;
    AVURLAsset *asset = [AVURLAsset URLAssetWithURL:[NSURL fileURLWithPath:path]
        options:@{AVURLAssetPreferPreciseDurationAndTimingKey: @YES}];
    NSArray<AVAssetTrack *> *videos = [asset tracksWithMediaType:AVMediaTypeVideo];
    NSArray<AVAssetTrack *> *audios = [asset tracksWithMediaType:AVMediaTypeAudio];
    if (!videos.count) return NO;
    for (AVAssetTrack *track in videos)
      if (!matchesCodec(track, kCMVideoCodecType_H264)) return NO;
    for (AVAssetTrack *track in audios)
      if (!matchesCodec(track, kAudioFormatMPEG4AAC)) return NO;
    AVAssetTrack *src = videos.firstObject;
    AVAssetTrack *audio = _edit.mute ? nil : audios.firstObject;
    if (!instructions.count && audio)
      sound = [timeline addMutableTrackWithMediaType:AVMediaTypeAudio
          preferredTrackID:kCMPersistentTrackID_Invalid];
    if ((audio != nil) != (sound != nil)) return NO;

    // Intersect trims with the actual track range and preserve audio offsets.
    CMTimeRange range = src.timeRange;
    if (_edit.end) {
      CMTimeRange trim = CMTimeRangeFromTimeToTime(CMTimeMake(_edit.start, 1000),
          CMTimeMake(_edit.end, 1000));
      range = CMTimeRangeGetIntersection(range, trim);
    }
    if (!CMTIME_IS_NUMERIC(range.duration) || CMTimeCompare(range.duration, kCMTimeZero) <= 0 ||
        ![picture insertTimeRange:range ofTrack:src atTime:cursor error:error]) return NO;
    if (audio) {
      CMTimeRange overlap = CMTimeRangeGetIntersection(range, audio.timeRange);
      if (!CMTIMERANGE_IS_VALID(overlap) || CMTIMERANGE_IS_EMPTY(overlap)) return NO;
      CMTime offset = CMTimeSubtract(overlap.start, range.start);
      if (![sound insertTimeRange:overlap ofTrack:audio atTime:CMTimeAdd(cursor, offset)
          error:error]) return NO;
    }
    AVMutableVideoCompositionLayerInstruction *layer =
        [AVMutableVideoCompositionLayerInstruction videoCompositionLayerInstructionWithAssetTrack:picture];
    if (![self configure:video source:src layer:layer at:cursor]) return NO;
    AVMutableVideoCompositionInstruction *step =
        [AVMutableVideoCompositionInstruction videoCompositionInstruction];
    step.timeRange = CMTimeRangeMake(cursor, range.duration);
    step.layerInstructions = @[layer];
    [instructions addObject:step];
    cursor = CMTimeAdd(cursor, range.duration);
    if (src.nominalFrameRate > fps) fps = src.nominalFrameRate;
  }
  video.instructions = instructions;
  video.frameDuration = CMTimeMakeWithSeconds(fps > 0 ? 1.0 / fps : 1.0 / 30, 600000);
  self.durationUs = CMTimeGetSeconds(cursor) * 1e6;
  if (self.cancelled) return NO;

  // Decode the composition to pixel/audio samples; encode with explicit output settings.
  AVAssetReader *reader = [[AVAssetReader alloc] initWithAsset:timeline error:error];
  if (!reader) return NO;
  AVAssetWriter *writer = [[AVAssetWriter alloc] initWithURL:url fileType:AVFileTypeMPEG4 error:error];
  if (!writer) return NO;
  AVAssetReaderVideoCompositionOutput *frames =
      [AVAssetReaderVideoCompositionOutput assetReaderVideoCompositionOutputWithVideoTracks:@[picture]
          videoSettings:@{(__bridge NSString *)kCVPixelBufferPixelFormatTypeKey: @(kCVPixelFormatType_32BGRA)}];
  frames.videoComposition = video;
  NSDictionary *settings = @{
    AVVideoCodecKey: AVVideoCodecTypeH264,
    AVVideoWidthKey: @(video.renderSize.width),
    AVVideoHeightKey: @(video.renderSize.height),
    AVVideoCompressionPropertiesKey: @{AVVideoAverageBitRateKey: @(_edit.bitrate)}
  };
  if (![writer canApplyOutputSettings:settings forMediaType:AVMediaTypeVideo]) return NO;
  AVAssetWriterInput *encoder = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeVideo
      outputSettings:settings];
  if (![reader canAddOutput:frames] || ![writer canAddInput:encoder]) return NO;
  [reader addOutput:frames];
  [writer addInput:encoder];
  if (sound) {
    AVAssetReaderAudioMixOutput *samples = [AVAssetReaderAudioMixOutput
        assetReaderAudioMixOutputWithAudioTracks:@[sound] audioSettings:@{
          AVFormatIDKey: @(kAudioFormatLinearPCM), AVSampleRateKey: @48000,
          AVNumberOfChannelsKey: @2, AVLinearPCMBitDepthKey: @16,
          AVLinearPCMIsFloatKey: @NO, AVLinearPCMIsBigEndianKey: @NO,
          AVLinearPCMIsNonInterleaved: @NO
        }];
    AVAssetWriterInput *aac = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeAudio
        outputSettings:@{AVFormatIDKey: @(kAudioFormatMPEG4AAC), AVSampleRateKey: @48000,
          AVNumberOfChannelsKey: @2, AVEncoderBitRateKey: @128000}];
    if (![reader canAddOutput:samples] || ![writer canAddInput:aac]) return NO;
    [reader addOutput:samples];
    [writer addInput:aac];
  }
  if ([self pump:reader writer:writer end:cursor progress:progress]) return YES;
  *error = reader.error ?: writer.error;
  if (reader.status == AVAssetReaderStatusReading) [reader cancelReading];
  if (writer.status == AVAssetWriterStatusWriting) [writer cancelWriting];
  return NO;
}

// Interleave the two streams on the module's serial worker. Never wait for
// one encoder while the other can accept data.
- (BOOL)pump:(AVAssetReader *)reader writer:(AVAssetWriter *)writer end:(CMTime)end
    progress:(void (^)(double))progress {
  if (self.cancelled || ![reader startReading] || ![writer startWriting]) return NO;
  [writer startSessionAtSourceTime:kCMTimeZero];
  NSArray<AVAssetReaderOutput *> *sources = reader.outputs;
  // Match by media type independently of the order AVFoundation returns.
  NSMutableArray<AVAssetWriterInput *> *sinks = [NSMutableArray array];
  for (AVAssetReaderOutput *source in sources) {
    for (AVAssetWriterInput *sink in writer.inputs) {
      if ([source.mediaType isEqual:sink.mediaType]) [sinks addObject:sink];
    }
  }
  if (sinks.count != sources.count) return NO;
  NSMutableIndexSet *active = [NSMutableIndexSet indexSetWithIndexesInRange:
      NSMakeRange(0, sources.count)];
  double nextUs = 0;
  BOOL wroteVideo = NO;
  while (active.count) {
    if (self.cancelled || reader.status == AVAssetReaderStatusFailed ||
        writer.status != AVAssetWriterStatusWriting) return NO;
    BOOL advanced = NO;
    for (NSUInteger i = 0; i < sources.count; ++i) @autoreleasepool {
      if (![active containsIndex:i] || !sinks[i].readyForMoreMediaData) continue;
      advanced = YES;
      CMSampleBufferRef sample = [sources[i] copyNextSampleBuffer];
      if (!sample) {
        [sinks[i] markAsFinished];
        [active removeIndex:i];
        continue;
      }
      double us = CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(sample)) * 1e6;
      BOOL ok = [sinks[i] appendSampleBuffer:sample];
      CFRelease(sample);
      if (!ok) return NO;
      if (![sinks[i].mediaType isEqual:AVMediaTypeVideo]) continue;
      wroteVideo = YES;
      if (us >= nextUs) {
        progress(us);
        nextUs = us + 200000;
      }
    }
    if (!advanced) [NSThread sleepForTimeInterval:0.002];
  }
  if (!wroteVideo || self.cancelled || reader.status != AVAssetReaderStatusCompleted ||
      writer.status != AVAssetWriterStatusWriting) return NO;
  [writer endSessionAtSourceTime:end];
  dispatch_semaphore_t done = dispatch_semaphore_create(0);
  [writer finishWritingWithCompletionHandler:^{ dispatch_semaphore_signal(done); }];
  dispatch_semaphore_wait(done, DISPATCH_TIME_FOREVER);
  return !self.cancelled && writer.status == AVAssetWriterStatusCompleted;
}
@end
