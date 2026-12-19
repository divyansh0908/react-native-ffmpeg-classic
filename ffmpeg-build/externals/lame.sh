# LAME (LGPL-2.0-or-later): MP3 encoder, used by FFmpeg's libmp3lame encoder.
# The release tarball ships a generated configure script, so no autotools are
# needed. Only the encoder library is built: no frontend, and no mpg123-based
# decoder. Sourced by lib/externals.sh.

build_lame() {  # <src> <build> <prefix>
  local src="$1" build="$2" prefix="$3"
  mkdir -p "$build"
  cd "$build"
  "$src/configure" \
    --host="$T_HOST" \
    --prefix="$prefix" \
    --disable-shared \
    --enable-static \
    --with-pic \
    --disable-frontend \
    --disable-decoder \
    --disable-analyzer-hooks \
    --disable-gtktest \
    --disable-dependency-tracking \
    CC="$T_CC" \
    CFLAGS="$T_CFLAGS -O2 $EXT_CFLAGS" \
    LDFLAGS="$T_CFLAGS" \
    AR="$T_AR" \
    RANLIB="$T_RANLIB" \
    NM="$T_NM" \
    STRIP="$T_STRIP"
  make -j"$JOBS"
  make install
}
