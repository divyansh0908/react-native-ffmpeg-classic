import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import { Settings } from 'react-native';
import {
  getBuildInfo,
  isFFmpegAvailable,
  transform,
  video,
  pipeline,
} from 'react-native-media-forge';

jest.setTimeout(60000);

// Only Settings is native-only in this screen. Keep the preset's real UI mocks.
jest.mock('react-native', () => {
  const rn = jest.requireActual('react-native');
  Object.defineProperty(rn, 'Settings', {
    configurable: true,
    value: { get: jest.fn(() => 'test-nonce'), set: jest.fn() },
  });
  return rn;
});

jest.mock('react-native-media-forge', () => ({
  pipeline: jest.fn(() => ({
    trim: jest.fn().mockReturnThis(),
    crop: jest.fn().mockReturnThis(),
    rotate: jest.fn().mockReturnThis(),
    resize: jest.fn().mockReturnThis(),
    compress: jest.fn().mockReturnThis(),
    export: () => ({
      id: 3,
      cancel: jest.fn(),
      result: Promise.resolve({ returnCode: 0, cancelled: false }),
    }),
  })),
  video: {
    merge: jest.fn(() => ({
      id: 4,
      cancel: jest.fn(),
      result: Promise.resolve({ returnCode: 0, cancelled: false }),
    })),
  },
  isFFmpegAvailable: jest.fn(() => false),
  getBuildInfo: jest.fn(() => ({
    ffmpegVersion: 'test',
    configuration: 'restricted',
  })),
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
  transform: jest.fn(() => ({
    id: 1,
    cancel: jest.fn(),
    result: Promise.resolve({ returnCode: 0, cancelled: false }),
  })),
}));
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(isFFmpegAvailable).mockReturnValue(false);
});

async function renderApp() {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <App fixture="/tmp/input.wav" video="/sample.mp4" />
    );
  });
  if (!renderer) throw Error('Example did not render');
  return renderer;
}

function status(renderer: ReactTestRenderer.ReactTestRenderer) {
  return renderer.root.findAllByProps({ testID: 'smoke-status' })[0].props
    .children;
}

test('runs native media operations and reports verified completion without a plugin', async () => {
  const renderer = await renderApp();
  expect(pipeline).toHaveBeenCalledTimes(1);
  expect(video.merge).toHaveBeenCalledTimes(1);
  expect(
    jest.mocked(transform).mock.calls.map(([request]) => request.profile)
  ).toEqual(['mp4', 'm4a', 'jpeg']);
  expect(status(renderer)).toContain('JPEG export passed.');
  expect(JSON.stringify(renderer.toJSON())).toContain('Extracted video frame');
  expect(getBuildInfo).not.toHaveBeenCalled();
  expect(Settings.set).toHaveBeenCalledWith({
    RNFFTestResult: JSON.stringify({
      nonce: 'test-nonce',
      info: { native: true, videoExport: true, plugin: false },
    }),
  });
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('runs the optional FLAC scenario and reports the combined engine', async () => {
  jest.mocked(isFFmpegAvailable).mockReturnValue(true);
  const renderer = await renderApp();
  expect(
    jest.mocked(transform).mock.calls.map(([request]) => request.profile)
  ).toEqual(['mp4', 'm4a', 'jpeg', 'flac']);
  expect(status(renderer)).toContain('FLAC export also passed.');
  expect(getBuildInfo).toHaveBeenCalledTimes(1);
  expect(Settings.set).toHaveBeenCalledWith({
    RNFFTestResult: JSON.stringify({
      nonce: 'test-nonce',
      info: {
        native: true,
        videoExport: true,
        plugin: true,
        ffmpegVersion: 'test',
        configuration: 'restricted',
      },
    }),
  });
  await ReactTestRenderer.act(async () => renderer.unmount());
});

test('stops after a failed native export and does not report success', async () => {
  jest.mocked(transform).mockReturnValueOnce({
    id: 1,
    cancel: jest.fn(),
    result: Promise.resolve({ returnCode: 1, cancelled: false }),
  });
  const renderer = await renderApp();
  expect(status(renderer)).toContain('mp4 failed with code 1');
  expect(transform).toHaveBeenCalledTimes(1);
  expect(pipeline).not.toHaveBeenCalled();
  expect(Settings.set).not.toHaveBeenCalled();
  await ReactTestRenderer.act(async () => renderer.unmount());
});
