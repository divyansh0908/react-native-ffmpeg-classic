#!/usr/bin/env python3
"""Zips a directory reproducibly: sorted entries, a fixed timestamp, and file
modes kept (an iOS framework binary keeps its executable bit). Symbolic links
are refused, since a release archive must hold plain files only.

    zipdir.py <out.zip> <base-dir> <dir-inside-base>

With "." as <dir-inside-base>, the entries are the contents of <base-dir>
itself, with no top-level directory.
"""
import os
import sys
import zipfile

FIXED_TIME = (1980, 1, 1, 0, 0, 0)  # the earliest time a zip entry can hold


def main() -> int:
    if len(sys.argv) != 4:
        print(__doc__, file=sys.stderr)
        return 2
    out, base, top = sys.argv[1:]
    root = base if top == "." else os.path.join(base, top)
    if not os.path.isdir(root):
        print(f"zipdir: {root} is not a directory", file=sys.stderr)
        return 1

    entries = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames.sort()
        for name in sorted(dirnames + filenames):
            path = os.path.join(dirpath, name)
            if os.path.islink(path):
                print(f"zipdir: refusing symbolic link {path}", file=sys.stderr)
                return 1
            entries.append(path)
    entries.sort(key=lambda p: os.path.relpath(p, base))
    if not entries:
        print(f"zipdir: {root} is empty", file=sys.stderr)
        return 1

    tmp = out + ".part"
    with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for path in entries:
            arcname = os.path.relpath(path, base).replace(os.sep, "/")
            mode = os.stat(path).st_mode
            if os.path.isdir(path):
                info = zipfile.ZipInfo(arcname + "/", FIXED_TIME)
                info.external_attr = ((0o40755) << 16) | 0x10  # directory
                info.create_system = 3
                z.writestr(info, b"")
            else:
                info = zipfile.ZipInfo(arcname, FIXED_TIME)
                info.external_attr = ((0o100755 if mode & 0o111 else 0o100644) << 16)
                info.compress_type = zipfile.ZIP_DEFLATED
                info.create_system = 3  # Unix, so the modes above are honoured
                with open(path, "rb") as f:
                    z.writestr(info, f.read(), compresslevel=9)
    os.replace(tmp, out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
