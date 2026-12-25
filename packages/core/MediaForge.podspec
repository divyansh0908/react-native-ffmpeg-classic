# Native core CocoaPods target; links Apple media frameworks without FFmpeg.
require "json"
package = JSON.parse(File.read(File.join(__dir__, "package.json")))
Pod::Spec.new do |s|
  s.name = "MediaForge"
  s.version = package["version"]
  s.summary = package["description"]
  s.homepage = package["homepage"]
  s.license = package["license"]
  s.authors = package["author"]
  s.source = { :git => package["repository"]["url"].sub(/^git\+/, ""), :tag => "v#{s.version}" }
  s.platforms = { :ios => min_ios_version_supported }
  s.source_files = "ios/**/*.{h,hpp,mm}"
  s.private_header_files = "ios/MFVideoExport.h", "ios/*.hpp"
  s.frameworks = "AVFoundation", "CoreMedia", "CoreVideo", "UIKit"
  install_modules_dependencies(s)
end
