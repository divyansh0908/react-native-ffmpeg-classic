#import <Foundation/Foundation.h>
#import <ReactCommon/RCTTurboModule.h>

NS_ASSUME_NONNULL_BEGIN

// Named in package.json -> codegenConfig.ios.modules.NativeFFmpegClassic.className.
// React Native asks it for the pure C++ TurboModule.
@interface FFmpegClassicModuleProvider : NSObject <RCTModuleProvider>
@end

NS_ASSUME_NONNULL_END
