#import "MediaForge.h"
#import <AVFoundation/AVFoundation.h>
#import <UIKit/UIKit.h>
#import <unistd.h>

#import "MFVideoExport.h"

// Passthrough and thumbnail edits are deliberately narrower than re-encoding edits.
@implementation MFJob
- (BOOL)parse:(NSArray *)values profile:(NSString *)profile {
  BOOL image = [profile isEqual:@"jpeg"], video = [profile isEqual:@"mp4"];
  if (!image && !video && ![profile isEqual:@"m4a"]) return NO;
  for (id n in values) {
    if (![n isKindOfClass:NSNumber.class]) return NO;
    double v = [n doubleValue];
    if (!(v >= 0 && v <= 86400000 && v == floor(v))) return NO;
  }
  for (NSUInteger i = 0; i < values.count;) {
    NSInteger op = [values[i++] integerValue];
    if (op == 1 && !image && !_endMs && i + 2 <= values.count) {
      _startMs = [values[i++] longLongValue];
      _endMs = [values[i++] longLongValue];
      if (_endMs <= _startMs) return NO;
    } else if (op == 14 && image && values.count == 2) {
      _startMs = [values[i++] longLongValue];
    } else if (op == 16 && video && !_mute) {
      _mute = YES;
    } else return NO;
  }
  return YES;
}
@end

// AVFoundation reports codec FourCCs rather than the public codec names.
static FourCharCode subtype(AVAssetTrack *track) {
  CMFormatDescriptionRef f = (__bridge CMFormatDescriptionRef)track.formatDescriptions.firstObject;
  return f ? CMFormatDescriptionGetMediaSubType(f) : 0;
}

static NSString *codecName(FourCharCode code) {
  if (code == kCMVideoCodecType_H264) return @"h264";
  if (code == kCMVideoCodecType_HEVC) return @"hevc";
  if (code == kAudioFormatMPEG4AAC) return @"aac";
  if (!code) return @"unknown";
  UInt32 big = CFSwapInt32HostToBig(code);
  return [[NSString alloc] initWithBytes:&big length:4 encoding:NSISOLatin1StringEncoding];
}

// A serial queue owns media work; the synchronized registry allows cancellation from JS.
@implementation MediaForge {
  NSMutableDictionary<NSNumber *, MFJob *> *_jobs;
  dispatch_queue_t _worker;
}

RCT_EXPORT_MODULE(NativeMediaForge)

+ (BOOL)requiresMainQueueSetup { return NO; }

