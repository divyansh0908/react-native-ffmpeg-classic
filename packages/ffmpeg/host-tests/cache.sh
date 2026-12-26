# FFmpeg configure and stage symlinks record absolute paths. Keep host
# builds separate when either the workspace or source checkout moves.
cache_key="$(printf "%s\n" "$WORK" "$SRC" | cksum | cut -d" " -f1)"
