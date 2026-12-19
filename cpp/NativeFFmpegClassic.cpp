#include "NativeFFmpegClassic.h"

#include <cstdio>
#include <string>

// FFmpeg headers have no extern "C" guards of their own.
extern "C" {
#include <libavcodec/avcodec.h>
#include <libavfilter/avfilter.h>
#include <libavformat/avformat.h>
#include <libavutil/avutil.h>
#include <libswresample/swresample.h>
#include <libswscale/swscale.h>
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

std::string versionString(unsigned v) {
  char buf[32];
  std::snprintf(
      buf, sizeof(buf), "%u.%u.%u",
      AV_VERSION_MAJOR(v), AV_VERSION_MINOR(v), AV_VERSION_MICRO(v));
  return buf;
}

struct Library {
  const char *name;
  unsigned (*version)();
  const char *(*license)();
};

// Every library the package ships, in dependency order.
constexpr Library kLibraries[] = {
    {"avutil", avutil_version, avutil_license},
    {"swresample", swresample_version, swresample_license},
    {"swscale", swscale_version, swscale_license},
    {"avcodec", avcodec_version, avcodec_license},
    {"avformat", avformat_version, avformat_license},
    {"avfilter", avfilter_version, avfilter_license},
};

enum class Kind { Decoder, Encoder, Muxer, Demuxer, Filter };

struct Component {
  Kind kind;
  const char *name;
};

// What every build must contain: the external libraries compiled in, a few
// native components the package relies on, and the platform's hardware codecs.
constexpr Component kComponents[] = {
    {Kind::Decoder, "libdav1d"},
    {Kind::Encoder, "libmp3lame"},
    {Kind::Encoder, "libopus"},
    {Kind::Decoder, "libopus"},
    {Kind::Encoder, "libwebp"},
    {Kind::Encoder, "libwebp_anim"},
    {Kind::Decoder, "h264"},
    {Kind::Encoder, "aac"},
    {Kind::Muxer, "mp4"},
    {Kind::Demuxer, "mov"},
    {Kind::Filter, "scale"},
#if defined(__ANDROID__)
    {Kind::Encoder, "h264_mediacodec"},
    {Kind::Decoder, "h264_mediacodec"},
#elif defined(__APPLE__)
    {Kind::Encoder, "h264_videotoolbox"},
    {Kind::Encoder, "aac_at"},
#endif
};

const char *kindName(Kind kind) {
  switch (kind) {
    case Kind::Decoder: return "decoder";
    case Kind::Encoder: return "encoder";
    case Kind::Muxer: return "muxer";
    case Kind::Demuxer: return "demuxer";
    case Kind::Filter: return "filter";
  }
  return "unknown";
}

bool isPresent(const Component &c) {
  switch (c.kind) {
    case Kind::Decoder: return avcodec_find_decoder_by_name(c.name) != nullptr;
    case Kind::Encoder: return avcodec_find_encoder_by_name(c.name) != nullptr;
    case Kind::Muxer: return av_guess_format(c.name, nullptr, nullptr) != nullptr;
    case Kind::Demuxer: return av_find_input_format(c.name) != nullptr;
    case Kind::Filter: return avfilter_get_by_name(c.name) != nullptr;
  }
  return false;
}

} // namespace

NativeFFmpegClassic::NativeFFmpegClassic(std::shared_ptr<CallInvoker> jsInvoker)
    : NativeFFmpegClassicCxxSpec(std::move(jsInvoker)) {}

std::string NativeFFmpegClassic::getBuildInfo(jsi::Runtime & /*rt*/) {
  std::string json = "{";
  json += "\"ffmpegVersion\":\"" + jsonEscape(av_version_info()) + "\",";
  json += "\"license\":\"" + jsonEscape(avutil_license()) + "\",";
  json += "\"configuration\":\"" + jsonEscape(avutil_configuration()) + "\",";
  json += "\"avutilVersion\":\"" + versionString(avutil_version()) + "\",";

  json += "\"libraries\":{";
  bool first = true;
  for (const auto &lib : kLibraries) {
    json += first ? "" : ",";
    first = false;
    json += "\"" + std::string(lib.name) + "\":{\"version\":\"" + versionString(lib.version()) +
        "\",\"license\":\"" + jsonEscape(lib.license()) + "\"}";
  }
  json += "},";

  json += "\"components\":{";
  first = true;
  for (const auto &c : kComponents) {
    json += first ? "" : ",";
    first = false;
    json += "\"" + std::string(kindName(c.kind)) + ":" + c.name + "\":" + (isPresent(c) ? "true" : "false");
  }
  json += "}}";
  return json;
}

} // namespace facebook::react
