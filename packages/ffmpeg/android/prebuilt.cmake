# Libraries are built locally or supplied by the app developer.
set(RNFF_ANDROID_DIR "${RNFF_ROOT}/prebuilt/android")
if(DEFINED ENV{RNFF_PREBUILT_DIR} AND NOT "$ENV{RNFF_PREBUILT_DIR}" STREQUAL "")
  set(RNFF_ANDROID_DIR "$ENV{RNFF_PREBUILT_DIR}/android")
endif()
if(NOT EXISTS "${RNFF_ANDROID_DIR}/${ANDROID_ABI}/.restricted-v1")
  message(FATAL_ERROR "Run bash node_modules/react-native-media-forge-ffmpeg/ffmpeg-build/build-android.sh before Gradle (missing restricted build for ${ANDROID_ABI})")
endif()
