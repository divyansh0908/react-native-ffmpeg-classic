import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode } from '../src/edits.ts';
import { encode as route } from '../../core/src/edits.ts';

test('both entry points agree on FFmpeg instructions', () => {
  const audio = [
    { type: 'trim', startMs: 20, endMs: 1000 },
    { type: 'volume', gainDb: -3 },
    { type: 'channels', count: 2 },
    { type: 'fadeOut', durationMs: 50 },
    { type: 'speed', factor: 1.5 },
  ];
  const visual = [
    { type: 'resize', width: 640, height: 480 },
    { type: 'rotate', degrees: 90 },
    { type: 'grayscale' },
  ];
  for (const profile of ['wav-pcm16', 'flac', 'avi-ffv1', 'png', 'bmp']) {
    const edits =
      profile === 'avi-ffv1'
        ? [...audio, ...visual, { type: 'fps', rate: 25 }]
        : ['png', 'bmp'].includes(profile)
        ? [{ type: 'frameAt', timeMs: 50 }, ...visual]
        : audio;
    const request = { input: '/input', output: '/output', profile, edits };
    const { native, ...plan } = route(request);
    assert.equal(native, false);
    assert.deepEqual(plan, encode(request));
  }
});
test('native profiles never pass through the FFmpeg endpoint', () => {
  for (const profile of ['jpeg', 'mp4', 'm4a'])
    assert.throws(() =>
      encode({ input: '/input', output: '/output', profile })
    );
});
