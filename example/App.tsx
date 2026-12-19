/**
 * Build check: the pure C++ TurboModule loads, every FFmpeg library links, and
 * the build holds the components the package promises.
 *
 * @format
 */

import { useMemo } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, useColorScheme } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { getBuildInfo, type BuildInfo } from 'react-native-ffmpeg-classic';

type Result = { ok: true; info: BuildInfo } | { ok: false; error: string };

function readBuildInfo(): Result {
  try {
    const info = getBuildInfo();
    // CI greps device logs for these lines. The configure line goes on a line
    // of its own: it is long, and the iOS log can cut long lines short.
    const { configuration, ...rest } = info;
    console.log('RNFF_BUILD_INFO ' + JSON.stringify(rest));
    console.log('RNFF_CONFIGURATION ' + configuration);
    return { ok: true, info };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.log('RNFF_BUILD_INFO_ERROR ' + error);
    return { ok: false, error };
  }
}

function App() {
  const isDarkMode = useColorScheme() === 'dark';
  const result = useMemo(readBuildInfo, []);
  const color = { color: isDarkMode ? '#fff' : '#000' };

  return (
    <SafeAreaProvider>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={[styles.title, color]}>react-native-ffmpeg-classic</Text>
          {result.ok ? (
            <>
              <Text testID="license" style={[styles.big, color]}>
                {result.info.license}
              </Text>
              <Text testID="version" style={color}>
                FFmpeg {result.info.ffmpegVersion}
              </Text>
              <Text style={[styles.mono, color]}>
                {Object.entries(result.info.libraries)
                  .map(([name, lib]) => `lib${name} ${lib.version}: ${lib.license}`)
                  .join('\n')}
              </Text>
              <Text style={[styles.mono, color]}>
                {Object.entries(result.info.components)
                  .map(([name, present]) => `${present ? 'yes' : 'NO '}  ${name}`)
                  .join('\n')}
              </Text>
              <Text style={[styles.mono, color]}>{result.info.configuration}</Text>
            </>
          ) : (
            <Text testID="error" style={styles.error}>
              {result.error}
            </Text>
          )}
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, gap: 12 },
  title: { fontSize: 20, fontWeight: '600' },
  big: { fontSize: 18 },
  mono: { fontFamily: 'monospace', fontSize: 11 },
  error: { color: '#c00', fontSize: 16 },
});

export default App;
