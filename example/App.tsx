/**
 * Build check: the pure C++ TurboModule loads, every FFmpeg library links, and
 * the build holds the components the package promises.
 *
 * @format
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Platform,
  Settings,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  useColorScheme,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  execute,
  probe,
  getBuildInfo,
  type BuildInfo,
} from 'react-native-ffmpeg-classic';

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
  const [status, setStatus] = useState('Starting audio test');
  const current = useRef<ReturnType<typeof execute> | null>(null);
  useEffect(() => {
    let alive = true;
    async function test() {
      // 32 samples of mono PCM, no filesystem permissions or network needed.
      const wav =
        'data:audio/wav;base64,UklGRmQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
      const metadata = await probe(wav);
      if (!alive) return;
      if (
        metadata.streams[0]?.sampleRate !== 8000 ||
        metadata.streams[0]?.codec !== 'pcm_s16le'
      ) {
        throw Error('Unexpected WAV metadata');
      }
      let reports = 0;
      const first = execute(
        [
          '-filter_complex',
          'sine=duration=1',
          '-c:a',
          'libopus',
          '-f',
          'null',
          '-',
        ],
        {
          onProgress: event => {
            reports++;
            setStatus('Encoded ' + event.outTimeUs + ' µs');
          },
        },
      );
      current.current = first;
      const result = await first.result;
      if (!alive) return;
      if (result.returnCode || !reports)
        throw Error('Audio test failed or no progress');
      const second = execute([
        '-filter_complex',
        'sine=duration=3600',
        '-f',
        'null',
        '-',
      ]);
      current.current = second;
      second.cancel();
      if (!(await second.result).cancelled) throw Error('Cancel failed');
      if (!alive) return;
      current.current = null;
      setStatus('Probe, Opus transcode, progress and cancel passed');
      // Unified logging can miss early simulator messages. Echo the launch
      // nonce with the actual native build data only after every assertion.
      if (Platform.OS === 'ios') {
        const nonce = Settings.get('RNFFTestNonce');
        if (typeof nonce === 'string') {
          Settings.set({
            RNFFTestResult: JSON.stringify({ nonce, info: getBuildInfo() }),
          });
        }
      }
      console.log('RNFF_ENGINE_OK');
    }
    test().catch(error => {
      if (alive) {
        setStatus(String(error));
        console.log('RNFF_ENGINE_ERROR ' + String(error));
      }
    });
    return () => {
      alive = false;
      current.current?.cancel();
    };
  }, []);
  const isDarkMode = useColorScheme() === 'dark';
  const result = useMemo(readBuildInfo, []);
  const color = { color: isDarkMode ? '#fff' : '#000' };

  return (
    <SafeAreaProvider>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={[styles.title, color]}>react-native-ffmpeg-classic</Text>
          <Text style={color}>{status}</Text>
          <Button
            title="Cancel session"
            onPress={() => current.current?.cancel()}
          />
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
                  .map(
                    ([name, lib]) =>
                      `lib${name} ${lib.version}: ${lib.license}`,
                  )
                  .join('\n')}
              </Text>
              <Text style={[styles.mono, color]}>
                {Object.entries(result.info.components)
                  .map(
                    ([name, present]) => `${present ? 'yes' : 'NO '}  ${name}`,
                  )
                  .join('\n')}
              </Text>
              <Text style={[styles.mono, color]}>
                {result.info.configuration}
              </Text>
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
