# Migrating to Media Forge

The react-native-ffmpeg-classic 0.1 alphas refer to withdrawn binaries and
cannot complete a clean native build. Replace them with the Media Forge
packages from npm.

```sh
npm uninstall react-native-ffmpeg-classic
npm install --save-exact react-native-media-forge@alpha
(cd ios && bundle exec pod install)
```

Remove the former package before adding the optional plugin, because the
plugin keeps its native module name. Then install and build the plugin only if
you need its profiles.

```sh
npm install --save-exact react-native-media-forge-ffmpeg@alpha
npx media-forge-ffmpeg build ios      # or: build android
(cd ios && bundle exec pod install)
```

Rebuild the native app after each change.

- Import the public API from react-native-media-forge.
- Replace command strings with typed transform requests.
- Native MP4 and M4A export copy compatible tracks. Trim boundaries depend
  on keyframes. Use JPEG for native thumbnails.
- Use the plugin for the wav-pcm16, flac, png, bmp and avi-ffv1 profiles.
  Compile it locally before Gradle or pod install, and check
  isFFmpegAvailable() after rebuilding the app.
- A session uses one engine. There is no automatic retry, transfer of
  decoded frames between engines, or arbitrary FFmpeg execution.
- Use probe(path, 'ffmpeg') to inspect files with the plugin.

Neither package includes native binaries. The plugin fetches the pinned FFmpeg
sources unless a compatible local source tree is configured. See the
[documentation](https://divyansh0908.github.io/react-native-ffmpeg-classic/),
[installation guide](https://divyansh0908.github.io/react-native-ffmpeg-classic/installation.html)
and [plugin guide](https://divyansh0908.github.io/react-native-ffmpeg-classic/plugin.html)
for platform prerequisites and licensing.
