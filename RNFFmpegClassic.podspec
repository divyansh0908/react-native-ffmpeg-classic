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
#   3. download from prebuilt.json, checked against its SHA-256
# This is plain Ruby on purpose: React Native installs this pod with :path,
# and CocoaPods doesn't run prepare_command for :path pods.
rnff_ios_dir = File.join(__dir__, "prebuilt", "ios")
rnff_stamp = File.join(rnff_ios_dir, ".rnff-download-sha256")   # only on downloads
rnff_prebuilt = JSON.parse(File.read(File.join(__dir__, "prebuilt.json")))
rnff_url = rnff_prebuilt.dig("ios", "url")
rnff_sha256 = rnff_prebuilt.dig("ios", "sha256").to_s.downcase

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
elsif Dir.glob(File.join(rnff_ios_dir, "*.xcframework")).empty? ||
      (File.exist?(rnff_stamp) && File.read(rnff_stamp).strip != rnff_sha256)
  # Nothing local, or an earlier download for another version.
  if rnff_url.nil? || rnff_sha256.empty?
    raise "react-native-ffmpeg-classic: no iOS binaries. This version publishes none in " \
          "prebuilt.json. Run ffmpeg-build/build-ios.sh and ffmpeg-build/package-xcframeworks.sh " \
          "on a Mac, or set RNFF_PREBUILT_DIR."
  end
  require "digest"
  require "tmpdir"
  Dir.mktmpdir("rnff-ios") do |tmp|
    zip = File.join(tmp, "ios.zip")
    Pod::UI.puts "react-native-ffmpeg-classic: downloading #{rnff_url}" if defined?(Pod::UI)
    unless system("curl", "-fsSL", "--retry", "3", "--connect-timeout", "30", "-o", zip, rnff_url)
      raise "react-native-ffmpeg-classic: download failed: #{rnff_url}"
    end
    actual = Digest::SHA256.file(zip).hexdigest
    if actual != rnff_sha256
      raise "react-native-ffmpeg-classic: SHA-256 mismatch for #{rnff_url}: " \
            "expected #{rnff_sha256}, got #{actual}"
    end
    unless system("unzip", "-q", zip, "-d", File.join(tmp, "x"))
      raise "react-native-ffmpeg-classic: could not unpack #{zip}"
    end
    # The archive holds a single top-level "ios" directory.
    unpacked = File.join(tmp, "x", "ios")
    if Dir.glob(File.join(unpacked, "*.xcframework")).empty?
      raise "react-native-ffmpeg-classic: #{rnff_url} holds no XCFrameworks"
    end
    File.write(File.join(unpacked, ".rnff-download-sha256"), rnff_sha256 + "\n")
    FileUtils.rm_rf(rnff_ios_dir)
    FileUtils.mkdir_p(File.dirname(rnff_ios_dir))
    FileUtils.mv(unpacked, rnff_ios_dir)
  end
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
