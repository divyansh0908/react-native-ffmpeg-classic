# Built inside the app's libappmodules.so build: React Native autolinking
# add_subdirectory()s this file (see react-native.config.js). There is no
# build.gradle next to it on purpose: that makes this a "pure C++ dependency".
cmake_minimum_required(VERSION 3.19)
project(rnffmpegclassic CXX)

set(RNFF_ROOT "${CMAKE_CURRENT_LIST_DIR}/..")
include("${CMAKE_CURRENT_LIST_DIR}/prebuilt.cmake")   # sets RNFF_ANDROID_DIR

set(RNFF_ABI_DIR "${RNFF_ANDROID_DIR}/${ANDROID_ABI}")

# Every FFmpeg library the package ships. AGP packages IMPORTED shared
# libraries into the APK by itself, so they must NOT also be listed in any
# jniLibs directory.
set(RNFF_FFMPEG_LIBS avutil swresample swscale avcodec avformat avfilter fftools)
set(RNFF_IMPORTED_TARGETS "")
foreach(lib IN LISTS RNFF_FFMPEG_LIBS)
  if(NOT EXISTS "${RNFF_ABI_DIR}/lib/lib${lib}_rnff.so")
    message(FATAL_ERROR
      "react-native-ffmpeg-classic: ${RNFF_ABI_DIR}/lib/lib${lib}_rnff.so not found. "
      "Rebuild with ffmpeg-build/build-android.sh (the full variant).")
  endif()
  add_library(rnff_${lib} SHARED IMPORTED)
  set_target_properties(rnff_${lib} PROPERTIES
    IMPORTED_LOCATION "${RNFF_ABI_DIR}/lib/lib${lib}_rnff.so"
    INTERFACE_INCLUDE_DIRECTORIES "${RNFF_ABI_DIR}/include")
  list(APPEND RNFF_IMPORTED_TARGETS rnff_${lib})
endforeach()

add_library(rnffmpegclassic STATIC
  "${RNFF_ROOT}/cpp/NativeFFmpegClassic.cpp")

target_compile_features(rnffmpegclassic PUBLIC cxx_std_20)
target_include_directories(rnffmpegclassic PUBLIC "${RNFF_ROOT}/cpp")

target_link_libraries(rnffmpegclassic
  react_codegen_RNFFmpegClassicSpec   # = react_codegen_<libraryName>
  ReactAndroid::jsi
  ReactAndroid::reactnative
  ${RNFF_IMPORTED_TARGETS})
