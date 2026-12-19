# Per-target toolchains, shared by the FFmpeg builds and the external
# libraries. Source after common.sh.
#
#   android_toolchain_init      once, before any Android target
#   target_android <abi>        arm64-v8a | armeabi-v7a | x86_64 | x86
#   target_ios <slice>          ios-arm64 | ios-arm64-simulator | ios-x86_64-simulator
#
# A target_* call sets:
#   T_PLATFORM T_NAME T_DIR     android|ios, the ABI or slice, $WORK/<platform>/<name>
#   T_CC T_CXX T_AR T_RANLIB T_NM T_STRIP
#                               tool commands; may be several words, never a
#                               build-machine path (FFmpeg records them)
#   T_CFLAGS                    flags every C compile and link needs
#   T_HOST                      autoconf --host
#   T_FF_ARCH T_FF_FLAGS        FFmpeg --arch, and other per-target configure flags
#   T_MESON_SYSTEM T_MESON_SUBSYSTEM T_MESON_KERNEL T_MESON_CPU_FAMILY T_MESON_CPU
#   T_CMAKE_ARGS                array: how CMake targets this ABI or slice
#   T_NASM                      1 when the target's x86 assembly needs nasm

android_toolchain_init() {
  local host_tag
  case "$(uname -s)" in
    Linux) host_tag=linux-x86_64 ;;
    Darwin) host_tag=darwin-x86_64 ;;  # the NDK ships universal binaries under this name
    *) die "unsupported build host $(uname -s)" ;;
  esac
  NDK="$ANDROID_HOME/ndk/$ANDROID_NDK_VERSION"
  TC="$NDK/toolchains/llvm/prebuilt/$host_tag"
  [ -x "$TC/bin/clang" ] || die "NDK $ANDROID_NDK_VERSION not found at $NDK (run scripts/setup-dev-env.sh)"
  # Everything calls the NDK tools by bare name, so FFmpeg's recorded
  # configure line names no path on this machine.
  export PATH="$TC/bin:$PATH"
}

target_android() {
  local triple
  T_PLATFORM=android
  T_NAME="$1"
  T_DIR="$WORK/android/$1"
  T_FF_FLAGS=""
  T_NASM=0
  case "$1" in
    arm64-v8a)
      triple=aarch64-linux-android; T_FF_ARCH=aarch64; T_FF_FLAGS="--cpu=armv8-a"
      T_MESON_CPU_FAMILY=aarch64; T_MESON_CPU=aarch64 ;;
    armeabi-v7a)
      triple=armv7a-linux-androideabi; T_FF_ARCH=arm; T_FF_FLAGS="--cpu=armv7-a --enable-neon"
      T_MESON_CPU_FAMILY=arm; T_MESON_CPU=armv7 ;;
    x86_64)
      triple=x86_64-linux-android; T_FF_ARCH=x86_64; T_NASM=1
      T_MESON_CPU_FAMILY=x86_64; T_MESON_CPU=x86_64 ;;
    x86)
      # 32-bit x86 assembly in FFmpeg needs text relocations, which Android
      # refuses to load.
      triple=i686-linux-android; T_FF_ARCH=x86; T_FF_FLAGS="--cpu=i686 --disable-asm"; T_NASM=1
      T_MESON_CPU_FAMILY=x86; T_MESON_CPU=i686 ;;
    *) die "unknown Android ABI $1" ;;
  esac
  T_HOST="$triple"
  T_CC="${triple}${ANDROID_API}-clang"
  T_CXX="${triple}${ANDROID_API}-clang++"
  T_AR=llvm-ar
  T_RANLIB=llvm-ranlib
  T_NM=llvm-nm
  T_STRIP=llvm-strip
  T_CFLAGS=""
  T_MESON_SYSTEM=android
  T_MESON_SUBSYSTEM=android
  T_MESON_KERNEL=linux
  T_CMAKE_ARGS=(
    "-DCMAKE_TOOLCHAIN_FILE=$NDK/build/cmake/android.toolchain.cmake"
    "-DANDROID_ABI=$1"
    "-DANDROID_PLATFORM=android-$ANDROID_API"
  )
}

target_ios() {
  local sdk arch target
  T_PLATFORM=ios
  T_NAME="$1"
  T_DIR="$WORK/ios/$1"
  T_FF_FLAGS=""
  T_NASM=0
  case "$1" in
    ios-arm64)
      sdk=iphoneos; arch=arm64; target="arm64-apple-ios$IOS_MIN"
      T_FF_ARCH=aarch64; T_MESON_CPU_FAMILY=aarch64; T_MESON_SUBSYSTEM=ios ;;
    ios-arm64-simulator)
      sdk=iphonesimulator; arch=arm64; target="arm64-apple-ios$IOS_MIN-simulator"
      T_FF_ARCH=aarch64; T_MESON_CPU_FAMILY=aarch64; T_MESON_SUBSYSTEM=ios-simulator ;;
    ios-x86_64-simulator)
      sdk=iphonesimulator; arch=x86_64; target="x86_64-apple-ios$IOS_MIN-simulator"
      T_FF_ARCH=x86_64; T_MESON_CPU_FAMILY=x86_64; T_MESON_SUBSYSTEM=ios-simulator; T_NASM=1 ;;
    *) die "unknown iOS slice $1" ;;
  esac
  xcrun --sdk "$sdk" --show-sdk-path >/dev/null || die "Xcode has no $sdk SDK"
  # xcrun finds the tool and hands it the SDK through SDKROOT, so no Xcode
  # path ever appears in a command line (FFmpeg records its own). Exporting
  # SDKROOT instead would also retarget FFmpeg's host compiler.
  T_SDK="$sdk"
  T_CC="xcrun --sdk $sdk clang"
  T_CXX="xcrun --sdk $sdk clang++"
  T_AR="xcrun --sdk $sdk ar"
  T_RANLIB="xcrun --sdk $sdk ranlib"
  T_NM="xcrun --sdk $sdk nm"
  T_STRIP="xcrun --sdk $sdk strip"
  T_CFLAGS="-target $target"
  T_HOST="$( [ "$arch" = arm64 ] && echo aarch64 || echo x86_64 )-apple-darwin"
  T_MESON_SYSTEM=darwin
  T_MESON_KERNEL=xnu
  T_MESON_CPU="$arch"
  T_CMAKE_ARGS=(
    "-DCMAKE_SYSTEM_NAME=iOS"
    "-DCMAKE_OSX_SYSROOT=$sdk"
    "-DCMAKE_OSX_ARCHITECTURES=$arch"
    "-DCMAKE_OSX_DEPLOYMENT_TARGET=$IOS_MIN"
  )
}

target_check_tools() {
  if [ "$T_NASM" = 1 ]; then
    command -v nasm >/dev/null || die "$T_NAME needs nasm (Ubuntu: sudo apt install nasm; macOS: brew install nasm)"
  fi
  command -v pkg-config >/dev/null || die "pkg-config not found (Ubuntu: sudo apt install pkg-config; macOS: brew install pkgconf)"
}
