# react-native-ffmpeg-classic: implementation plan

An LGPL-only FFmpeg build packaged as a React Native library. The native side is a
**pure C++ Turbo Native Module**: one C++ codebase for iOS and Android, built against
prebuilt FFmpeg binaries.

Written 2026-12-18. Facts marked **[verified]** were checked against the source of
React Native `v0.89.0` and FFmpeg `n9.1`, or against official docs on that date.
Anything else is a design decision or something Phase 0 must prove.

---

## 0. Key decisions

| Topic | Decision |
|---|---|
| FFmpeg version | Pin tag `n9.1` (released 2026-11-20; latest stable). Stay on the 9.1.x branch: the fftools patches are tied to one branch. |
| License | **LGPL v2.1 or later.** Never pass `--enable-gpl`, `--enable-nonfree` or `--enable-version3`. Version 3 would make the build LGPLv3, which is harder to reconcile with the App Store. |
| Linking | **Dynamic only.** Android: `.so` files. iOS: dynamic `.framework`s inside XCFrameworks. |
| React Native | New Architecture only. **Minimum RN 0.87**: that is the first version where the app's Gradle plugin runs codegen for a library that has no Gradle module **[verified]**. RN 0.87–0.89 are the versions supported today. |
| Native module type | Pure C++ TurboModule (`NativeFFmpegClassicCxxSpec<T>`). No Kotlin and no Swift; one small Objective-C++ provider class on iOS. |
| API surface | `execute(args[])` runs the real `ffmpeg` CLI in-process (patched fftools). `probe(path)` is implemented directly with libavformat. Events: `onLog`, `onProgress`. |
| H.264/HEVC encoding | Hardware encoders only: `h264_videotoolbox`/`hevc_videotoolbox` on iOS and `h264_mediacodec`/`hevc_mediacodec` on Android **[verified in n9.1]**. x264/x265 are GPL and stay out. |
| Binaries | Not shipped in the npm tarball. They are downloaded at build time from GitHub Releases and checked against SHA-256 values pinned in the npm package. An env var can point the build at local binaries instead. |
| Ubuntu + iOS | Everything except the iOS binary builds and the iOS app builds runs on Ubuntu. iOS work runs on a macOS CI runner. You need a Mac (owned or rented) to debug on a device. See section 2. |

---

## 1. "No license needed" isn't quite right: what LGPL actually requires

A build without GPL or nonfree parts is **redistributable**. It is not free of
obligations. I'm not a lawyer, so have counsel review this before you ship.

### 1.1 Obligations you (the library author) must meet

FFmpeg's legal checklist (ffmpeg.org/legal.html), applied here:

1. Configure with neither `--enable-gpl` nor `--enable-nonfree`. Also avoid
   `--enable-version3`, to stay on LGPL 2.1.
2. Link dynamically.
3. For **every binary release**, publish the exact FFmpeg source, your patches
   (`git diff > changes.diff`), and the exact configure lines. Host them next to the
   binaries as a tarball, attached to the same GitHub Release.
4. Library names may get a suffix or prefix (`libavcodec_rnff.so` is fine). Don't rename
   them to something unrelated.
5. Repeat the checks for every external library you compile in, and ship their
   license texts too (BSD licenses require reproducing the copyright notice).