- (instancetype)init {
  if ((self = [super init])) {
    _jobs = [NSMutableDictionary new];
    _worker = dispatch_queue_create("com.mediaforge.worker", DISPATCH_QUEUE_SERIAL);
  }
  return self;
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params {
  return std::make_shared<facebook::react::NativeMediaForgeSpecJSI>(params);
}

- (void)cancel:(double)sid {
  @synchronized (self) { _jobs[@(sid)].cancelled = YES; }
}

// React Native teardown requests cancellation without blocking on AVFoundation.
- (void)invalidate {
  @synchronized (self) {
    for (MFJob *job in _jobs.allValues) job.cancelled = YES;
  }
}

- (void)progress:(double)sid time:(double)us bytes:(long long)bytes {
  [self emitOnProgress:@{@"sessionId": @(sid), @"frame": @0, @"fps": @0,
      @"outTimeUs": @(us), @"totalSizeBytes": @(bytes), @"bitrateKbps": @0, @"speed": @0}];
}

// Render one JPEG or copy compatible tracks into an AVFoundation passthrough export.
- (BOOL)render:(AVAsset *)asset target:(NSURL *)url profile:(NSString *)profile
           job:(MFJob *)job session:(double)sid error:(NSError **)error {
  CMTime start = CMTimeMake(job.startMs, 1000);
  if (!CMTIME_IS_NUMERIC(asset.duration) || CMTimeCompare(start, asset.duration) >= 0) return NO;
  if ([profile isEqual:@"jpeg"]) {
    AVAssetImageGenerator *generator = [AVAssetImageGenerator assetImageGeneratorWithAsset:asset];
    generator.appliesPreferredTrackTransform = YES;
    generator.requestedTimeToleranceBefore = kCMTimeZero;
    generator.requestedTimeToleranceAfter = kCMTimeZero;
    CGImageRef frame = [generator copyCGImageAtTime:start actualTime:NULL error:error];
    if (!frame) return NO;
    NSData *jpeg = UIImageJPEGRepresentation([UIImage imageWithCGImage:frame], 0.92);
    CGImageRelease(frame);
    return !job.cancelled && [jpeg writeToURL:url options:NSDataWritingWithoutOverwriting error:error];
  }

  BOOL video = [profile isEqual:@"mp4"];
  CMTime end = job.endMs ? CMTimeMinimum(asset.duration, CMTimeMake(job.endMs, 1000)) : asset.duration;
  CMTimeRange requested = CMTimeRangeFromTimeToTime(start, end);
  AVMutableComposition *composition = [AVMutableComposition composition];
  for (AVMediaType type in @[AVMediaTypeVideo, AVMediaTypeAudio]) {
    BOOL picture = [type isEqual:AVMediaTypeVideo];
    if (picture ? !video : job.mute) continue;
    NSArray *tracks = [asset tracksWithMediaType:type];
    if (!picture && video && !tracks.count) continue;
    AVAssetTrack *source = nil;
    for (AVAssetTrack *track in tracks) {
      if (subtype(track) == (picture ? kCMVideoCodecType_H264 : kAudioFormatMPEG4AAC)) {
        source = track;
        break;
      }
    }
    if (!source) return NO;
    CMTimeRange range = CMTimeRangeGetIntersection(requested, source.timeRange);
    if (!CMTIMERANGE_IS_VALID(range) || CMTIMERANGE_IS_EMPTY(range)) return NO;
    AVMutableCompositionTrack *dest = [composition addMutableTrackWithMediaType:type
        preferredTrackID:kCMPersistentTrackID_Invalid];
    if (![dest insertTimeRange:range ofTrack:source atTime:CMTimeSubtract(range.start, start)
        error:error]) return NO;
    if (picture) dest.preferredTransform = source.preferredTransform;
  }

  // Passthrough may retain keyframe preroll. Exact cut points are not guaranteed.
  AVAssetExportSession *session = [[AVAssetExportSession alloc] initWithAsset:composition
      presetName:AVAssetExportPresetPassthrough];
  AVFileType fileType = video ? AVFileTypeMPEG4 : AVFileTypeAppleM4A;
  if (![session.supportedFileTypes containsObject:fileType] || job.cancelled) return NO;
  session.outputURL = url;
  session.outputFileType = fileType;
  dispatch_semaphore_t done = dispatch_semaphore_create(0);
  [session exportAsynchronouslyWithCompletionHandler:^{ dispatch_semaphore_signal(done); }];
  double durationUs = CMTimeGetSeconds(requested.duration) * 1e6;
  while (dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 200 * NSEC_PER_MSEC))) {
    if (job.cancelled) [session cancelExport];
    else [self progress:sid time:durationUs * session.progress bytes:0];
  }
  if (session.status != AVAssetExportSessionStatusCompleted) {
    *error = session.error;
    return NO;
  }
  return YES;
}

- (void)transform:(double)sid input:(NSString *)input output:(NSString *)output
          profile:(NSString *)profile edits:(NSArray *)edits
          resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  MFJob *job = [MFJob new];
  if (!input.isAbsolutePath || !output.isAbsolutePath || ![job parse:edits profile:profile]) {
    reject(@"E_TRANSFORM", @"Invalid path or edits", nil);
    return;
  }
  [self enqueue:job session:sid output:output profile:profile resolve:resolve reject:reject
      render:^BOOL(NSURL *temp, NSError **error) {
    AVAsset *asset = [AVURLAsset URLAssetWithURL:[NSURL fileURLWithPath:input] options:nil];
    return [self render:asset target:temp profile:profile job:job session:sid error:error];
  }];
}

- (void)exportVideo:(double)sid inputs:(NSArray *)inputs output:(NSString *)output
              edits:(NSArray *)edits resolve:(RCTPromiseResolveBlock)resolve
             reject:(RCTPromiseRejectBlock)reject {
  MFVideoExport *job = [MFVideoExport new];
  BOOL valid = [job parseVideo:edits count:inputs.count];
  for (id path in [inputs arrayByAddingObject:output ?: @""]) {
    if (![path isKindOfClass:NSString.class] || ![path hasPrefix:@"/"] ||
        [path rangeOfString:@"\0"].location != NSNotFound) valid = NO;
  }
  if (!valid) {
    reject(@"E_TRANSFORM", @"Invalid video inputs, output or edits", nil);
    return;
  }
  [self enqueue:job session:sid output:output profile:@"mp4" resolve:resolve reject:reject
      render:^BOOL(NSURL *temp, NSError **error) {
    return [job writeInputs:inputs to:temp progress:^(double us) {
      [self progress:sid time:us bytes:0];
    } error:error];
  }];
}

