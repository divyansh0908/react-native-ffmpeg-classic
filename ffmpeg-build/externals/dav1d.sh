# dav1d (BSD-2-Clause): AV1 decoder, used by FFmpeg's libdav1d decoder.
# Builds with meson only; the cross file comes from the T_* toolchain values.
# Sourced by lib/externals.sh.

build_dav1d() {  # <src> <build> <prefix>
  local src="$1" build="$2" prefix="$3"
  local cross="$build.cross.ini"
  mkdir -p "$build"
  {
    echo "[binaries]"
    # shellcheck disable=SC2086  # T_* tool commands are deliberately word-split
    echo "c = [$(meson_list $T_CC)]"
    echo "ar = [$(meson_list $T_AR)]"
    echo "strip = [$(meson_list $T_STRIP)]"
    if [ "$T_NASM" = 1 ]; then echo "nasm = 'nasm'"; fi
    echo "[built-in options]"
    echo "c_args = [$(meson_list $T_CFLAGS $EXT_CFLAGS)]"
    echo "c_link_args = [$(meson_list $T_CFLAGS)]"
    echo "[properties]"
    echo "needs_exe_wrapper = true"   # never try to run target binaries here
    echo "[host_machine]"
    echo "system = '$T_MESON_SYSTEM'"
    echo "subsystem = '$T_MESON_SUBSYSTEM'"
    echo "kernel = '$T_MESON_KERNEL'"
    echo "cpu_family = '$T_MESON_CPU_FAMILY'"
    echo "cpu = '$T_MESON_CPU'"
    echo "endian = 'little'"
  } > "$cross"
  cat "$cross"

  $MESON setup "$build" "$src" \
    --cross-file "$cross" \
    --prefix "$prefix" \
    --libdir lib \
    --buildtype release \
    --default-library static \
    -Db_staticpic=true \
    -Db_ndebug=true \
    -Denable_tools=false \
    -Denable_tests=false \
    -Denable_examples=false \
    -Denable_docs=false
  $MESON compile -C "$build" -j "$JOBS"
  $MESON install -C "$build"
}
