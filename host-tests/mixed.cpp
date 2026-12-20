#include <libfftools/rnff.h>
#include <atomic>
#include <cassert>
#include <cstdio>
#include <string>
#include <thread>
#include <vector>
extern "C" {
#include <libavutil/log.h>
}
static std::atomic<bool> stop;
static int reports;
static int run(std::vector<std::string> args) {
  std::vector<char*> argv;
  for (auto &s : args) argv.push_back(s.data());
  argv.push_back(nullptr);
  return rnff_execute(args.size(), argv.data(), {nullptr,
    [](void*) -> int {return stop.load();},
    [](void*,double,double,double,double,double,double){++reports;}});
}
int main() {
  av_log_set_level(AV_LOG_QUIET);
  for (int i=0; i<100; ++i) {
    reports=0;
    assert(run({"ffmpeg","-y","-hide_banner","-stats_period","0.1","-i","input.wav","-af","volume=0.5","out.wav"})==0);
    assert(reports>0);
    assert(run({"ffmpeg","-i","input.wav","out.wav"})!=0);
    assert(run({"ffmpeg","-i","missing.wav","-f","null","-"})!=0);
    std::thread timer([]{std::this_thread::sleep_for(std::chrono::milliseconds(5));stop=true;});
    int rc=run({"ffmpeg","-re","-i","input.wav","-f","null","-"});
    timer.join();
    assert(rc==255);
    stop=false;
    assert(run({"ffmpeg","-i","input.wav","-f","null","-"})==0);
  }
  puts("500 sessions passed");
}
