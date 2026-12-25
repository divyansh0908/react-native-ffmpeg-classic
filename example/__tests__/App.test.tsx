import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import { transform, video, pipeline } from 'react-native-media-forge';

jest.setTimeout(60000);

jest.mock('react-native-media-forge', () => ({
  pipeline: jest.fn(() => ({
    trim: jest.fn().mockReturnThis(),
    crop: jest.fn().mockReturnThis(),
    rotate: jest.fn().mockReturnThis(),
    resize: jest.fn().mockReturnThis(),
    compress: jest.fn().mockReturnThis(),
    export: () => ({ result: Promise.resolve({ returnCode: 0 }) }),
  })),
  video: {
    merge: jest.fn(() => ({ result: Promise.resolve({ returnCode: 0 }) })),
  },
  isFFmpegAvailable: () => false,
  probe: async (path: string) => {
    if (path.endsWith('.encoded.mp4')) {
      return {
        durationUs: 1000000,
        streams: [
          { type: 'video', codec: 'h264', width: 192, height: 256 },
          { type: 'audio', codec: 'aac' },
        ],
      };
    }
    if (path.endsWith('.joined.mp4')) {
      return {
        durationUs: 4000000,
        streams: [{ type: 'video', codec: 'h264' }],
      };
    }
    if (path.endsWith('.m4a')) {
      return { durationUs: 1000000, streams: [{ type: 'audio' }] };
    }
    if (path === '/sample.mp4') {
      return {
        durationUs: 1000000,
        streams: [{ type: 'audio' }, { type: 'video' }],
      };
    }
    return { durationUs: 1000000, streams: [{ type: 'video' }] };
  },
  transform: jest.fn(() => ({ result: Promise.resolve({ returnCode: 0 }) })),
}));
test('runs native media operations without a plugin', async () => {
  await ReactTestRenderer.act(async () => {
    ReactTestRenderer.create(
      <App fixture="/tmp/input.wav" video="/sample.mp4" />
    );
  });
  expect(pipeline).toHaveBeenCalledTimes(1);
  expect(video.merge).toHaveBeenCalledTimes(1);
  expect(
    (transform as jest.Mock).mock.calls.map(([request]) => request.profile)
  ).toEqual(['mp4', 'm4a', 'jpeg']);
});
