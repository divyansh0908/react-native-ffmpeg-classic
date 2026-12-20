module.exports = {
  preset: '@react-native/jest-preset',
  moduleNameMapper: {
    '^react-native-ffmpeg-classic$': '<rootDir>/../src/index.ts',
  },
  modulePaths: ['<rootDir>/node_modules'],
};
