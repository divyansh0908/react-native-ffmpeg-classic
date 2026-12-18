#pragma once

// Codegen output for codegenConfig.name "RNFFmpegClassicSpec".
#if __has_include(<RNFFmpegClassicSpecJSI.h>)
#include <RNFFmpegClassicSpecJSI.h>
#elif __has_include(<ReactCodegen/RNFFmpegClassicSpecJSI.h>)
#include <ReactCodegen/RNFFmpegClassicSpecJSI.h>
#else
#error "Codegen header RNFFmpegClassicSpecJSI.h not found. Is codegen running for this library?"
#endif

#include <memory>
#include <string>

namespace facebook::react {

// Android autolinking instantiates this class by the name given in
// react-native.config.js (cxxModuleHeaderName), from inside namespace
// facebook::react. iOS gets it from FFmpegClassicModuleProvider.
class NativeFFmpegClassic : public NativeFFmpegClassicCxxSpec<NativeFFmpegClassic> {
 public:
  explicit NativeFFmpegClassic(std::shared_ptr<CallInvoker> jsInvoker);

  std::string getBuildInfo(jsi::Runtime &rt);
};

} // namespace facebook::react
