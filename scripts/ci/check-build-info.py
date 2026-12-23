#!/usr/bin/env python3
"""Checks the RNFF_BUILD_INFO line the example app logs at start-up: every
FFmpeg library loaded and reports LGPL 2.1-or-later, and every component the
package promises (restricted media operations) is present.

    check-build-info.py <device-log-file>
"""
import json
import os
import sys

MARKER = "RNFF_BUILD_INFO "
LICENSE = "LGPL version 2.1 or later"
LIBRARIES = ["avutil", "swresample", "swscale", "avcodec", "avformat", "avfilter"]


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    with open(sys.argv[1], encoding="utf-8", errors="replace") as f:
        lines = [line for line in f if MARKER in line]
    if not lines:
        print("error: no RNFF_BUILD_INFO line in the log", file=sys.stderr)
        return 1
    text = lines[-1].split(MARKER, 1)[1]
    try:
        # raw_decode ignores whatever the log appends after the JSON.
        info, _ = json.JSONDecoder().raw_decode(text[text.index("{"):])
    except ValueError as e:
        print(f"error: RNFF_BUILD_INFO is not valid JSON ({e}): {text[:300]}", file=sys.stderr)
        return 1

    plugin = os.environ.get("MEDIA_FORGE_FFMPEG") == "1"
    if info.get("videoExport") is not True or info.get("native") is not True or info.get("plugin") is not plugin:
        print("Unexpected native engine or plugin registration", file=sys.stderr)
        return 1
    if not plugin:
        print("OK: native engine verified with no FFmpeg plugin")
        return 0
    problems = []
    if info.get("license") != LICENSE:
        problems.append(f"license is {info.get('license')!r}")
    libraries = info.get("libraries", {})
    for name in LIBRARIES:
        lib = libraries.get(name)
        if lib is None:
            problems.append(f"lib{name} is missing")
        elif lib.get("license") != LICENSE:
            problems.append(f"lib{name} reports license {lib.get('license')!r}")
    components = info.get("components", {})
    if not components:
        problems.append("no components reported")
    for name, present in sorted(components.items()):
        if present is not True:
            problems.append(f"{name} is missing from the build")

    print(f"FFmpeg {info.get('ffmpegVersion')}: " + ", ".join(
        f"lib{n} {libraries[n]['version']}" for n in LIBRARIES if n in libraries))
    print("components: " + ", ".join(n for n, p in sorted(components.items()) if p is True))
    if problems:
        for p in problems:
            print(f"error: {p}", file=sys.stderr)
        return 1
    print(f"OK: all {len(LIBRARIES)} libraries report {LICENSE}; "
          f"all {len(components)} components present")
    return 0


if __name__ == "__main__":
    sys.exit(main())