// Register before enqueueing so even a queued session can be cancelled. Publish only on success.
- (void)enqueue:(MFJob *)job session:(double)sid output:(NSString *)output profile:(NSString *)profile
        resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
         render:(BOOL (^)(NSURL *, NSError **))render {
  @synchronized (self) {
    if (_jobs[@(sid)]) {
      reject(@"E_SESSION", @"Duplicate session", nil);
      return;
    }
    _jobs[@(sid)] = job;
  }
  dispatch_async(_worker, ^{
    NSFileManager *files = NSFileManager.defaultManager;
    NSURL *target = [NSURL fileURLWithPath:output];
    NSURL *temp = [[target URLByDeletingLastPathComponent]
        URLByAppendingPathComponent:[NSUUID.UUID.UUIDString stringByAppendingPathExtension:profile]];
    NSError *error = nil;
    BOOL ok = !job.cancelled && ![files fileExistsAtPath:output] && render(temp, &error);
    @synchronized (self) {
      [self->_jobs removeObjectForKey:@(sid)];
    }
    // Atomic, exclusive publication even if a competing writer finished first.
    if (ok && !job.cancelled && link(temp.fileSystemRepresentation, target.fileSystemRepresentation)) {
      error = [NSError errorWithDomain:NSPOSIXErrorDomain code:errno userInfo:nil];
      ok = NO;
    }
    [files removeItemAtURL:temp error:nil];
    if (job.cancelled) resolve(@255);
    else if (!ok) reject(@"E_TRANSFORM", @"Check output path, trim range and input codecs", error);
    else {
      NSDictionary *attributes = [files attributesOfItemAtPath:output error:nil];
      double us = [job isKindOfClass:MFVideoExport.class] ?
          ((MFVideoExport *)job).durationUs : job.startMs * 1000;
      [self progress:sid time:us bytes:attributes.fileSize];
      resolve(@0);
    }
  });
}

// Convert AVFoundation media metadata into the shared JSON bridge representation.
- (void)probe:(NSString *)path resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  dispatch_async(_worker, ^{
    if (!path.isAbsolutePath) {
      reject(@"E_PROBE", @"Expected local path", nil);
      return;
    }
    AVAsset *asset = [AVURLAsset URLAssetWithURL:[NSURL fileURLWithPath:path] options:nil];
    NSMutableArray *streams = [NSMutableArray array];
    for (AVAssetTrack *track in asset.tracks) {
      BOOL video = [track.mediaType isEqual:AVMediaTypeVideo];
      BOOL audio = [track.mediaType isEqual:AVMediaTypeAudio];
      CMFormatDescriptionRef desc = (__bridge CMFormatDescriptionRef)track.formatDescriptions.firstObject;
      const AudioStreamBasicDescription *asbd = audio && desc ?
          CMAudioFormatDescriptionGetStreamBasicDescription(desc) : nullptr;
      CGSize size = video ? track.naturalSize : CGSizeZero;
      CGAffineTransform t = track.preferredTransform;
      id rotation = NSNull.null;
      if (video) rotation = @((lround(atan2(t.b, t.a) * 180 / M_PI) + 360) % 360);
      [streams addObject:@{@"index": @(streams.count), @"type": video ? @"video" : audio ? @"audio" : track.mediaType,
          @"codec": codecName(subtype(track)), @"width": @(size.width), @"height": @(size.height),
          @"sampleRate": @(asbd ? asbd->mSampleRate : 0), @"channels": @(asbd ? asbd->mChannelsPerFrame : 0),
          @"rotation": rotation}];
    }
    if (!streams.count) {
      reject(@"E_PROBE", @"No media tracks", nil);
      return;
    }
    id duration = NSNull.null;
    if (CMTIME_IS_NUMERIC(asset.duration)) duration = @(llround(CMTimeGetSeconds(asset.duration) * 1e6));
    NSError *error = nil;
    NSData *data = [NSJSONSerialization dataWithJSONObject:@{@"format": path.pathExtension.lowercaseString,
        @"durationUs": duration, @"streams": streams} options:0 error:&error];
    if (data) resolve([[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding]);
    else reject(@"E_PROBE", @"Cannot serialize media information", error);
  });
}
@end
