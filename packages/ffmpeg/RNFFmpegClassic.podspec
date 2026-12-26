# Optional plugin CocoaPods target; resolves locally built dynamic FFmpeg frameworks.
require "json"
require "fileutils"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

# CocoaPods ranks a pre-release of 0.0.0 (such as 0.0.0-dev) below "0", so it
# never satisfies the default ">= 0" requirement and `pod install` fails with
# the misleading "None of your spec sources contain a spec satisfying ...".
if package["version"].start_with?("0.0.0-")
  raise "react-native-media-forge-ffmpeg: version #{package["version"]} sorts below 0 in " \
        "CocoaPods, so pod install cannot resolve it. Use 0.0.1 or higher."
end

dir = File.join(__dir__, "prebuilt", "ios")
base = ENV["RNFF_PREBUILT_DIR"].to_s
source = base.empty? ? dir : File.expand_path("ios", base)
unless File.file?(File.join(source, ".restricted-v1")) &&
       %w[avutil avcodec avfilter avformat swresample swscale fftools].all? { |lib| File.directory?(File.join(source, "lib#{lib}.xcframework")) }
  raise "Run npx media-forge-ffmpeg build ios before pod install"
end
unless File.expand_path(dir) == source
  FileUtils.mkdir_p(File.dirname(dir))
  FileUtils.rm_rf(dir)
  FileUtils.cp_r(source, dir)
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

  s.libraries = "z"
  install_modules_dependencies(s)
end
