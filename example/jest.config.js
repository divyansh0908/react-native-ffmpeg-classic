module.exports = {
  preset: '@react-native/jest-preset',
  moduleNameMapper: {
    '^react-native-media-forge$': '<rootDir>/../packages/core/src/index.ts',
  },
  modulePaths: ['<rootDir>/node_modules'],
};
