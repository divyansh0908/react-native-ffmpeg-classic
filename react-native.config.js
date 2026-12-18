// Android: this library is a "pure C++ dependency" (android/ has no
// build.gradle or AndroidManifest.xml). On React Native >= 0.87 the app's
// Gradle plugin runs codegen for it and links the CMake target below into
// libappmodules.so. iOS uses the podspec plus codegenConfig.ios.modules.
module.exports = {
  dependency: {
    platforms: {
      android: {
        sourceDir: './android',
        // Must equal codegenConfig.name: the codegen target is react_codegen_<libraryName>.
        libraryName: 'RNFFmpegClassicSpec',
        cxxModuleCMakeListsPath: 'CMakeLists.txt', // relative to sourceDir
        cxxModuleCMakeListsModuleName: 'rnffmpegclassic',
        // Used as both the header file name and the C++ class name.
        cxxModuleHeaderName: 'NativeFFmpegClassic',
      },
    },
  },
};
