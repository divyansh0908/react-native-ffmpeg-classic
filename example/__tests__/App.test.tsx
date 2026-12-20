/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

jest.mock('react-native-ffmpeg-classic', () => ({
  probe: async () => ({ streams: [{ sampleRate: 8000, codec: 'pcm_s16le' }] }),
  getBuildInfo: () => ({ libraries: {}, components: {} }),
  execute: () => ({ result: new Promise(() => {}), cancel: jest.fn() }),
}));

test('renders correctly', async () => {
  await ReactTestRenderer.act(() => {
    ReactTestRenderer.create(<App />);
  });
}, 30000);
