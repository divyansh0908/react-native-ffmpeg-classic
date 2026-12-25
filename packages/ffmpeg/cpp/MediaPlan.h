#pragma once

#include <cmath>
#include <cstdlib>
#include <stdexcept>
#include <string>
#include <vector>
#include <sys/stat.h>
#include <unistd.h>
#ifdef __linux__
#include <fcntl.h>
#include <linux/fs.h>
#include <sys/syscall.h>
#elif defined(__APPLE__)
#include <stdio.h>
#endif

namespace rnff {
using Args = std::vector<std::string>;
// Only absolute, NUL-free local paths cross the command-building boundary.
inline bool local(const std::string &s) {
  return !s.empty() && s.front() == '/' && s.find('\0') == std::string::npos;
}
// Reject directories and special files; media input must resolve to a regular file.
inline bool regular(const std::string &s) {
  struct stat st{};
  return local(s) && stat(s.c_str(), &st) == 0 && S_ISREG(st.st_mode);
}

// Publish atomically without replacing files or symlinks. Android app
// SELinux policy rejects hard links even within the private cache.
struct Output {
  std::string path;
  explicit Output(const std::string &dest) : path(dest + ".rnff-XXXXXX") {
    const int fd = mkstemp(path.data());
    if (fd < 0) throw std::runtime_error("Cannot create temporary media file");
    close(fd);
  }
  Output(const Output &) = delete;
  ~Output() { if (!path.empty()) unlink(path.c_str()); }
  bool commit(const std::string &dest) {
    struct stat st{};
    if (stat(path.c_str(), &st) != 0 || st.st_size <= 0) return false;
#ifdef __linux__
    // The libc wrapper is unavailable on older Android API levels.
    if (syscall(SYS_renameat2, AT_FDCWD, path.c_str(), AT_FDCWD,
                dest.c_str(), RENAME_NOREPLACE) != 0) return false;
#elif defined(__APPLE__)
    if (renamex_np(path.c_str(), dest.c_str(), RENAME_EXCL) != 0) return false;
#else
    return false;
#endif
    path.clear();
    return true;
  }
};

// Translate bounded numeric instructions to internal FFmpeg arguments. Never accept caller-supplied filters or flags.
inline Args plan(const std::string &input, const std::string &output,
                 const std::string &profile, const std::vector<double> &data) {
  using std::to_string;
  const bool audio = profile == "wav-pcm16" || profile == "flac";
  const bool video = profile == "avi-ffv1";
  const bool image = profile == "png" || profile == "bmp";
  if (!(audio || video || image) || !local(input) || !local(output) ||
      input == output || data.size() > 160)
    throw std::invalid_argument("Invalid transform request");
  size_t i = 0;
  auto take = [&](int low, int high) {
    if (i == data.size()) throw std::invalid_argument("Incomplete edit");
    double x = data[i++];
    if (!std::isfinite(x) || x < low || x > high || std::trunc(x) != x)
      throw std::invalid_argument("Invalid edit parameter");
    return static_cast<int>(x);
  };
  // Build separate audio/video chains while preserving typed edit order.
  std::string af, vf;
  auto append = [](std::string &chain, const std::string &filter) {
    if (!chain.empty()) chain += ",";
    chain += filter;
  };
  bool mute = false, seek = false;
  int count = 0;
  while (i < data.size()) {
    const int op = take(1, 16);
    if (++count > 32 || (audio && op >= 8) ||
        (image && (op < 8 || op > 14)) || (video && op == 14))
      throw std::invalid_argument("Edit incompatible with profile");
    switch (op) {
      case 1: {
        const int start = take(0, 86399999);
        const int end = take(start+1, 86400000);
        auto range = "trim=start=" + to_string(start) + "ms:end=" + to_string(end) + "ms";
        append(af, "a" + range + ",asetpts=PTS-STARTPTS");
        if (video) append(vf, range + ",setpts=PTS-STARTPTS");
        break;
      }
      case 2: append(af, "volume=" + to_string(take(-96,24)) + "dB"); break;
      case 3: append(af, "aresample=" + to_string(take(8000,192000))); break;
      case 4: append(af, take(1,2)==1 ? "aformat=channel_layouts=mono" : "aformat=channel_layouts=stereo"); break;
      case 5: append(af, "afade=t=in:d=" + to_string(take(1,86400000)) + "ms"); break;
      case 6: append(af, "areverse,afade=t=in:d=" + to_string(take(1,86400000)) + "ms,areverse"); break;
      case 7: {
        const int speed = take(500,2000);
        append(af, "atempo=" + to_string(speed) + "/1000");
        if (video) append(vf, "setpts=(PTS-STARTPTS)*1000/" + to_string(speed));
        break;
      }
      case 8: case 9: {
        const auto width = to_string(take(1,8192));
        const auto height = to_string(take(1,8192));
        if (op == 8) append(vf, "scale=" + width + ":" + height);
        else {
          const auto x = to_string(take(0,65535));
          const auto y = to_string(take(0,65535));
          append(vf, "crop=" + width + ":" + height + ":" + x + ":" + y);
        }
        break;
      }
      case 10: {
        const int turns = take(1,3);
        append(vf, turns==1 ? "transpose=clock" : turns==2 ? "hflip,vflip" : "transpose=cclock");
        break;
      }
      case 11: append(vf,"hflip"); break;
      case 12: append(vf,"vflip"); break;
      case 13: append(vf,"format=gray"); break;
      case 14:
        if (seek) throw std::invalid_argument("Only one frame time is permitted");
        seek = true;
        append(vf,"trim=start=" + to_string(take(0,86400000)) + "ms,setpts=PTS-STARTPTS");
        break;
      case 15: append(vf,"fps=" + to_string(take(1,120))); break;
      case 16: mute = true; break;
    }
  }

  // The caller substitutes a private temporary output before execution.
  Args args{"-y","-nostdin","-v","info","-protocol_whitelist","file","-i",input,
            "-map_metadata","-1","-abort_on","empty_output"};
  if (video || image) {
    args.insert(args.end(),{"-map","0:v:0","-c:v",video ? "ffv1" : profile});
    if (!vf.empty()) args.insert(args.end(),{"-vf",vf});
    if (image) args.insert(args.end(),{"-frames:v","1"});
  }
  if (audio || (video && !mute)) {
    args.insert(args.end(),{"-map",audio ? "0:a:0" : "0:a:0?","-c:a",
                            profile=="flac" ? "flac" : "pcm_s16le"});
    if (!af.empty()) args.insert(args.end(),{"-af",af});
  }
  args.insert(args.end(),{"-f",image ? "image2pipe" : video ? "avi" :
                          profile=="flac" ? "flac" : "wav",output});
  return args;
}
} // namespace rnff
