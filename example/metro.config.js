const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const root = path.resolve(__dirname, '..');
const pkg = require('../package.json');
const escape = p => p.replace(/[/\\^$*+?.()|[\]{}]/g, '\\$&');

/**
 * The library lives in the parent directory. Resolve it from there, and resolve
 * everything it imports (react, react-native) from this app's node_modules so
 * there is only ever one copy of React.
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  watchFolders: [root],
  resolver: {
    nodeModulesPaths: [path.resolve(__dirname, 'node_modules')],
    extraNodeModules: { [pkg.name]: root },
    blockList: [
      new RegExp(`^${escape(path.join(root, 'ffmpeg-build'))}\\/.*`),
      new RegExp(`^${escape(path.join(root, 'prebuilt'))}\\/.*`),
      new RegExp(`^${escape(path.join(root, 'dist'))}\\/.*`),
    ],
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
