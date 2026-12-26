import { ScrollView, StyleSheet } from 'react-native';
import { isFFmpegAvailable } from 'react-native-media-forge';
import { EngineHeader } from './src/components/EngineHeader';
import { SmokeStatus } from './src/components/SmokeStatus';
import { ThumbnailPreview } from './src/components/ThumbnailPreview';
import { useSmokeTest } from './src/smoke/useSmokeTest';

const styles = StyleSheet.create({
  page: {
    flexGrow: 1,
    padding: 28,
    paddingTop: 88,
    backgroundColor: '#101923',
  },
});

type TAppProps = {
  /** Absolute path to the synthetic WAV fixture supplied by the native launcher. */
  fixture: string;
  /** Enable device reliability scenarios after startup; defaults to false. */
  reliability?: boolean;
  /** Absolute path to the two-second synthetic MP4 fixture. */
  video: string;
};

/**
 * App
 * -----------------------------------------------------------------------------
 * Displays the startup smoke test for the native-supplied WAV and MP4 fixtures.
 * All media work runs outside the presentation components.
 *
 * @param props - Native launcher inputs; see TAppProps for field contracts.
 */
export default function App({
  fixture,
  reliability = false,
  video,
}: TAppProps) {
  const hasPlugin = isFFmpegAvailable();
  const { message, preview } = useSmokeTest({
    fixture,
    hasPlugin,
    reliability,
    video,
  });

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <EngineHeader hasPlugin={hasPlugin} />
      <SmokeStatus message={message} />
      {preview ? <ThumbnailPreview uri={preview} /> : null}
    </ScrollView>
  );
}
