#import <AVFoundation/AVFoundation.h>

@interface MFJob : NSObject
@property(atomic) BOOL cancelled;
@property(nonatomic) BOOL mute;
@property(nonatomic) int64_t startMs;
@property(nonatomic) int64_t endMs;
@end

@interface MFVideoExport : MFJob
@property(nonatomic) double durationUs;
- (BOOL)parseVideo:(NSArray *)values count:(NSUInteger)count;
- (BOOL)writeInputs:(NSArray<NSString *> *)inputs to:(NSURL *)url
           progress:(void (^)(double))progress error:(NSError **)error;
@end
