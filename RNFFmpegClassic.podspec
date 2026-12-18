require "json"
require "fileutils"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

# CocoaPods ranks a pre-release of 0.0.0 (such as 0.0.0-dev) below "0", so it
# never satisfies the default ">= 0" requirement and `pod install` fails with
# the misleading "None of your spec sources contain a spec satisfying ...".
if package["version"].start_with?("0.0.0-")
  raise "react-native-ffmpeg-classic: version #{package["version"]} sorts below 0 in " \
        "CocoaPods, so pod install cannot resolve it. Use 0.0.1 or higher."
end

# FFmpeg XCFrameworks. Lookup order matches android/prebuilt.cmake:
#   1. $RNFF_PREBUILT_DIR/ios      (copied in, since CocoaPods only vendors files
#                                   inside the pod directory)
#   2. <package root>/prebuilt/ios (output of ffmpeg-build/package-xcframeworks.sh)
#   3. download from prebuilt.json (not published yet in Phase 0)
# This is plain Ruby on purpose: React Native installs this pod with :path,
# and CocoaPods doesn't run prepare_command for :path pods.
rnff_ios_dir = File.join(__dir__, "prebuilt", "ios")
if ENV["RNFF_PREBUILT_DIR"] && !ENV["RNFF_PREBUILT_DIR"].empty?
  source_dir = File.join(ENV["RNFF_PREBUILT_DIR"], "ios")
  unless File.directory?(source_dir)
    raise "react-native-ffmpeg-classic: RNFF_PREBUILT_DIR is set, but #{source_dir} does not exist"
  end
  if File.expand_path(source_dir) != File.expand_path(rnff_ios_dir)
    FileUtils.rm_rf(rnff_ios_dir)
    FileUtils.mkdir_p(File.dirname(rnff_ios_dir))
    FileUtils.cp_r(source_dir, rnff_ios_dir)
  end
end
if Dir.glob(File.join(rnff_ios_dir, "*.xcframework")).empty?
  prebuilt = JSON.parse(File.read(File.join(__dir__, "prebuilt.json")))
  if prebuilt.dig("ios", "url").nil?
    raise "react-native-ffmpeg-classic: no iOS binaries. Run ffmpeg-build/build-ios.sh and " \
          "ffmpeg-build/package-xcframeworks.sh on a Mac, or set RNFF_PREBUILT_DIR."
  end
  raise "react-native-ffmpeg-classic: downloading binaries is not implemented yet (Phase 1)"
end

Pod::Spec.new do |s|
  s.name         = "RNFFmpegClassic"
  s.version      = package["version"]
  s.summary      = package["description"]
  s.homepage     = package["homepage"]
  s.license      = package["license"]
  s.authors      = package["author"]
  s.platforms    = { :ios => min_ios_version_supported }
  s.source       = { :git => package["repository"]["url"], :tag => "v#{s.version}" }

  s.source_files = "cpp/**/*.{h,hpp,cpp}", "ios/**/*.{h,mm}"
  s.vendored_frameworks = "prebuilt/ios/*.xcframework"

  # System pieces FFmpeg links against when built with
  # --enable-zlib --enable-bzlib --enable-iconv --enable-videotoolbox --enable-audiotoolbox.
  s.frameworks = "VideoToolbox", "AudioToolbox", "CoreMedia", "CoreVideo", "CoreFoundation"
  s.libraries  = "z", "bz2", "iconv"

  install_modules_dependencies(s)
end
