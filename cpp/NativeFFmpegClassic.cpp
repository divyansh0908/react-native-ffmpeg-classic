#include "NativeFFmpegClassic.h"

#include <cstdio>
#include <string>

// FFmpeg headers have no extern "C" guards of their own.
extern "C" {
#include <libavutil/avutil.h>
}

namespace facebook::react {

namespace {

std::string jsonEscape(const char *s) {
  std::string out;
  if (s == nullptr) {
    return out;
  }
  for (const char *p = s; *p != '\0'; ++p) {
    const auto c = static_cast<unsigned char>(*p);
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (c < 0x20) {
          char buf[8];
          std::snprintf(buf, sizeof(buf), "\\u%04x", c);
          out += buf;
        } else {
          out += static_cast<char>(c);
        }
    }
  }
  return out;
}

} // namespace

NativeFFmpegClassic::NativeFFmpegClassic(std::shared_ptr<CallInvoker> jsInvoker)
    : NativeFFmpegClassicCxxSpec(std::move(jsInvoker)) {}

std::string NativeFFmpegClassic::getBuildInfo(jsi::Runtime & /*rt*/) {
  const unsigned v = avutil_version();
  char avutilVersion[32];
  std::snprintf(
      avutilVersion, sizeof(avutilVersion), "%u.%u.%u",
      AV_VERSION_MAJOR(v), AV_VERSION_MINOR(v), AV_VERSION_MICRO(v));

  std::string json = "{";
  json += "\"ffmpegVersion\":\"" + jsonEscape(av_version_info()) + "\",";
  json += "\"license\":\"" + jsonEscape(avutil_license()) + "\",";
  json += "\"configuration\":\"" + jsonEscape(avutil_configuration()) + "\",";
  json += "\"avutilVersion\":\"" + std::string(avutilVersion) + "\"";
  json += "}";
  return json;
}

} // namespace facebook::react
