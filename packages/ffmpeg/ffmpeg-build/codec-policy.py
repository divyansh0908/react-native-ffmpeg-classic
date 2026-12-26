"""Fail on any missing or extra FFmpeg media component, including auto-selects."""
from pathlib import Path
import re
import sys

flags = Path(__file__).with_name("variants").joinpath("restricted.flags").read_text()
# Automatically selected by FFmpeg with the reviewed filters.
expected = set()
if "CONFIG_FFMPEG 1" in Path(sys.argv[1]).with_name("config.h").read_text():
    expected.update({"ALPHAMERGE_FILTER", "ROTATE_FILTER"})
for kind, names in re.findall(r"^--enable-(\w+)=(\S+)$", flags, re.M):
    expected.update(f"{name}_{kind}".upper() for name in names.split(","))
actual = set(re.findall(r"^#define CONFIG_(\w+) 1$", Path(sys.argv[1]).read_text(), re.M))
if actual != expected:
    sys.exit(f"Missing {sorted(expected-actual)}, unexpected {sorted(actual-expected)}")
print(f"Verified {len(actual)} restricted media components")
