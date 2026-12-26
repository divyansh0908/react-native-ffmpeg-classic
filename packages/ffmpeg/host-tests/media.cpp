#include "../cpp/MediaPlan.h"
#include <libfftools/rnff.h>
#include <cassert>
#include <iostream>

int main(int argc, char **argv) {
  if (argc == 1) {
    for (auto bad : std::vector<std::vector<double>>{{8,1},{2, NAN},{-1},{99},{2,25},{1,200,1},{10,1.5}}) {
      try {
        rnff::plan("/in","/out","avi-ffv1",bad);
        return 1;
      } catch (const std::invalid_argument &) {}
    }
    return 0;
  }
  if (argc < 4) return 2;
  std::vector<double> edits;
  for (int i=4;i<argc;i++) edits.push_back(std::stod(argv[i]));
  auto args = rnff::plan(argv[1],argv[2],argv[3],edits);
  rnff::Output out(argv[2]);
  args.back() = out.path;
  args.insert(args.begin(),"ffmpeg");
  std::vector<char*> values;
  for(auto &s:args) values.push_back(s.data());
  values.push_back(nullptr);
  int reports=0;
  int status=rnff_execute(args.size(), values.data(), {
    &reports, [](void*){return 0;},
    [](void* n,double,double,double,double,double,double){++*static_cast<int*>(n);}
  });
  if (status || !reports || !out.commit(argv[2])) {
    std::cerr<<"status="<<status<<" reports="<<reports<<" output="<<argv[2]<<"\n";
    return 1;
  }
}
