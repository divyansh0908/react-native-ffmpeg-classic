#pragma once
#include <cstdint>
#include <cstring>
#include <cstdio>

namespace mf {
// ISO base media file box sizes and types use big-endian byte order.
inline uint32_t read32(const unsigned char *p) {
  return (uint32_t(p[0]) << 24) | (uint32_t(p[1]) << 16) | (uint32_t(p[2]) << 8) | p[3];
}

// Inspect the file type box, including compatible brands. AVFoundation also
// accepts QuickTime movies, so codec descriptions alone aren't sufficient.
inline bool mp4Header(FILE *file) {
  unsigned char box[8];
  while (fread(box, 1, 8, file) == 8) {
    uint64_t length = read32(box);
    uint64_t header = 8;
    if (length == 1) {
      unsigned char extended[8];
      if (fread(extended, 1, 8, file) != 8) return false;
      length = (uint64_t(read32(extended)) << 32) | read32(extended + 4);
      header = 16;
    }
    if (length < header || length > INT64_MAX) return false;
    auto type = box + 4;
    if (memcmp(type, "ftyp", 4)) {
      if (memcmp(type, "free", 4) && memcmp(type, "skip", 4) && memcmp(type, "wide", 4))
        return false;
      if (fseeko(file, length - header, SEEK_CUR)) return false;
      continue;
    }
    if (length < header + 8 || length % 4) return false;
    for (uint64_t pos = header; pos < length; pos += 4) {
      char brand[4];
      if (fread(brand, 1, 4, file) != 4) return false;
      if (pos == header + 4) continue; // minor version
      if (pos == header && (!memcmp(brand, "qt  ", 4) || !memcmp(brand, "3g", 2))) return false;
      if (!memcmp(brand, "isom", 4) || !memcmp(brand, "mp41", 4) ||
          !memcmp(brand, "mp42", 4) || !memcmp(brand, "avc1", 4) ||
          !memcmp(brand, "M4V ", 4) || (!memcmp(brand, "iso", 3) &&
          brand[3] >= '2' && brand[3] <= '9')) return true;
    }
    return false;
  }
  return false;
}
}
