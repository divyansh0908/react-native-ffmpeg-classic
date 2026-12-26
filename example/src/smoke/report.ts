import { Platform, Settings } from 'react-native';
import { getBuildInfo } from 'react-native-media-forge';

/**
 * Emit the smoke-test protocol consumed by scripts/ci. On iOS, also persist
 * a nonce-tagged report in Settings for the simulator harness.
 *
 * @param hasPlugin - True if plugin scenarios ran successfully; includes FFmpeg build information.
 */
export function reportEngineSuccess(hasPlugin: boolean): void {
  const info = {
    native: true,
    videoExport: true,
    plugin: hasPlugin,
    ...(hasPlugin ? getBuildInfo() : {}),
  };
  const { configuration, ...summary } = info;
  console.log('RNFF_BUILD_INFO ' + JSON.stringify(summary));
  if (configuration) console.log('RNFF_CONFIGURATION ' + configuration);

  if (Platform.OS === 'ios') {
    const nonce = Settings.get('RNFFTestNonce');
    if (typeof nonce === 'string')
      Settings.set({ RNFFTestResult: JSON.stringify({ nonce, info }) });
  }
  console.log('RNFF_ENGINE_OK');
}
