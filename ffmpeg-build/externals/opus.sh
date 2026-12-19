# Opus (BSD-3-Clause): used by FFmpeg's libopus encoder and decoder.
# The neural-network extensions (DRED, OSCE) stay off, as upstream defaults
# them. Sourced by lib/externals.sh.

build_opus() {  # <src> <build> <prefix>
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
    -DBUILD_TESTING=OFF \
    -DOPUS_BUILD_SHARED_LIBRARY=OFF \
    -DOPUS_BUILD_TESTING=OFF \
    -DOPUS_BUILD_PROGRAMS=OFF \
    -DOPUS_DRED=OFF \
    -DOPUS_OSCE=OFF \
    -DOPUS_INSTALL_PKG_CONFIG_MODULE=ON \
    -DOPUS_INSTALL_CMAKE_CONFIG_MODULE=OFF
  cmake --build "$build" -j "$JOBS"
  cmake --install "$build"
}
