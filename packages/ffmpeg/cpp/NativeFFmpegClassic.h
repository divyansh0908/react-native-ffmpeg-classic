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
#include <vector>
#include <mutex>
#include <atomic>
#include <map>
#include <string>

namespace facebook::react {

// Android autolinking instantiates this class by the name given in
// react-native.config.js (cxxModuleHeaderName), from inside namespace
// facebook::react. iOS gets it from FFmpegClassicModuleProvider.
class NativeFFmpegClassic : public NativeFFmpegClassicCxxSpec<NativeFFmpegClassic> {
 public:
  explicit NativeFFmpegClassic(std::shared_ptr<CallInvoker> jsInvoker);

  std::string getBuildInfo(jsi::Runtime &rt);
  ~NativeFFmpegClassic() override;
  AsyncPromise<int> transform(jsi::Runtime &rt, int id, std::string input, std::string output,
                              std::string profile, std::vector<double> edits);
  void cancel(jsi::Runtime &, int id);
  AsyncPromise<std::string> probe(jsi::Runtime &rt, std::string path);
  void setLogLevel(jsi::Runtime &, int level);
 private:
  // Jobs retain this state after module teardown; owner is accessed only with lock held.
  struct State {
    std::mutex lock;
    std::map<int, std::shared_ptr<std::atomic_bool>> jobs;
    NativeFFmpegClassic *owner = nullptr;
  };
  std::shared_ptr<State> state = std::make_shared<State>();
};

} // namespace facebook::react
