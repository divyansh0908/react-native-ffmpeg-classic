# Finds the prebuilt FFmpeg binaries for Android and sets RNFF_ANDROID_DIR to a
# directory laid out as <abi>/lib/*.so and <abi>/include/.
#
# Lookup order:
#   1. $RNFF_PREBUILT_DIR/android      (your own build; also the LGPL relink path)
#   2. <package root>/prebuilt/android (output of ffmpeg-build/build-android.sh)
#   3. download from prebuilt.json, checked against its SHA-256
#
# Needs RNFF_ROOT set to the package root.

if(DEFINED ENV{RNFF_PREBUILT_DIR} AND NOT "$ENV{RNFF_PREBUILT_DIR}" STREQUAL "")
  set(RNFF_ANDROID_DIR "$ENV{RNFF_PREBUILT_DIR}/android")
  message(STATUS "react-native-ffmpeg-classic: using RNFF_PREBUILT_DIR: ${RNFF_ANDROID_DIR}")
elseif(EXISTS "${RNFF_ROOT}/prebuilt/android")
  set(RNFF_ANDROID_DIR "${RNFF_ROOT}/prebuilt/android")
  message(STATUS "react-native-ffmpeg-classic: using local build: ${RNFF_ANDROID_DIR}")
else()
  file(READ "${RNFF_ROOT}/prebuilt.json" _rnff_json)
  string(JSON _rnff_version GET "${_rnff_json}" version)
  string(JSON _rnff_url GET "${_rnff_json}" android url)
  string(JSON _rnff_sha256 GET "${_rnff_json}" android sha256)
  if("${_rnff_url}" STREQUAL "" OR "${_rnff_sha256}" STREQUAL "")
    message(FATAL_ERROR
      "react-native-ffmpeg-classic: no Android binaries. This version publishes none in "
      "prebuilt.json, and none were found locally. Run ffmpeg-build/build-android.sh, "
      "or set RNFF_PREBUILT_DIR to a directory that contains android/<abi>/lib.")
  endif()

  set(_rnff_cache "${RNFF_ROOT}/.prebuilt-cache/${_rnff_version}")
  set(RNFF_ANDROID_DIR "${_rnff_cache}/android")
  file(MAKE_DIRECTORY "${_rnff_cache}")
  # AGP configures every ABI in parallel; only one of them may download.
  file(LOCK "${_rnff_cache}/android.lock" GUARD FILE TIMEOUT 900)
  if(NOT EXISTS "${RNFF_ANDROID_DIR}/.complete")
    message(STATUS "react-native-ffmpeg-classic: downloading ${_rnff_url}")
    file(DOWNLOAD "${_rnff_url}" "${_rnff_cache}/android.zip"
      TLS_VERIFY ON
      STATUS _rnff_status)
    list(GET _rnff_status 0 _rnff_code)
    if(NOT _rnff_code EQUAL 0)
      file(REMOVE "${_rnff_cache}/android.zip")
      message(FATAL_ERROR "react-native-ffmpeg-classic: download failed: ${_rnff_status}")
    endif()
    # Checked by hand (not EXPECTED_HASH) so a bad file is deleted, not left behind.
    file(SHA256 "${_rnff_cache}/android.zip" _rnff_actual)
    string(TOLOWER "${_rnff_sha256}" _rnff_sha256)
    if(NOT _rnff_actual STREQUAL _rnff_sha256)
      file(REMOVE "${_rnff_cache}/android.zip")
      message(FATAL_ERROR
        "react-native-ffmpeg-classic: SHA-256 mismatch for ${_rnff_url}: "
        "expected ${_rnff_sha256}, got ${_rnff_actual}")
    endif()
    file(REMOVE_RECURSE "${RNFF_ANDROID_DIR}" "${_rnff_cache}/android.tmp")
    file(ARCHIVE_EXTRACT INPUT "${_rnff_cache}/android.zip" DESTINATION "${_rnff_cache}/android.tmp")
    # The archive holds a single top-level "android" directory.
    file(RENAME "${_rnff_cache}/android.tmp/android" "${RNFF_ANDROID_DIR}")
    file(REMOVE_RECURSE "${_rnff_cache}/android.tmp")
    file(REMOVE "${_rnff_cache}/android.zip")
    file(WRITE "${RNFF_ANDROID_DIR}/.complete" "${_rnff_sha256}\n")
  endif()
  file(LOCK "${_rnff_cache}/android.lock" RELEASE)
endif()

if(DEFINED ANDROID_ABI AND NOT EXISTS "${RNFF_ANDROID_DIR}/${ANDROID_ABI}/lib")
  message(FATAL_ERROR
    "react-native-ffmpeg-classic: no binaries for ABI ${ANDROID_ABI} in ${RNFF_ANDROID_DIR}. "
    "Build that ABI, or drop it from reactNativeArchitectures in gradle.properties.")
endif()
