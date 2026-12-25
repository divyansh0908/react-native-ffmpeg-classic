import { useEffect, useState } from 'react';
import {
  Platform,
  Settings,
  ScrollView,
  Text,
  Image,
  StyleSheet,
} from 'react-native';
import {
  pipeline,
  video as videoApi,
  getBuildInfo,
  isFFmpegAvailable,
  probe,
  transform,
  type Request,
} from 'react-native-media-forge';
import * as reliability from './reliability';

const styles = StyleSheet.create({
  page: {
    flexGrow: 1,
    padding: 28,
    paddingTop: 88,
    backgroundColor: '#101923',
  },
  label: { color: '#66e4bf', letterSpacing: 2, fontWeight: '600' },
  title: {
    color: 'white',
    fontSize: 36,
    fontWeight: '700',
    marginVertical: 16,
  },
  text: { fontSize: 18, lineHeight: 27, color: '#c3d3dd' },
  frame: { width: 240, height: 180, marginTop: 24, borderRadius: 14 },
});

type TAppProps = { fixture: string; reliability?: boolean; video: string };
/**
 * App
 * -----------------------------------------------------------------------------
 * Integration screen showing media export status and a generated thumbnail.
 */
export default function App({
  fixture,
  video,
  reliability: checks,
}: TAppProps) {
  const [message, setMessage] = useState('Inspecting the sample recording…');
  const [preview, setPreview] = useState('');
  const plugin = isFFmpegAvailable();
  useEffect(() => {
    let alive = true;
    let current: ReturnType<typeof transform> | undefined;
    const prefix = fixture + '.' + Date.now();
    async function exportFile(request: Request) {
      if (!alive) throw Error('Stopped');
      current = transform(request);
      const { returnCode } = await current.result;
      if (returnCode !== 0)
        throw Error(request.profile + ' failed with code ' + returnCode);
      current = undefined;
    }
    async function test() {
      const input = await probe(video);
      if (
        !input.streams.some(s => s.type === 'audio') ||
        !input.streams.some(s => s.type === 'video')
      )
        throw Error('Missing input tracks');
      await exportFile({
        input: video,
        output: prefix + '.mp4',
        profile: 'mp4',
        edits: [{ type: 'trim', startMs: 0, endMs: 1000 }, { type: 'mute' }],
      });
      const clip = await probe(prefix + '.mp4');
      if (
        clip.streams.some(s => s.type === 'audio') ||
        !clip.streams.some(s => s.type === 'video') ||
        !clip.durationUs ||
        clip.durationUs > 1500000
      )
        throw Error('Unexpected trimmed video');
      await exportFile({
        input: video,
        output: prefix + '.m4a',
        profile: 'm4a',
      });
      const audio = await probe(prefix + '.m4a');
      if (
        !audio.streams.some(s => s.type === 'audio') ||
        audio.streams.some(s => s.type === 'video')
      )
        throw Error('Unexpected audio extraction');
      await exportFile({
        input: video,
        output: prefix + '.jpg',
        profile: 'jpeg',
        edits: [{ type: 'frameAt', timeMs: 400 }],
      });
      if (!alive) return;
      setPreview('file://' + prefix + '.jpg');
      setMessage('Encoding a cropped and rotated H.264 clip…');
      const encoded = prefix + '.encoded.mp4';
      current = pipeline(video)
        .trim(0, 1200)
        .crop({ width: 128, height: 96, x: 16, y: 12 })
        .rotate(90)
        .resize(192, 256)
        .compress({ bitrate: 400000 })
        .export(encoded);
      if ((await current.result).returnCode) throw Error('Encode failed');
      const scaled = await probe(encoded);
      const picture = scaled.streams.find(s => s.type === 'video');
      const swapped = Math.abs(picture?.rotation ?? 0) % 180 === 90;
      if (
        !picture ||
        picture.codec !== 'h264' ||
        (swapped ? picture.height : picture.width) !== 192 ||
        (swapped ? picture.width : picture.height) !== 256 ||
        !scaled.streams.some(s => s.codec === 'aac') ||
        !scaled.durationUs ||
        scaled.durationUs < 750000 ||
        scaled.durationUs > 1650000
      )
        throw Error('Unexpected encoded tracks ' + JSON.stringify(scaled));
      if (!alive) return;
      setMessage('Joining two clips…');
      const merged = prefix + '.joined.mp4';
      current = videoApi.merge([video, video], merged, { mute: true });
      if ((await current.result).returnCode) throw Error('Merge failed');
      const joined = await probe(merged);
      if (
        !joined.durationUs ||
        joined.durationUs < 3500000 ||
        joined.durationUs > 4600000 ||
        joined.streams.some(s => s.type === 'audio') ||
        !joined.streams.some(s => s.codec === 'h264')
      )
        throw Error('Unexpected merge output ' + JSON.stringify(joined));
      current = undefined;
      if (!alive) return;
      if (plugin)
        await exportFile({
          input: fixture,
          output: prefix + '.flac',
          profile: 'flac',
          edits: [{ type: 'resample', sampleRateHz: 16000 }],
        });
      if (!alive) return;
      const info = {
        native: true,
        videoExport: true,
        plugin,
        ...(plugin ? getBuildInfo() : {}),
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
      setMessage(
        'H.264 encode, crop, rotation, resize, merge, trim, mute, AAC extraction and JPEG export passed.' +
          (plugin ? ' FLAC export also passed.' : '')
      );
      if (checks) await runReliability();
    }
    async function runReliability() {
      const dir = video.slice(0, video.lastIndexOf('/') + 1);
      const files = {
        video,
        wav: fixture,
        corrupt: dir + 'corrupt.mp4',
        truncated: dir + 'truncated.mp4',
        prefix,
      };
      const steps: Array<[string, () => Promise<unknown>]> = [
        ['concurrency', () => reliability.concurrency(files)],
        ['cancellation', () => reliability.cancellation(files)],
        ['failures', () => reliability.failures(files, plugin)],
        ['background', () => reliability.background(files, console.log)],
      ];
      for (const [name, step] of steps) {
        if (!alive) return;
        setMessage('Reliability: ' + name + '…');
        try {
          console.log(
            'RNFF_RELIABILITY ' + name + ' ' + JSON.stringify(await step())
          );
        } catch (error) {
          console.log('RNFF_RELIABILITY_ERROR ' + name + ': ' + String(error));
          setMessage('Reliability ' + name + ' failed: ' + String(error));
          return;
        }
      }
      console.log('RNFF_RELIABILITY_OK');
      setMessage('Reliability checks passed.');
    }
    test().catch(error => {
      if (alive) {
        setMessage(String(error));
        console.log('RNFF_ENGINE_ERROR ' + String(error));
      }
    });
    return () => {
      alive = false;
      current?.cancel();
    };
  }, [fixture, video, plugin, checks]);
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.label}>
        {plugin ? 'NATIVE + FFMPEG' : 'NATIVE ONLY'}
      </Text>
      <Text style={styles.title}>Media Forge</Text>
      <Text style={styles.text}>{message}</Text>
      {preview ? (
        <Image
          accessibilityLabel="Extracted video frame"
          source={{ uri: preview }}
          style={styles.frame}
        />
      ) : null}
    </ScrollView>
  );
}
