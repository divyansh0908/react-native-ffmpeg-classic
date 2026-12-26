// Resolve the core from the workspace rather than requiring an npm installation.
const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const core = path.resolve(__dirname, '../packages/core');
module.exports = mergeConfig(getDefaultConfig(__dirname), {
  watchFolders: [core],
  resolver: {
    disableHierarchicalLookup: true,
    nodeModulesPaths: [path.resolve(__dirname, 'node_modules')],
    extraNodeModules: { 'react-native-media-forge': core },
  },
});
