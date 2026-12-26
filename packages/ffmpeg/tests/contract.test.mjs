import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

const hooks = registerHooks({
  resolve(name, context, next) {
    return next(
      name.startsWith('./') && context.parentURL?.includes('/src/')
        ? name + '.ts'
        : name,
      context
    );
  },
});
const { encode } = await import('../src/edits.ts');
const { encode: route } = await import('../../core/src/edits.ts');
hooks.deregister();

test('independently published edit protocol and validation sources stay in sync', () => {
  for (const file of ['editProtocol.ts', 'validation.ts']) {
    const plugin = readFileSync(
      new URL('../src/' + file, import.meta.url),
      'utf8'
    );
    const core = readFileSync(
      new URL('../../core/src/' + file, import.meta.url),
      'utf8'
    );
    assert.equal(plugin, core, file);
  }
});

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

// Check every public plugin opcode against its documented wire representation.
test('all plugin edit instructions preserve their numeric wire format', () => {
  const cases = [
    [{ type: 'trim', startMs: 20, endMs: 100 }, [1, 20, 100]],
    [{ type: 'volume', gainDb: -3 }, [2, -3]],
    [{ type: 'resample', sampleRateHz: 48000 }, [3, 48000]],
    [{ type: 'channels', count: 2 }, [4, 2]],
    [{ type: 'fadeIn', durationMs: 100 }, [5, 100]],
    [{ type: 'fadeOut', durationMs: 100 }, [6, 100]],
    [{ type: 'speed', factor: 1.25 }, [7, 1250]],
    [{ type: 'resize', width: 640, height: 480 }, [8, 640, 480]],
    [
      { type: 'crop', width: 320, height: 240, x: 10, y: 20 },
      [9, 320, 240, 10, 20],
    ],
    [{ type: 'rotate', degrees: 270 }, [10, 3]],
    [{ type: 'flipHorizontal' }, [11]],
    [{ type: 'flipVertical' }, [12]],
    [{ type: 'grayscale' }, [13]],
    [{ type: 'frameAt', timeMs: 100 }, [14, 100]],
    [{ type: 'fps', rate: 30 }, [15, 30]],
    [{ type: 'mute' }, [16]],
  ];
  for (const [edit, values] of cases) {
    const request = {
      input: '/input',
      output: '/output',
      profile: edit.type === 'frameAt' ? 'png' : 'avi-ffv1',
      edits: [edit],
    };
    assert.deepEqual(encode(request).values, values, edit.type);
    assert.deepEqual(route(request).values, values, edit.type);
  }
});

test('both encoders accept only local authorities and reject malformed edits before dispatch', () => {
  const request = { input: '/input', output: '/output', profile: 'png' };
  for (const encoder of [encode, route]) {
    for (const input of [
      'file://remote/path',
      'file://%2Ftmp/input',
      'file://localhost%2Ftmp/input',
      'file:///tmp/input?query=1',
      'file:///tmp/input#fragment',
      'file:///tmp/%00',
      'file:///tmp/%ZZ',
    ]) {
      assert.throws(() => encoder({ ...request, input }));
    }
    assert.equal(
      encoder({ ...request, input: 'file://localhost/tmp/a%23b%3Fc' }).input,
      '/tmp/a#b?c'
    );
    assert.equal(
      encoder({ ...request, input: '/tmp/a%20b' }).input,
      '/tmp/a%20b'
    );
    for (const edits of [
      [null],
      [{ type: 'unknown' }],
      [
        { type: 'frameAt', timeMs: 0 },
        { type: 'frameAt', timeMs: 100 },
      ],
    ]) {
      assert.throws(() => encoder({ ...request, edits }));
    }
    // Other compatible repeatable filters preserve their order.
    assert.deepEqual(
      encoder({
        ...request,
        edits: [{ type: 'flipHorizontal' }, { type: 'flipHorizontal' }],
      }).values,
      [11, 11]
    );
  }
});

test('both encoders reject unsupported profile values without coercion', () => {
  for (const encoder of [encode, route]) {
    for (const profile of ['constructor', '__proto__', ['flac'], null]) {
      assert.throws(
        () => encoder({ input: '/input', output: '/output', profile }),
        /Unsupported profile/
      );
    }
  }
});
