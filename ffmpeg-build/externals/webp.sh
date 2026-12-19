# libwebp (BSD-3-Clause, plus Google's patent grant): used by FFmpeg's
# libwebp and libwebp_anim encoders. Only the libraries are built (libwebp,
# libsharpyuv and libwebpmux), none of the tools. Sourced by lib/externals.sh.

build_webp() {  # <src> <build> <prefix>
  local src="$1" build="$2" prefix="$3"
  cmake -S "$src" -B "$build" \
    "${T_CMAKE_ARGS[@]}" \
    -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_INSTALL_PREFIX="$prefix" \
    -DCMAKE_INSTALL_LIBDIR=lib \
    -DCMAKE_INSTALL_INCLUDEDIR=include \
    -DCMAKE_POSITION_INDEPENDENT_CODE=ON \
    -DCMAKE_C_FLAGS="$EXT_CFLAGS" \
    -DBUILD_SHARED_LIBS=OFF \
    -DWEBP_BUILD_ANIM_UTILS=OFF \
    -DWEBP_BUILD_CWEBP=OFF \
    -DWEBP_BUILD_DWEBP=OFF \
    -DWEBP_BUILD_GIF2WEBP=OFF \
    -DWEBP_BUILD_IMG2WEBP=OFF \
    -DWEBP_BUILD_VWEBP=OFF \
    -DWEBP_BUILD_WEBPINFO=OFF \
    -DWEBP_BUILD_WEBPMUX=OFF \
    -DWEBP_BUILD_EXTRAS=OFF \
    -DWEBP_BUILD_FUZZTEST=OFF \
    -DWEBP_BUILD_LIBWEBPMUX=ON
  cmake --build "$build" -j "$JOBS"
  cmake --install "$build"

  # Fix the pkg-config files for static linking (FFmpeg links with
  # `pkg-config --static`):
  # - libwebp's CMake drops -lm when its test program links without it, which
  #   happens with the NDK even though libsharpyuv's log()/pow() calls need it.
  # - On Android it also compiles the NDK's cpufeatures helper (BSD-2-Clause,
  #   Android Open Source Project) into a static library of its own that no
  #   .pc file mentions; libsharpyuv and libwebp call it.
  local extra="-lm"
  if [ "$T_PLATFORM" = android ]; then
    [ -f "$prefix/lib/libcpufeatures-webp.a" ] || { echo "libcpufeatures-webp.a missing" >&2; return 1; }
    extra="-lcpufeatures-webp -ldl -lm"
  fi
  pc_add_private "$prefix/lib/pkgconfig/libsharpyuv.pc" "$extra"
  pc_add_private "$prefix/lib/pkgconfig/libwebp.pc" "$extra"
}

# pc_add_private <file.pc> <flags>: adds flags to the Libs.private line.
pc_add_private() {
  local pc="$1" flags="$2"
  [ -f "$pc" ] || { echo "$pc missing" >&2; return 1; }
  if grep -q '^Libs\.private:' "$pc"; then
    sed "s/^Libs\.private:/Libs.private: $flags/" "$pc" > "$pc.new"
  else
    { cat "$pc"; echo "Libs.private: $flags"; } > "$pc.new"
  fi
  mv "$pc.new" "$pc"
  grep -q "^Libs\.private: $flags" "$pc" || { echo "could not patch $pc" >&2; return 1; }
}
