#include "MediaPlan.h"
#include "NativeFFmpegClassic.h"

#include <chrono>
#include <cmath>
#include <cstdio>
#include <deque>
#include <functional>
#include <string>
#include <thread>

// FFmpeg headers have no extern "C" guards of their own.
extern "C" {
#include <libavcodec/avcodec.h>
#include <libavfilter/avfilter.h>
#include <libavformat/avformat.h>
#include <libavutil/avutil.h>
#include <libswresample/swresample.h>
#include <libswscale/swscale.h>
}

#ifdef __ANDROID__
#include <fbjni/fbjni.h>
extern "C" {
#include <libavcodec/jni.h>
}
#endif
extern "C" {
#include <libavutil/display.h>
#include <libfftools/rnff.h>
}

namespace facebook::react {

namespace {

// Escape library metadata and stream names for the JSON string returned through Codegen.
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

// A curated capability query, not an exhaustive list of every compiled component.
constexpr Component kComponents[] = {
    {Kind::Decoder, "pcm_s16le"}, {Kind::Encoder, "pcm_s16le"},
    {Kind::Decoder, "flac"}, {Kind::Encoder, "flac"},
    {Kind::Decoder, "png"}, {Kind::Encoder, "png"},
    {Kind::Decoder, "bmp"}, {Kind::Encoder, "bmp"},
    {Kind::Decoder, "ffv1"}, {Kind::Encoder, "ffv1"},
    {Kind::Muxer, "avi"}, {Kind::Demuxer, "avi"},
    {Kind::Muxer, "wav"}, {Kind::Demuxer, "wav"},
    {Kind::Filter, "scale"}, {Kind::Filter, "volume"},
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

namespace facebook::react {
using LogRecord = NativeFFmpegClassicLogEvent<int, int, std::string>;
using ProgressRecord = NativeFFmpegClassicProgressEvent<int,double,double,double,double,double,double>;
template<> struct Bridging<LogRecord> : NativeFFmpegClassicLogEventBridging<LogRecord> {};
template<> struct Bridging<ProgressRecord> : NativeFFmpegClassicProgressEventBridging<ProgressRecord> {};

namespace {
// One FIFO across all runtimes. The last producer can leave while the worker
// drains cancelled jobs. No thread waits on JavaScript or owns a runtime.
class Queue {
  std::mutex mutex;
  std::deque<std::function<void()>> jobs;
  bool running = false;
 public:
  void submit(std::function<void()> job) {
    std::lock_guard guard(mutex);
    jobs.push_back(std::move(job));
    if (running) return;
    running = true;
    std::thread([this] {
      for (;;) {
        std::function<void()> next;
        {
          std::lock_guard lock(mutex);
          if (jobs.empty()) { running = false; return; }
          next = std::move(jobs.front());
          jobs.pop_front();
        }
        next();
      }
    }).detach();
  }
};
// Embedded fftools owns global CLI state and must run serially; probes use a separate FIFO.
Queue commands, probes;
using Clock = std::chrono::steady_clock;
struct Session {
  int id;
  std::shared_ptr<std::atomic_bool> stop;
  std::function<void(LogRecord)> log;
  std::function<void(ProgressRecord)> progress;
  Clock::time_point lastLog{}, lastProgress{};
  std::string pending;
  int level = AV_LOG_INFO;
  void flush() {
    if (pending.empty()) return;
    log({id,level,std::move(pending)});
    pending.clear();
    lastLog = Clock::now();
  }
};
std::mutex logLock;
// The global FFmpeg log callback routes messages to the currently active command only.
Session *active = nullptr;
thread_local bool probing = false;
std::atomic<int> verbosity{AV_LOG_INFO};

// Buffer same-level messages to reduce the number of log events crossing the bridge.
void logger(void *, int level, const char *format, va_list args) {
  if (probing || level > av_log_get_level()) return;
  std::lock_guard guard(logLock);
  if (!active) return;
  char line[4096];
  if (vsnprintf(line,sizeof(line),format,args) < 0) return;
  if (active->level != level) active->flush();
  active->level = level;
  active->pending += line;
  if (active->pending.size() >= 16384 ||
      Clock::now()-active->lastLog >= std::chrono::milliseconds(100)) active->flush();
}

int stopped(void *opaque) {
  return static_cast<Session*>(opaque)->stop->load();
}
// Throttle progress on the native worker before calling the React Native emitter.
void report(void *opaque,double frame,double fps,double time,double size,double bitrate,double speed) {
  auto &s = *static_cast<Session*>(opaque);
  if (Clock::now()-s.lastProgress < std::chrono::milliseconds(250)) return;
  s.lastProgress = Clock::now();
  s.progress({s.id,frame,fps,time,size,bitrate,speed});
}

// Convert libavformat metadata to the public ProbeInfo JSON schema.
std::string describe(AVFormatContext *file) {
  std::string json = "{\"format\":\"" + jsonEscape(file->iformat->name) +
    "\",\"durationUs\":" + (file->duration == AV_NOPTS_VALUE ? "null" : std::to_string(file->duration)) +
    ",\"streams\":[";
  for (unsigned i=0; i<file->nb_streams; ++i) {
    const auto *p = file->streams[i]->codecpar;
    const auto *matrix = av_packet_side_data_get(p->coded_side_data,p->nb_coded_side_data,AV_PKT_DATA_DISPLAYMATRIX);
    double angle = matrix && matrix->size >= 9*sizeof(int32_t)
        ? av_display_rotation_get(reinterpret_cast<const int32_t*>(matrix->data)) : NAN;
    if (i) json += ",";
    json += "{\"index\":" + std::to_string(i) +
      ",\"type\":\"" + jsonEscape(av_get_media_type_string(p->codec_type)) +
      "\",\"codec\":\"" + jsonEscape(avcodec_get_name(p->codec_id)) +
      "\",\"width\":" + std::to_string(p->width) +
      ",\"height\":" + std::to_string(p->height) +
      ",\"sampleRate\":" + std::to_string(p->sample_rate) +
      ",\"channels\":" + std::to_string(p->ch_layout.nb_channels) +
      ",\"rotation\":" + (std::isfinite(angle) ? std::to_string(angle) : "null") + "}";
  }
  return json + "]}";
}
} // namespace

NativeFFmpegClassic::NativeFFmpegClassic(std::shared_ptr<CallInvoker> invoker)
    : NativeFFmpegClassicCxxSpec(std::move(invoker)) {
  state->owner = this;
  static std::once_flag init;
  std::call_once(init, [] {
    av_log_set_callback(logger);
#ifdef __ANDROID__
    JavaVM *vm = nullptr;
    if (facebook::jni::Environment::current()->GetJavaVM(&vm) == JNI_OK)
      av_jni_set_java_vm(vm,nullptr);
#endif
  });
}

// Invalidate the owner without waiting for detached media work; queued jobs observe cancellation.
NativeFFmpegClassic::~NativeFFmpegClassic() {
  std::lock_guard guard(state->lock);
  state->owner = nullptr;
  for (auto &entry : state->jobs) *entry.second = true;
}

void NativeFFmpegClassic::cancel(jsi::Runtime &,int id) {
  std::lock_guard guard(state->lock);
  auto it = state->jobs.find(id);
  if (it != state->jobs.end()) *it->second = true;
}
void NativeFFmpegClassic::setLogLevel(jsi::Runtime &,int level) {
  verbosity = level;
}
// Validate on entry, register cancellation, then execute the internal plan on the command FIFO.
AsyncPromise<int> NativeFFmpegClassic::transform(
    jsi::Runtime &rt, int id, std::string input, std::string output,
    std::string profile, std::vector<double> edits) {
  AsyncPromise<int> result(rt,jsInvoker_);
  rnff::Args args;
  try {
    args = rnff::plan(input, output, profile, edits);
  } catch (const std::invalid_argument &e) {
    result.reject(e.what());
    return result;
  }
  auto stop = std::make_shared<std::atomic_bool>(false);
  auto shared = state;
  {
    std::lock_guard guard(shared->lock);
    if (!shared->jobs.emplace(id,stop).second) {
      result.reject("Duplicate session ID");
      return result;
    }
  }
  commands.submit([shared,stop,id,result,input,output,args=std::move(args)]() mutable {
    Session session{id,stop,
      [shared](LogRecord event) {
        std::lock_guard guard(shared->lock);
        if (shared->owner) shared->owner->emitOnLog(std::move(event));
      },
      [shared](ProgressRecord event) {
        std::lock_guard guard(shared->lock);
        if (shared->owner) shared->owner->emitOnProgress(std::move(event));
      }, {}, {}, {}};
    int status = 255;
    std::string error;
    try {
      if (!*stop) {
        if (!rnff::regular(input)) throw std::runtime_error("Expected a local input file");
        struct stat existing{};
        if (lstat(output.c_str(), &existing) == 0) throw std::runtime_error("Output exists");
        rnff::Output temp(output);
        args.back() = temp.path;
        args.insert(args.begin(),"ffmpeg");
        std::vector<char*> argv;
        for (auto &arg : args) argv.push_back(arg.data());
        argv.push_back(nullptr);
        {
          std::lock_guard guard(logLock);
          active = &session;
        }
        av_log_set_level(verbosity.load());
        status = rnff_execute(static_cast<int>(args.size()),argv.data(),{&session,stopped,report});
        {
          std::lock_guard guard(logLock);
          active = nullptr;
          session.flush();
        }
        if (*stop) status = 255;
        if (!status && !temp.commit(output))
          throw std::runtime_error("Cannot publish output in this directory");
      }
    } catch (const std::exception &e) {
      error = e.what();
    }
    std::lock_guard guard(shared->lock);
    shared->jobs.erase(id);
    if (!shared->owner) return;
    if (error.empty()) result.resolve(status);
    else result.reject(error);
  });
  return result;
}

// Inspect a local file on the probe FIFO, interrupting reads after runtime teardown.
AsyncPromise<std::string> NativeFFmpegClassic::probe(jsi::Runtime &rt,std::string path) {
  AsyncPromise<std::string> result(rt,jsInvoker_);
  probes.submit([shared=state,result,path=std::move(path)]() mutable {
    if (!rnff::regular(path)) {
      std::lock_guard guard(shared->lock);
      if (shared->owner) result.reject("Expected a local input file");
      return;
    }
    probing = true;
    AVFormatContext *file = avformat_alloc_context();
    if (file) file->interrupt_callback = {[](void *ptr) -> int {
      auto &s = *static_cast<State*>(ptr);
      std::lock_guard guard(s.lock);
      return !s.owner;
    },shared.get()};
    int rc = file ? avformat_open_input(&file,path.c_str(),nullptr,nullptr) : AVERROR(ENOMEM);
    if (rc >= 0) rc = avformat_find_stream_info(file,nullptr);
    std::string json;
    if (rc >= 0) json = describe(file);
    avformat_close_input(&file);
    probing = false;
    std::lock_guard guard(shared->lock);
    if (!shared->owner) return;
    if (rc >= 0) result.resolve(std::move(json));
    else {
      char error[AV_ERROR_MAX_STRING_SIZE];
      av_strerror(rc,error,sizeof(error));
      result.reject(error);
    }
  });
  return result;
}
} // namespace facebook::react