6. The patched fftools code is LGPL (the `fftools/ffmpeg.c` header says "GNU Lesser
   General Public License" **[verified]**). Build it as **its own shared library** so
   your wrapper (JS and C++ glue) can stay MIT.
7. **Don't copy code from ffmpeg-kit.** Its code is LGPL-3.0, and copying it would pull
   your fftools library up to v3. Read it for ideas only. (ffmpeg-kit was retired in
   2025 and its binaries were taken down, which is the gap this library fills.)

### 1.2 Obligations your users (app developers) inherit, for the README

- Credit: "This software uses libraries from the FFmpeg project under the LGPLv2.1",
  with a link to the source, in the app's About or Licenses screen.
- **App Store EULA conflict:** LGPL 2.1 §6 requires allowing reverse engineering to
  debug modifications. Apple's standard EULA forbids reverse engineering. App
  developers usually provide a custom EULA in App Store Connect. Flag this to them;
  don't hide it.
- Ship the `THIRD_PARTY_NOTICES` file you generate (section 9).

### 1.3 Patents (separate from copyright)

LGPL covers copyright only. H.264, HEVC and AAC are covered by patent pools in some
countries, including FFmpeg's own software **decoders**. The hardware
encoders/decoders (VideoToolbox, MediaCodec) are licensed by the OS or device
vendor. Provide a build variant that drops the patent-encumbered *software* codecs
(`--disable-decoder=h264,hevc,...`) for users who need it. Whether they need it is
their counsel's call.

### 1.4 Component allowlist (v1)

| Need | Use | License |
|---|---|---|
| AAC encode | FFmpeg native `aac`; iOS also `aac_at` | LGPL / system |
| MP3 encode | `libmp3lame` | LGPL |
| Opus encode | `libopus` (the native Opus encoder is experimental) | BSD-3 |
| AV1 decode | `libdav1d` | BSD-2 |
| WebP encode (thumbnails, animated) | `libwebp` | BSD-3 |
| H.264/HEVC/VP8/VP9/MPEG-4/AV1 decode, PNG/JPEG/GIF encode, all muxers/demuxers | FFmpeg native | LGPL |
| H.264/HEVC encode | VideoToolbox / MediaCodec | system |
| zlib | system (NDK and iOS SDK) | zlib |

**Never enable.** These are FFmpeg 9.1's own configure lists **[verified]**:
- GPL: `avisynth frei0r libcdio libdavs2 libdvdnav libdvdread librubberband libvidstab libx264 libx265 libxavs libxavs2 libxvid`
- nonfree: `decklink libfdk_aac libfdk_xhe_aac libmpeghdec`
- version3 (LGPLv3): `gmp libaribb24 libastcenc liblensfun libopencore_amrnb libopencore_amrwb libvo_amrwbenc mbedtls rkmpp`

**GPL-only filters** are silently skipped in an LGPL build, so tell users they won't
work: `blackframe boxblur colormatrix cover_rect cropdetect delogo eq find_rect fspp
histeq hqdn3d interlace kerndeint mcdeint mpdecimate mptestsrc nnedi owdenoise
perspective phase pp7 pullup repeatfields sab signature smartblur spp stereo3d
super2xsai tinterlace uspp vaguedenoiser` **[verified, n9.1 configure]**.

**Deferred to later phases:** TLS/HTTPS (see §11), libass/freetype subtitles and
drawtext, libvpx (VP8/VP9 *encoding*), libaom/SVT-AV1.

---

## 2. Ubuntu and iOS: what runs where

**What blocks you on Ubuntu:** compiling for iOS needs Apple's iOS SDK, which ships
only inside Xcode, which runs only on macOS. Cross-toolchains such as osxcross and
cctools-port exist, but Apple's Xcode/SDK license allows use only on Apple-branded
computers. Even with such a toolchain you still couldn't build the React Native iOS
app, run the simulator, sign, or debug. Don't go that way.

| Task | Ubuntu | Needs macOS |
|---|---|---|
| TypeScript, codegen spec, JS tests | ✅ | |
| Shared C++ engine and patched fftools (host build plus tests with ASan, TSan, UBSan) | ✅ (most bugs get caught here) | |
| FFmpeg Android builds (all 4 ABIs) | ✅ | |
| Android example app, emulator, device, E2E tests | ✅ | |
| FFmpeg iOS builds and XCFramework packaging | | ✅ (CI runner) |
| iOS example app build and simulator E2E | | ✅ (CI runner) |
| iOS on-device debugging (Xcode, lldb, Instruments) | | ✅ (a real Mac) |
| TestFlight distribution | EAS Build can do it from Ubuntu (cloud Mac) | or a Mac |

**Recommended setup:**
1. **Phases 0–3:** work on Ubuntu. iOS runs entirely in **GitHub Actions macOS
   runners** (Xcode 26) through scripted, reproducible jobs. Public repos get these
   runners free. Private repos pay much more for macOS minutes than for Linux.
2. **By Phase 4,** get access to a Mac for device debugging. The cheapest option is
   a used Apple-silicon Mac mini. Cloud Macs work too; AWS EC2 Mac, for example, has a
   24-hour minimum allocation.
3. You need an Apple Developer Program membership ($99/yr) for TestFlight, and for
   device builds that last longer than the 7-day free-provisioning limit.

Apple rules that apply when you ship **[verified]**:
- Since 2026-04-28, App Store uploads must be built with **Xcode 26 / iOS 26 SDK**.
  Build the XCFrameworks with the same Xcode major version.
- Apps must declare required-reason APIs, including those used by third-party SDKs.
  See §6.5.

---

## 3. Architecture

```
┌──────────────────────── JS (TypeScript) ────────────────────────┐
│ src/index.ts   FFmpeg.execute(args, {onLog,onProgress}) → Session │
│                FFmpeg.probe(path) → MediaInfo, getBuildInfo()     │
│ src/NativeFFmpegClassic.ts   codegen spec (TurboModule)           │
└───────────────────────────────┬─────────────────────────────────┘
                                │ JSI (codegen'd NativeFFmpegClassicCxxSpec)
┌───────────────────────────────▼─────────────────────────────────┐
│ cpp/NativeFFmpegClassic.{h,cpp}   thin JSI glue (MIT)             │
│ cpp/engine/  Engine (process-wide singleton)                      │
│   • serial session queue (fftools has global state)               │
│   • cancel, log fan-out + batching, progress throttling           │
│   • Probe (libavformat API, concurrent, own thread pool)          │
│ cpp/platform/android_jni.cpp   JavaVM → av_jni_set_java_vm        │
└───────────────┬─────────────────────────────┬───────────────────┘
                │ dynamic link                │ dynamic link
┌───────────────▼───────────┐   ┌─────────────▼───────────────────┐
│ libfftools_rnff (LGPL)    │──▶│ FFmpeg libs (LGPL)              │
│ patched ffmpeg.c & co     │   │ avutil swresample swscale       │
│ ffmpeg_execute(argc,argv) │   │ avcodec avformat avfilter       │
│ ffmpeg_cancel()           │   │ (+ dav1d/lame/opus/webp static  │
│ report/log callbacks      │   │  inside them, symbols hidden)   │
└───────────────────────────┘   └─────────────────────────────────┘
   Android: lib*_rnff.so per ABI      iOS: *.xcframework (dynamic)
```

**Why the engine is a process-wide singleton:** fftools keeps its state in C globals,
and `av_log_set_callback` is global too. A JS reload destroys and recreates the
TurboModule, but a running FFmpeg job doesn't stop on its own. The engine outlives
module instances. Each module instance subscribes and unsubscribes, and cancels its
own sessions in the destructor.

### 3.1 Repository layout

```
react-native-ffmpeg-classic/
├── package.json                 # codegenConfig, peerDeps react-native >=0.87
├── react-native.config.js       # Android pure-C++ autolinking (§5.1)
├── RNFFmpegClassic.podspec      # iOS (§6.1)
├── src/                         # TS: spec + public API
├── cpp/                         # shared C++ (module glue + engine)
├── android/CMakeLists.txt       # NO build.gradle / AndroidManifest.xml on purpose
├── ios/FFmpegClassicModuleProvider.{h,mm}
├── prebuilt.json                # binary URLs + SHA-256 per platform/variant
├── ffmpeg-build/                # NOT published to npm
│   ├── versions.env             # FFmpeg tag, external lib tags, NDK, Xcode
│   ├── patches/fftools/*.patch
│   ├── externals/{lame,opus,dav1d,webp}.sh
│   ├── build-android.sh  build-ios.sh  build-host.sh
│   ├── package-xcframeworks.sh  license-gate.sh  notices.sh
├── host-tests/                  # Linux harness (GoogleTest) for engine + fftools
├── example/                     # RN 0.89 app
└── .github/workflows/           # android.yml, ios.yml (macOS), host.yml, release.yml
```

---

## 4. FFmpeg build configuration (shared rules)

1. Pin everything in `versions.env`: FFmpeg `n9.1`, each external library tag, NDK
   `28.2.13676358` (the version RN 0.89 pins **[verified]**), and the Xcode version.
   Verify source tarball checksums.
2. **`--disable-autodetect`, then enable each feature explicitly.** This stops
   configure from picking up libraries from the build host, the most common
   cross-compile mistake.
3. Build external libraries **static and PIC** first, then link them into the FFmpeg
   shared libs. Set `PKG_CONFIG_LIBDIR` to the externals' prefix only, never the
   host's.
4. `--disable-programs --disable-doc --disable-avdevice --disable-network` for v1.
5. **License gate** (`license-gate.sh`, run after every build, fails CI):
   - `avutil_license()` must return exactly `LGPL version 2.1 or later`. That's the
     string FFmpeg 9.1's configure produces when gpl, nonfree and version3 are all
     off **[verified]**.
   - `avcodec_configuration()` must not contain `enable-gpl`, `enable-nonfree` or
     `enable-version3`.
   - The external library list must match the allowlist exactly.
6. Keep unstripped copies so you can symbolicate crashes: dSYMs on iOS, Play Console
   native debug symbols on Android.
7. Offer two variants: `default` (curated codec/format/filter list) and `full`
   (everything that's LGPL-compatible). Measure their sizes in Phase 1 before you
   promise users any numbers.

---

## 5. Android

### 5.1 How the library hooks in (pure C++ dependency)

The library has **no `android/build.gradle` and no `AndroidManifest.xml`**, which
makes it a "pure C++ dependency". Then, on RN ≥ 0.87 **[verified]**:
- the **app's** React Native Gradle plugin runs codegen for the library's spec
  (`react_codegen_<libraryName>`)
- autolinking `add_subdirectory`s the library's CMake target into the app's
  `libappmodules.so` and generates the provider in `autolinking.cpp`:
  `if (moduleName == NativeFFmpegClassic::kModuleName) return std::make_shared<NativeFFmpegClassic>(jsInvoker);`
  The generated code is inside `namespace facebook::react`. **`cxxModuleHeaderName`
  is used as both the header file name and the class name [verified].**

```js
// react-native.config.js
module.exports = {
  dependency: {
    platforms: {
      android: {
        sourceDir: './android',
        libraryName: 'RNFFmpegClassicSpec',          // keep === codegenConfig.name
        cxxModuleCMakeListsPath: 'CMakeLists.txt',   // relative to sourceDir
        cxxModuleCMakeListsModuleName: 'rnffmpegclassic',
        cxxModuleHeaderName: 'NativeFFmpegClassic',  // header AND class name
      },
    },
  },
};
```

### 5.2 Building FFmpeg (works on Ubuntu)

ABIs: **all four** that the RN template builds by default: `arm64-v8a`,
`armeabi-v7a`, `x86_64`, `x86`. A missing ABI breaks the app's link step for that ABI.

```bash
TC=$ANDROID_HOME/ndk/28.2.13676358/toolchains/llvm/prebuilt/linux-x86_64
API=24   # RN 0.89 minSdk [verified]
./configure \
  --prefix="$OUT/arm64-v8a" \
  --target-os=android --arch=aarch64 --cpu=armv8-a --enable-cross-compile \
  --cc="$TC/bin/aarch64-linux-android$API-clang" \
  --cxx="$TC/bin/aarch64-linux-android$API-clang++" \
  --nm="$TC/bin/llvm-nm" --ar="$TC/bin/llvm-ar" \
  --ranlib="$TC/bin/llvm-ranlib" --strip="$TC/bin/llvm-strip" \
  --sysroot="$TC/sysroot" \
  --pkg-config=pkg-config --pkg-config-flags=--static \
  --extra-ldflags="-Wl,-z,max-page-size=16384" \
  --enable-shared --disable-static --enable-pic \
  --build-suffix=_rnff \
  --disable-autodetect --enable-zlib \
  --enable-jni --enable-mediacodec \
  --disable-programs --disable-doc --disable-avdevice --disable-network \
  --enable-libdav1d --enable-libmp3lame --enable-libopus --enable-libwebp
```

Per-ABI differences:
- `armeabi-v7a`: `--arch=arm --cpu=armv7-a --enable-neon`, cc `armv7a-linux-androideabi$API-clang`
- `x86_64`: `--arch=x86_64`, cc `x86_64-linux-android$API-clang`. Needs `nasm` installed.
- `x86`: `--arch=x86 --cpu=i686 --disable-asm`, cc `i686-linux-android$API-clang`.
  32-bit x86 asm produces text relocations, which Android rejects.

Notes:
- `--target-os=android` already makes the soname unversioned (`libavcodec_rnff.so`),
  which is what APK packaging needs **[verified]**.
- `--build-suffix=_rnff` prevents clashes when another SDK in the same app ships its
  own `libavcodec.so`.
- Don't enable `iconv` on Android: bionic only has it from API 28, and our minSdk is 24.
- Hide symbols from the bundled static libraries (`-Wl,--exclude-libs,ALL` when
  linking them in) so dav1d/opus symbols don't interpose with other libraries.

### 5.3 The 16 KB page-size rule (Google Play)

Apps with native code must support 16 KB pages. Google's developer page gives
**2027-02-01** as the date after which non-compliant app updates are blocked
**[verified]**. NDK r28+ aligns to 16 KB by default, but FFmpeg is built through its
own configure, so pass `-Wl,-z,max-page-size=16384` explicitly (as above) and **check
in CI**:
```bash
llvm-readelf -lW libavcodec_rnff.so | awk '/LOAD/ {print $NF}'   # every LOAD align must be 0x4000
llvm-readelf -d libavcodec_rnff.so | grep -q TEXTREL && exit 1
```
Also run the example app on an Android 16 KB-page emulator image.

### 5.4 The library's CMakeLists.txt (it runs inside the app's appmodules build)

```cmake
cmake_minimum_required(VERSION 3.18)          # file(ARCHIVE_EXTRACT)
project(rnffmpegclassic CXX)
include(${CMAKE_CURRENT_LIST_DIR}/prebuilt.cmake)   # download+verify, sets RNFF_DIR
                                                     # (honours $ENV{RNFF_PREBUILT_DIR})
foreach(lib avutil swresample swscale avcodec avformat avfilter fftools)
  add_library(rnff_${lib} SHARED IMPORTED)
  set_target_properties(rnff_${lib} PROPERTIES
    IMPORTED_LOCATION ${RNFF_DIR}/${ANDROID_ABI}/lib/lib${lib}_rnff.so)
endforeach()

file(GLOB_RECURSE SRC ${CMAKE_CURRENT_LIST_DIR}/../cpp/*.cpp)
add_library(rnffmpegclassic STATIC ${SRC})
target_compile_features(rnffmpegclassic PRIVATE cxx_std_20)
target_include_directories(rnffmpegclassic PUBLIC
  ${CMAKE_CURRENT_LIST_DIR}/../cpp ${RNFF_DIR}/${ANDROID_ABI}/include)
target_link_libraries(rnffmpegclassic
  react_codegen_RNFFmpegClassicSpec ReactAndroid::reactnative ReactAndroid::jsi
  fbjni::fbjni
  rnff_avutil rnff_swresample rnff_swscale rnff_avcodec rnff_avformat
  rnff_avfilter rnff_fftools)
```
- AGP (4.0 and later) packages IMPORTED `.so` targets into the APK automatically, so
  don't also put them in `jniLibs`, or you'll get "more than one file found" errors.
  *Prove this in Phase 0.*
- `prebuilt.cmake`: wrap the download in `file(LOCK ...)`, because AGP configures the
  ABIs in parallel. Use `file(DOWNLOAD ... EXPECTED_HASH SHA256=...)`, then extract
  into a per-version cache directory.
- Don't use npm `postinstall` to fetch binaries: pnpm (v10 and later) and Bun block
  dependency lifecycle scripts by default, and many teams turn them off.

### 5.5 JNI and MediaCodec from pure C++

- Our code is linked into `libappmodules.so` and isn't loaded with
  `System.loadLibrary`, so **`JNI_OnLoad` in our code will never run.** Instead, in
  the module constructor (it runs on the JS thread, which is attached to the JVM):
  `facebook::jni::Environment::current()->GetJavaVM(&vm); av_jni_set_java_vm(vm, nullptr);`
- With `--enable-jni --enable-mediacodec` you get `h264/hevc/mpeg4/vp8/vp9/av1_mediacodec`
  encoders and the matching decoders **[verified n9.1]**. Encoder quality and the
  options each device supports vary. Document a fallback (for example `mpeg4`).

### 5.6 File access

- v1 accepts absolute file paths (app cache/files directories). For `content://` URIs
  from pickers, document "copy to the cache directory first" (most pickers have an
  option for this).
- Later: FFmpeg has a built-in `content://` protocol (`android_content`, enabled by
  `--enable-jni`) that needs `av_jni_set_android_app_ctx(appContext)` **[verified
  n9.1]**. Pure C++ has no clean, SDK-legal way to get the Application context. This
  is the one feature that would justify adding a small Kotlin piece (for example an
  androidx.startup initializer that stores the context). That change also gives the
  library a Gradle module, which changes how codegen works for it. Decide on it
  deliberately in Phase 6.

---

## 6. iOS (all builds run on macOS CI)

### 6.1 How the library hooks in

```jsonc
// package.json
"codegenConfig": {
  "name": "RNFFmpegClassicSpec",
  "type": "modules",
  "jsSrcsDir": "src",
  "android": { "javaPackageName": "com.ffmpegclassic" },
  "ios": {
    "modules": {
      "NativeFFmpegClassic": { "className": "FFmpegClassicModuleProvider" }
    }
  }
}
```
RN 0.89's codegen reads both `ios.modules.<Name>.className` (the new API) and the
older `ios.modulesProvider` map **[verified]**. Use `ios.modules`.

```objc
// ios/FFmpegClassicModuleProvider.h
#import <Foundation/Foundation.h>
#import <ReactCommon/RCTTurboModule.h>
@interface FFmpegClassicModuleProvider : NSObject <RCTModuleProvider>
@end

// ios/FFmpegClassicModuleProvider.mm
#import "FFmpegClassicModuleProvider.h"
#import <ReactCommon/CallInvoker.h>
#import <ReactCommon/TurboModule.h>
#import "NativeFFmpegClassic.h"
@implementation FFmpegClassicModuleProvider
- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params {
  return std::make_shared<facebook::react::NativeFFmpegClassic>(params.jsInvoker);
}
@end
```

Podspec essentials:
```ruby
s.platforms     = { :ios => min_ios_version_supported }   # 15.1 in RN 0.89 [verified]
s.source_files  = "cpp/**/*.{h,hpp,cpp}", "ios/**/*.{h,mm}"
s.vendored_frameworks = "ios/Frameworks/*.xcframework"   # downloaded by Ruby code at
                                                         # the top of the podspec, SHA-256 checked
s.frameworks    = "VideoToolbox", "AudioToolbox", "CoreMedia", "CoreVideo", "CoreFoundation"
s.libraries     = "z", "bz2", "iconv"
install_modules_dependencies(s)
```
- Put the download in **plain Ruby inside the podspec**, not `prepare_command`.
  RN autolinks pods as local `:path` pods, and `prepare_command` doesn't run for those.
- CocoaPods embeds and signs dynamic vendored XCFrameworks even when the app doesn't
  use `use_frameworks!`. ffmpeg-kit relied on the same behaviour. Prove it in Phase 0.
- **SwiftPM:** RN 0.89 can create apps that use SwiftPM, but RN's own docs call it a
  *preview* and say CocoaPods stays the supported default **[verified]**. A SwiftPM
  app fails setup if a dependency has no `Package.swift`. Ship the podspec first and
  add a `Package.swift` in Phase 6.

### 6.2 Building FFmpeg for iOS

Slices: `ios-arm64` (device) and `ios-arm64_x86_64-simulator`. Keep x86_64 for Intel
Macs. Mac Catalyst comes later.

```bash
SDK=$(xcrun --sdk iphoneos --show-sdk-path)
./configure \
  --prefix="$OUT/ios-arm64" \
  --target-os=darwin --arch=aarch64 --enable-cross-compile \
  --cc="$(xcrun --sdk iphoneos -f clang)" --sysroot="$SDK" \
  --extra-cflags="-target arm64-apple-ios15.1" \
  --extra-ldflags="-target arm64-apple-ios15.1" \
  --enable-shared --disable-static --install-name-dir='@rpath' \
  --disable-autodetect --enable-zlib --enable-bzlib --enable-iconv \
  --enable-videotoolbox --enable-audiotoolbox \
  --disable-programs --disable-doc --disable-avdevice --disable-network \
  --enable-libdav1d --enable-libmp3lame --enable-libopus --enable-libwebp
```
Simulator: `--sdk iphonesimulator` and `-target arm64-apple-ios15.1-simulator`. The
x86_64 simulator slice uses `-target x86_64-apple-ios15.1-simulator` and needs
`brew install nasm`.

### 6.3 Turning dylibs into XCFrameworks (`package-xcframeworks.sh`)

For each library and slice:
1. Copy `libavcodec.<major>.dylib` to `libavcodec.framework/libavcodec`.
2. `install_name_tool -id @rpath/libavcodec.framework/libavcodec`.
3. Use `install_name_tool -change` to rewrite every dependency between the FFmpeg
   libraries (avcodec → avutil, and so on) to `@rpath/<lib>.framework/<lib>`.
4. Write `Info.plist` with `CFBundleExecutable`, `CFBundleIdentifier`,
   `CFBundlePackageType=FMWK`, `CFBundleShortVersionString`, and
   **`MinimumOSVersion=15.1`**. A mismatch here is a common App Store rejection.
5. Make the dSYM before stripping, at the level Android ships: the full symbol
   table (static functions included), so crashes show function names but no
   line numbers. Full DWARF would add about 70 MB to the iOS zip. Run
   `strip -S` on a copy first, so `dsymutil` reads no object files: the result
   is then the same on every machine (Apple's linker leaves DWARF in the `.o`
   files, which exist only where the slice was built).
6. Merge the simulator slices with `lipo -create`, then run
   `xcodebuild -create-xcframework -framework … -debug-symbols /abs/X.dSYM … -output libavcodec.xcframework`.
7. Checks: `otool -L` shows only `@rpath/…` and system paths; `vtool -show-build`
   shows platform IOS for device and IOSSIMULATOR for simulator, with minos 15.1;
   each dSYM has every symbol of the unstripped binary and the shipped binary's UUIDs.

### 6.4 VideoToolbox and AudioToolbox

You get `h264_videotoolbox`, `hevc_videotoolbox`, `aac_at` and the rest, plus
`-hwaccel videotoolbox`. Background apps can lose access to the hardware encoder.
Document it and return a clear error.

### 6.5 Privacy manifest

FFmpeg calls file APIs (`stat`/`fstat`) that are on Apple's required-reason list.
Don't guess: run `nm -u` on every built framework in CI, compare the symbols against
Apple's list, and ship a `PrivacyInfo.xcprivacy` in each framework that declares what
you actually found.

### 6.6 Files

Accept `file://` URLs (percent-decode them) and plain paths. Assets from the Photos
library (`ph://`) must be exported to a file by the app first. Document it.

---

## 7. The engine: running the ffmpeg CLI in-process (hardest part, built on Ubuntu)

FFmpeg 9.1's `fftools/ffmpeg.c` `main()` now **returns** instead of calling `exit()`.
The only `exit()` left in ffmpeg.c is in the signal handler **[verified]**. That makes
embedding easier than it was in ffmpeg-kit's day, but the global state is still there.

Patches (in `ffmpeg-build/patches/fftools/`, published with every release):

1. **Entry point:** rename `main` to `int ffmpeg_execute(int argc, char **argv)`.
   Build into `libfftools_rnff` exactly the objects that `fftools/Makefile` lists for
   the `ffmpeg` program (`ffmpeg*.c`, `cmdutils.c`, `opt_common.c`, `sync_queue.c`,
   `thread_queue.c`, plus the `graph/` and `textformat/` objects it pulls in). Compile them **in each configured FFmpeg build tree** so they
   pick up that tree's `config.h`. Leave out ffprobe and ffplay: ffprobe.c still
   calls `exit(1)` in several places and redefines `program_name` **[verified]**.
2. **Global reset:** every option parsed into a global (for example `-y`, `-stats_period`,
   `-filter_threads`) **persists into the next run** unless you reset it.
   `ffmpeg_cleanup()` frees things but does not restore defaults. Write
   `ffmpeg_reset_globals()`, and **check it automatically**: list every writable
   data symbol (`nm` → `D/d/B/b`) in the fftools objects and fail CI if one isn't
   handled by the reset.
3. **Signals:** don't call `term_init()`, so no SIGINT/SIGTERM/SIGPIPE handlers get
   installed in the app, and delete the `exit(123)`. Add
   `ffmpeg_cancel()`: `received_sigterm = SIGTERM; received_nb_signals++;`. This both
   stops the transcode loop and breaks blocking I/O through `decode_interrupt_cb`
   **[verified]**. A cancelled run returns **255** **[verified]**.
4. **stdin:** force `-nostdin` (`stdin_interaction = 0`).
5. **Output:** `cmdutils.c`, `opt_common.c`, `ffmpeg.c` and `ffmpeg_opt.c` write help,
   banner and `-codecs`/`-formats` output straight to stdout/stderr with `printf` and
   `fprintf` (about 130 call sites, most in `opt_common.c`) **[verified]**. On a
   phone that output is lost. Route it to the log callback.
6. **Progress:** hook `print_report()` so it calls a C callback with frame, fps, size,
   out_time, bitrate and speed, rate-limited by `-stats_period`.
7. **Concurrency:** only **one** `ffmpeg_execute` may run per process. The engine's
   serial queue enforces this. FFmpeg still uses many threads inside that one run.

Rules for the engine (C++, MIT):
- `av_log_set_callback` is global and gets called from FFmpeg's internal threads.
  Make the callback lock-free or mutex-guarded, attribute logs to the active session,
  and mark probe threads with a `thread_local` tag.
- **Batch logs** (for example flush every 100 ms or every 64 lines) and **throttle
  progress** (at most about 4 per second). Unbatched FFmpeg logging will swamp the JS
  thread.
- Probe uses the libavformat API directly (`avformat_open_input` +
  `avformat_find_stream_info`) and builds a structured object, including rotation from
  the display-matrix side data. It runs concurrently on its own threads.
- **Host harness (`host-tests/`, Ubuntu):** build the *same* FFmpeg config natively
  on Linux and run hundreds of different commands back to back, cancel mid-run,
  repeat under **ASan, LSan, UBSan and TSan**, and compare results with a fresh
  `ffmpeg` process on golden files. Most of the hard bugs get caught here, with no
  phone or Mac involved.

---

## 8. TurboModule and JS API

### 8.1 Spec (`src/NativeFFmpegClassic.ts`)

The spec file name must start with `Native`, or codegen ignores it **[verified, docs]**.
`CodegenTypes.EventEmitter` comes from `'react-native'` **[verified, docs]**.

```ts
import type { TurboModule, CodegenTypes } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type LogEvent = { sessionId: number; level: number; message: string };
export type ProgressEvent = {
  sessionId: number; frame: number; fps: number; outTimeUs: number;
  totalSizeBytes: number; bitrateKbps: number; speed: number;
};

export interface Spec extends TurboModule {
  execute(sessionId: number, args: ReadonlyArray<string>): Promise<number>; // return code
  cancel(sessionId: number): void;
  probe(path: string): Promise<string>;            // JSON, parsed in index.ts
  getBuildInfo(): string;                          // JSON: version, license, configuration
  setLogLevel(level: number): void;
  readonly onLog: CodegenTypes.EventEmitter<LogEvent>;
  readonly onProgress: CodegenTypes.EventEmitter<ProgressEvent>;
}
export default TurboModuleRegistry.getEnforcing<Spec>('NativeFFmpegClassic');
```

### 8.2 C++ side

```cpp
#pragma once
#include <RNFFmpegClassicSpecJSI.h>   // codegen output: "<codegenConfig.name>JSI.h"
namespace facebook::react {
class NativeFFmpegClassic : public NativeFFmpegClassicCxxSpec<NativeFFmpegClassic> {
 public:
  explicit NativeFFmpegClassic(std::shared_ptr<CallInvoker> jsInvoker);
  ~NativeFFmpegClassic() override;   // unsubscribe + cancel own sessions
  AsyncPromise<int> execute(jsi::Runtime& rt, int sessionId, std::vector<std::string> args);
  void cancel(jsi::Runtime& rt, int sessionId);
  AsyncPromise<std::string> probe(jsi::Runtime& rt, std::string path);
  std::string getBuildInfo(jsi::Runtime& rt);
  void setLogLevel(jsi::Runtime& rt, int level);
};
}
```
- `AsyncPromise::resolve/reject` and the generated `emitOnLog/emitOnProgress`
  (`AsyncEventEmitter::emit`) schedule onto the JS thread through `CallInvoker`, so
  **they're safe to call from worker threads** **[verified, RN 0.89 bridging
  headers]**. Construct the `AsyncPromise` on the JS thread, inside the method.
- Never touch `jsi::Runtime` from a worker thread.

### 8.3 Public API (`src/index.ts`)

```ts
const s = FFmpeg.execute(['-i', inPath, '-c:v', 'h264_videotoolbox', '-b:v', '4M', outPath],
                         { onProgress, onLog });
s.cancel();
const { returnCode, cancelled } = await s.result;   // 0 ok, 255 cancelled
const info = await FFmpeg.probe(inPath);
FFmpeg.parseCommand('-i "my file.mp4" out.mp4');      // quote-aware splitter
```
Pass arguments as an **array**, never as one string, so paths with spaces just work.

---

## 9. Releases and distribution

Each release (`release.yml`, on a `v*` tag) attaches the following to one **draft**
GitHub Release, which a person reviews and publishes:
1. `android-<variant>.zip` (4 ABIs, headers) and `ios-<variant>.zip` (XCFrameworks with dSYMs)
2. `android-<variant>-symbols.zip`: the Android libraries with their symbol tables
   (`<abi>/lib*.so`, the layout Play Console takes as native debug symbols)
3. `ffmpeg-source-<version>.tar.xz`: FFmpeg source, all patches, external library
   sources, build scripts, and the exact configure lines. This is the LGPL requirement.
4. `THIRD_PARTY_NOTICES.txt` (FFmpeg plus each external library's license text)
5. `prebuilt.json` with the archives' URLs and SHA-256, ready for the npm package
6. `SHA256SUMS`

`prebuilt.json` in the npm package pins the URLs and hashes, and both platform build
scripts verify them. `RNFF_PREBUILT_DIR=/path` makes the builds use local binaries
instead: useful for offline CI, and it's how users swap in their own rebuilt FFmpeg,
which the LGPL's relinking requirement expects.

Expo works in development builds and prebuild projects through normal autolinking.
It does not work in Expo Go.

---

## 10. Testing

| Layer | Where | What |
|---|---|---|
| License gate | every build | `avutil_license()`, configure string, external library allowlist |
| Binary checks | CI | Android: 16 KB LOAD alignment, no TEXTREL, exported symbols. iOS: install names, minos, platform |
| Engine and fftools | Ubuntu host | back-to-back runs, cancel, global-reset audit, sanitizers, golden outputs |
| JS | Ubuntu | arg parsing, session lifecycle, event routing (Jest) |
| E2E Android | Ubuntu emulator (including 16 KB image) and an arm64 device | Maestro flows in `example/`: transcode, cancel, probe, MediaCodec encode |
| E2E iOS | macOS CI simulator, then a real device | same flows plus VideoToolbox (hardware encode needs a **real device** for meaningful results) |
| Reload | both | reload JS during a transcode: no crash, and the next session works |

---

## 11. Phases and exit criteria

Effort estimates assume one experienced developer and are rough.

**Phase 0: de-risk the plumbing (3–5 days). Do this before anything else.**
- Set up the Ubuntu toolchain (§12) and create `example/` on RN 0.89.
- Write a pure C++ module that returns a constant from `getBuildInfo()`.
- ✅ It works on Android through autolinking from `react-native.config.js` only (no Gradle module).
- ✅ It works on iOS through `ios.modules.className` on the macOS CI runner.
- Link a tiny FFmpeg (avutil only, both platforms) and return `av_version_info()` and
  `avutil_license()`.
- ✅ The device or emulator shows `LGPL version 2.1 or later`. This proves the
  download, IMPORTED packaging and dynamic-XCFramework embedding paths.

**Phase 1: binary pipeline (1–2 weeks).** External libraries plus the full FFmpeg build
for 4 Android ABIs and 3 iOS slices, packaging, license gate, binary checks, release
job. ✅ CI builds everything reproducibly from `versions.env`.

**Phase 2: engine (2–3 weeks, the hard part).** fftools patches, global-reset audit,
cancel, log and progress callbacks, probe, host harness under sanitizers.
✅ 500 back-to-back mixed runs on Linux, clean under ASan, LSan and TSan.

**Phase 3: TurboModule and JS API (about 1 week).** Spec, C++ glue, batching and
throttling, session API, reload safety. ✅ Example app transcodes with live progress
and cancel on both platforms.

**Phase 4: platform polish (1–2 weeks, needs a Mac by now).** MediaCodec and
VideoToolbox paths, `file://` handling, privacy manifest, 16 KB emulator run,
real-device testing on both platforms.

**Phase 5: release (about 1 week).** README with an LGPL section for app developers
(credits, EULA note, notices), versioning (`<lib>-ffmpeg9.1`), first npm and GitHub
release.

**Phase 6: later.** `content://` support (the Kotlin context decision), TLS/HTTPS
(iOS SecureTransport; Android gnutls, which is LGPL. mbedTLS is on FFmpeg's version3
list **[verified]**, so it can't go into an LGPL-2.1 build), libass/freetype (choose
freetype's FTL license, not GPLv2), libvpx encoding, `Package.swift`, ffprobe CLI
(separate library), Mac Catalyst.

---

## 12. Your machine (checked just now)

Ubuntu 22.04, 8 cores, about 7 GB RAM, 215 GB free. Missing or wrong:
- **JDK 11 is installed, but React Native needs JDK 17** **[verified, RN docs]**.
- No Android SDK or NDK, and `ANDROID_HOME` is unset.
- `ninja`, `nasm`, `meson` and `clang` are not installed. Node 24 is fine (RN needs
  22.11 or later).

```bash
sudo apt install openjdk-17-jdk ninja-build nasm pkg-config autoconf automake libtool make python3-pip
```
```bash
pip install --user meson
```
Then install the Android SDK command-line tools and NDK `28.2.13676358`, plus the SDK
platform that the RN 0.89 template asks for (compileSdk 37). About 7 GB of RAM is
tight for Gradle, an emulator and an IDE all at once. Use a physical Android device
or a headless emulator.

---

## 13. Pitfalls checklist

- [ ] No `--enable-gpl`, `--enable-nonfree` or `--enable-version3` anywhere. The license gate fails CI if one appears.
- [ ] `--disable-autodetect`, and `PKG_CONFIG_LIBDIR` set to the externals' prefix only.
- [ ] All 4 Android ABIs built. `x86` uses `--disable-asm`.
- [ ] 16 KB alignment checked in CI.
- [ ] `JNI_OnLoad` isn't relied on. The JavaVM comes from fbjni.
- [ ] No FFmpeg `.so` in `jniLibs` (they're IMPORTED in CMake instead).
- [ ] iOS framework `MinimumOSVersion` matches the deployment target. Install names use `@rpath`. dSYMs are shipped.
- [ ] The podspec downloads in Ruby, not in `prepare_command`.
- [ ] fftools globals reset between runs, with the audit automated.
- [ ] No signal handlers installed. `-nostdin` forced.
- [ ] One ffmpeg run at a time. Logs batched, progress throttled.
- [ ] No JSI access from worker threads.
- [ ] Reload during a transcode is safe.
- [ ] Source, patches and configure lines published with **every** binary release.
- [ ] No ffmpeg-kit code copied (it's LGPL-3.0).
- [ ] README tells app developers about credits, notices, the App Store EULA clause and patents.

---

## Sources

- FFmpeg 9.1 release: https://phoronix.com/news/FFmpeg-9.1-Released · https://endoflife.date/ffmpeg
- FFmpeg legal checklist: https://ffmpeg.org/legal.html
- FFmpeg `n9.1` source (configure license lists, fftools, `android_content`): https://github.com/FFmpeg/FFmpeg/tree/n9.1
- RN releases and support window: https://reactnative.dev/releases/overview · 0.89 post: https://reactnative.dev/blog/2026/12/09/react-native-0.89
- RN pure C++ modules: https://reactnative.dev/docs/the-new-architecture/pure-cxx-modules
- RN codegen config: https://reactnative.dev/docs/the-new-architecture/using-codegen
- RN events in modules: https://reactnative.dev/docs/the-new-architecture/native-modules-custom-events
- RN `v0.89.0` source (gradle-plugin autolinking, codegen providers, bridging, SwiftPM docs): https://github.com/facebook/react-native/tree/v0.89.0
- RN CLI autolinking fields: https://github.com/react-native-community/cli/blob/main/docs/dependencies.md
- Android 16 KB pages: https://developer.android.com/guide/practices/page-sizes
- Apple SDK minimums: https://developer.apple.com/news/upcoming-requirements/
- RN environment setup (JDK 17, Node 22.11+): https://reactnative.dev/docs/set-up-your-environment
