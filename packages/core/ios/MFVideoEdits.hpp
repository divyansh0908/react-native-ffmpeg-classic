#pragma once
#include <cstddef>
#include <cmath>

// Portable native video edit decoder, also exercised by the host tests.
struct MFVideoEdits {
  // Zero end/dimensions mean no trim/resize; turns are clockwise quarter-turns.
  int start = 0, end = 0, width = 0, height = 0;
  int cropWidth = 0, cropHeight = 0, x = 0, y = 0;
  int turns = 0, bitrate = 3000000;
  bool mute = false;

  // A variable-length stream of integer opcodes and their operands. See docs/CONTRIBUTING.md.
  bool parse(const double *values, size_t length, size_t count) {
    if (!count || count > 16) return false;
    size_t i = 0;
    auto take = [&](int low, int high) -> int {
      if (i == length) return -1;
      double v = values[i++];
      return v >= low && v <= high && std::floor(v) == v ? int(v) : -1;
    };
    // One bit per opcode rejects duplicate edits before starting an export.
    unsigned seen = 0;
    while (i < length) {
      int op = take(1, 17);
      if (op < 0 || (seen & (1u << op))) return false;
      seen |= 1u << op;
      switch (op) {
        case 1:
          start = take(0, 86399999);
          end = take(start + 1, 86400000);
          if (count != 1 || start < 0 || end < 0) return false;
          break;
        case 8:
          width = take(1, 8192);
          height = take(1, 8192);
          if (width < 0 || height < 0) return false;
          break;
        case 9:
          cropWidth = take(1, 8192);
          cropHeight = take(1, 8192);
          x = take(0, 65535);
          y = take(0, 65535);
          if (cropWidth < 0 || cropHeight < 0 || x < 0 || y < 0) return false;
          break;
        case 10:
          turns = take(1, 3);
          if (turns < 0) return false;
          break;
        case 16:
          mute = true;
          break;
        case 17:
          bitrate = take(100000, 100000000);
          if (bitrate < 0) return false;
          break;
        default: return false;
      }
    }
    return true;
  }
};
