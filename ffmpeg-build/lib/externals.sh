# Builds the external libraries for the current target (call target_android
# or target_ios first) as static, PIC archives in $T_DIR/externals, with their
# pkg-config files in $T_DIR/externals/lib/pkgconfig. Source after toolchain.sh.
#
# Every library is LGPL-2.1-compatible (see versions.env) and ends up inside
# the FFmpeg shared libraries, whose version scripts keep its symbols hidden.

for _f in "$HERE"/externals/*.sh; do source "$_f"; done
unset _f

# run_step <log> <what> <command...>: runs the command with its output in <log>,
# and on failure shows the end of the log and stops. The command runs in a
# subshell with its own `set -e`: a function called as `f || die` would run
# with errexit off, so a failing step inside it would go unnoticed.
run_step() {
  local logf="$1" what="$2" rc
  shift 2
  set +e
  ( set -e; "$@" ) > "$logf" 2>&1
  rc=$?
  set -e
  if [ "$rc" -ne 0 ]; then
    tail -n 80 "$logf" >&2
    die "$what failed (full log: $logf)"
  fi
}

# Words -> a meson array body: 'a', 'b'
meson_list() {
  local out="" w
  for w in "$@"; do out="$out${out:+, }'$w'"; done
  printf '%s' "$out"
}

build_externals() {
  local prefix="$T_DIR/externals" work="$T_DIR/ext-build" stamp
  # Rebuild everything when the target, a pinned version or any build script
  # changes; otherwise reuse the last build.
  stamp="$( { echo "$T_NAME"; cat "$HERE/versions.env" "$HERE/lib/toolchain.sh" "$HERE/lib/externals.sh" "$HERE"/externals/*.sh; } | sha256_of /dev/stdin )"
  if [ "$(cat "$prefix/.rnff-stamp" 2>/dev/null || true)" = "$stamp" ]; then
    log "External libraries for $T_NAME are up to date"
    return 0
  fi
  rm -rf "$prefix" "$work"
  mkdir -p "$prefix" "$work"

  # Applies to every external compile. -ffile-prefix-map keeps this machine's
  # paths out of the objects (assert messages, debug info).
  EXT_CFLAGS="-DNDEBUG -fPIC -ffile-prefix-map=$WORK/="

  fetch_meson
  fetch_tarball "dav1d-$DAV1D_VERSION" "$DAV1D_URL" "$DAV1D_SHA256"
  fetch_tarball "lame-$LAME_VERSION" "$LAME_URL" "$LAME_SHA256"
  fetch_tarball "opus-$OPUS_VERSION" "$OPUS_URL" "$OPUS_SHA256"
  fetch_tarball "libwebp-$WEBP_VERSION" "$WEBP_URL" "$WEBP_SHA256"

  log "dav1d $DAV1D_VERSION / $T_NAME"
  run_step "$work/dav1d.log" "dav1d for $T_NAME" build_dav1d "$WORK/src/dav1d-$DAV1D_VERSION" "$work/dav1d" "$prefix"
  log "LAME $LAME_VERSION / $T_NAME"
  run_step "$work/lame.log" "LAME for $T_NAME" build_lame "$WORK/src/lame-$LAME_VERSION" "$work/lame" "$prefix"
  log "Opus $OPUS_VERSION / $T_NAME"
  run_step "$work/opus.log" "Opus for $T_NAME" build_opus "$WORK/src/opus-$OPUS_VERSION" "$work/opus" "$prefix"
  log "libwebp $WEBP_VERSION / $T_NAME"
  run_step "$work/webp.log" "libwebp for $T_NAME" build_webp "$WORK/src/libwebp-$WEBP_VERSION" "$work/webp" "$prefix"

  check_externals "$prefix"
  echo "$stamp" > "$prefix/.rnff-stamp"
}

check_externals() {
  local prefix="$1" f
  for f in libdav1d.a libmp3lame.a libopus.a libwebp.a libwebpmux.a libsharpyuv.a; do
    [ -f "$prefix/lib/$f" ] || die "external build did not install lib/$f"
  done
  # A shared copy would win over the static one at FFmpeg's link step.
  for f in "$prefix"/lib/*.so* "$prefix"/lib/*.dylib; do
    if [ -e "$f" ]; then die "external build installed a shared library: $f"; fi
  done
  PKG_CONFIG_LIBDIR="$prefix/lib/pkgconfig" PKG_CONFIG_PATH="" \
    pkg-config --exists --print-errors "dav1d >= 1.0.0" "opus" "libwebp >= 0.2.0" "libwebpmux >= 0.4.0" ||
    die "pkg-config cannot resolve the external libraries in $prefix"
}
