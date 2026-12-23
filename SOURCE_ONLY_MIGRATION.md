# Migrating to Media Forge

The historical react-native-ffmpeg-classic 0.1 alphas refer to withdrawn
binaries. Start a new build with the Media Forge core tarball instead.
Remove the former package before adding the optional plugin because the
plugin retains its native module name. Reinstall pods and rebuild the app.

- Import the public API from react-native-media-forge.
- Replace command strings with typed transform requests.
- Native MP4 and M4A export copy compatible tracks. Trim boundaries depend
  on keyframes. Use JPEG for native thumbnails.
- Install react-native-media-forge-ffmpeg for the restricted profiles.
  Compile it locally before Gradle or pod install. Use the same core API
  and check isFFmpegAvailable() after rebuilding the app.
- A session uses one engine. There is no automatic retry, transfer of
  decoded frames between engines, or arbitrary FFmpeg execution.
- Use probe(path, 'ffmpeg') to inspect files with the plugin.

See the individual package guides for platform prerequisites and licensing.
Neither package includes native binaries. The optional engine fetches the
pinned FFmpeg sources unless a compatible local source tree is configured.
