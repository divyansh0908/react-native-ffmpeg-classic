import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

function backend() {
  const remove = mock.fn();
  return {
    remove,
    onProgress: mock.fn(() => ({ remove })),
    onLog: mock.fn(() => ({ remove })),
    exportVideo: mock.fn(async () => 0),
    transform: mock.fn(async () => 255),
    cancel: mock.fn(),
    probe: mock.fn(
      async () => '{"format":"mp4","durationUs":null,"streams":[]}'
    ),
  };
}
const native = backend();
let plugin = null;
globalThis.mediaRegistry = {
  getEnforcing(name) {
    assert.equal(name, 'NativeMediaForge');
    return native;
  },
  get(name) {
    assert.equal(name, 'NativeFFmpegClassic');
    return plugin;
  },
};
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === 'react-native')
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export const TurboModuleRegistry=globalThis.mediaRegistry',
      };
    return next(
      name.startsWith('./') && context.parentURL?.includes('/src/')
        ? name + '.ts'
        : name,
      context
    );
  },
});
const { default: Media, isFFmpegAvailable } = await import('../src/index.ts');
hooks.deregister();
delete globalThis.mediaRegistry;
const input = 'file:///a%20b',
  output = '/out';
const request = { input, output, profile: 'mp4' };
const trim = { type: 'trim', startMs: 5, endMs: 100 };

test('native sessions filter progress, cancel and unsubscribe', async () => {
  assert.equal(isFFmpegAvailable(), false);
  const onProgress = mock.fn();
  const session = Media.transform(
    { ...request, edits: [trim, { type: 'mute' }] },
    { onProgress }
  );
  const { id } = session;
  assert.deepEqual(native.transform.mock.calls.at(-1).arguments, [
    id,
    '/a b',
    output,
    'mp4',
    [1, 5, 100, 16],
  ]);
  const emit = native.onProgress.mock.calls.at(-1).arguments[0];
  emit({ sessionId: id + 1 });
  emit({ sessionId: id });
  assert.equal(onProgress.mock.callCount(), 1);
  session.cancel();
  assert.deepEqual(native.cancel.mock.calls.at(-1).arguments, [id]);
  assert.deepEqual(await session.result, { returnCode: 255, cancelled: true });
  assert.equal(native.remove.mock.callCount(), 1);
});

test('native helpers and probe', async () => {
  await Media.extractAudio(input, output).result;
  assert.deepEqual(native.transform.mock.calls.at(-1).arguments.slice(3), [
    'm4a',
    [],
  ]);
  await Media.thumbnail(input, output, 42).result;
  assert.deepEqual(native.transform.mock.calls.at(-1).arguments.slice(3), [
    'jpeg',
    [14, 42],
  ]);
  assert.deepEqual(await Media.probe(input), {
    format: 'mp4',
    durationUs: null,
    streams: [],
  });
  assert.deepEqual(native.probe.mock.calls.at(-1).arguments, ['/a b']);
});

test('reject incompatible edits and unsafe requests before dispatch', () => {
  for (const patch of [
    { output: '/a b' },
    { edits: [trim, trim] },
    { input: 'https://site' },
    { args: ['-y'] },
    { edits: [{ type: 'resize', width: 2, height: 2 }] },
    { profile: 'jpeg', edits: [trim] },
    { profile: 'm4a', edits: [{ type: 'mute' }] },
  ])
    assert.throws(() => Media.transform({ ...request, ...patch }));
});

test('optional plugin routes only FFmpeg profiles and cleans up rejection', async () => {
  const audio = { ...request, profile: 'flac', edits: [trim] };
  assert.throws(
    () => Media.transform(audio),
    /react-native-media-forge-ffmpeg/
  );
  assert.deepEqual(Media.capabilities().ffmpeg, []);
  plugin = backend();
  assert.ok(Media.capabilities().ffmpeg.includes('flac'));
  await Media.probe(input, 'ffmpeg');
  assert.equal(plugin.probe.mock.callCount(), 1);
  assert.equal(Media.isFFmpegAvailable(), true);
  await Media.transform(request).result;
  assert.equal(plugin.transform.mock.callCount(), 0);
  plugin.transform.mock.mockImplementation(async () => {
    throw Error('failed');
  });
  const session = Media.transform(audio, {
    onLog: mock.fn(),
    onProgress: mock.fn(),
  });
  session.cancel();
  assert.deepEqual(plugin.cancel.mock.calls[0].arguments, [session.id]);
  assert.deepEqual(plugin.transform.mock.calls[0].arguments.slice(3), [
    'flac',
    [1, 5, 100],
  ]);
  await assert.rejects(session.result, /failed/);
  assert.equal(plugin.remove.mock.callCount(), 2);
});

const rect = { width: 640, height: 480, x: 12, y: 20 };
const video = Media.video;
test('video helpers normalize paths and dispatch native operations', async () => {
  for (const [session, edits] of [
    [video.compress(input, output), [17, 3000000]],
    [video.compress(input, output, { preset: 'small' }), [17, 1000000]],
    [video.compress(input, output, { bitrate: 100000 }), [17, 100000]],
    [video.trim(input, output, 5, 100), [1, 5, 100, 17, 3000000]],
    [video.resize(input, output, 320, 240), [8, 320, 240, 17, 3000000]],
    [video.rotate(input, output, 270), [10, 3, 17, 3000000]],
    [video.crop(input, output, rect), [9, 640, 480, 12, 20, 17, 3000000]],
  ]) {
    const call = native.exportVideo.mock.calls.find(
      c => c.arguments[0] === session.id
    );
    assert.deepEqual(call.arguments, [session.id, ['/a b'], output, edits]);
    assert.deepEqual(await session.result, { returnCode: 0, cancelled: false });
  }
  const session = video.merge([input, '/second'], output, { mute: true });
  assert.deepEqual(native.exportVideo.mock.calls.at(-1).arguments, [
    session.id,
    ['/a b', '/second'],
    output,
    [16, 17, 3000000],
  ]);
  await session.result;
});

test('pipeline exports once in fixed order and shares session lifecycle', async () => {
  const count = native.exportVideo.mock.callCount();
  const removed = native.remove.mock.callCount();
  const onProgress = mock.fn();
  const chain = Media.pipeline(input)
    .resize(320, 240)
    .rotate(90)
    .compress({ preset: 'high' })
    .crop(rect)
    .trim(0, 500);
  assert.equal(native.exportVideo.mock.callCount(), count);
  native.exportVideo.mock.mockImplementationOnce(async () => 255);
  const session = chain.export(output, { onProgress, mute: true });
  assert.equal(native.exportVideo.mock.callCount(), count + 1);
  assert.deepEqual(
    native.exportVideo.mock.calls.at(-1).arguments[3],
    [1, 0, 500, 9, 640, 480, 12, 20, 10, 1, 8, 320, 240, 16, 17, 6000000]
  );
  const emit = native.onProgress.mock.calls.at(-1).arguments[0];
  emit({ sessionId: session.id - 1 });
  emit({ sessionId: session.id });
  assert.equal(onProgress.mock.callCount(), 1);
  session.cancel();
  assert.deepEqual(native.cancel.mock.calls.at(-1).arguments, [session.id]);
  assert.deepEqual(await session.result, { returnCode: 255, cancelled: true });
  assert.equal(native.remove.mock.callCount(), removed + 1);
});

test('invalid video requests never dispatch', () => {
  const count = native.exportVideo.mock.callCount();
  for (const invalid of [
    () => video.merge([], output),
    () => video.merge(Array(17).fill(input), output),
    () => video.merge([input, 'relative'], output),
    () => video.merge(['/other', input], '/a b'),
    () => video.merge([input, input], output, { trim }),
    () => video.rotate(input, output, 45),
    () => video.resize(input, output, 0, 10),
    () => video.crop(input, output, { ...rect, x: -1 }),
    () => video.trim(input, output, 2, 2),
    () => Media.pipeline(input).rotate(90).rotate(180).export(output),
    () => Media.pipeline(input).compress().compress().export(output),
    ...[
      { preset: 'unknown' },
      { preset: 'small', bitrate: 100000 },
      { bitrate: 99999 },
      { bitrate: 100000001 },
      { bitrate: NaN },
    ].map(options => () => video.compress(input, output, options)),
  ])
    assert.throws(invalid);
  assert.equal(native.exportVideo.mock.callCount(), count);
});

test('native exports ignore plugin log callbacks', async () => {
  const logSubscriptions = native.onLog.mock.callCount();
  const onLog = mock.fn();
  await Media.transform(request, { onLog }).result;
  assert.equal(native.onLog.mock.callCount(), logSubscriptions);
  assert.equal(onLog.mock.callCount(), 0);
});

test('session subscriptions are removed if native dispatch throws synchronously', () => {
  const previous = native.remove.mock.callCount();
  native.transform.mock.mockImplementationOnce(() => {
    throw Error('dispatch failed');
  });
  assert.throws(
    () => Media.transform(request, { onProgress: mock.fn() }),
    /dispatch failed/
  );
  assert.equal(native.remove.mock.callCount(), previous + 1);
});

test('pipelines can branch without changing the original edit plan', async () => {
  const base = Media.pipeline(input).trim(0, 500);
  const small = base.resize(320, 240);
  const rotated = base.rotate(90);
  for (const [branch, edits] of [
    [base, [1, 0, 500, 17, 3000000]],
    [small, [1, 0, 500, 8, 320, 240, 17, 3000000]],
    [rotated, [1, 0, 500, 10, 1, 17, 3000000]],
  ]) {
    const session = branch.export(output);
    assert.deepEqual(native.exportVideo.mock.calls.at(-1).arguments[3], edits);
    await session.result;
  }
});

test('invalid options fail before dispatch or listener registration', () => {
  const transformCount = native.transform.mock.callCount();
  const exportCount = native.exportVideo.mock.callCount();
  const subscriptionCount = native.onProgress.mock.callCount();
  for (const options of [
    null,
    [],
    { args: ['-y'] },
    { onProgress: true },
    { onLog: 'bad' },
  ]) {
    assert.throws(() => Media.transform(request, options));
  }
  assert.throws(() => video.compress(input, output, { onProgress: 42 }));
  assert.equal(native.transform.mock.callCount(), transformCount);
  assert.equal(native.exportVideo.mock.callCount(), exportCount);
  assert.equal(native.onProgress.mock.callCount(), subscriptionCount);
});

test('sessions retain their original callbacks across options mutation and isolate concurrent events', async () => {
  const firstProgress = mock.fn();
  const secondProgress = mock.fn();
  const replacement = mock.fn();
  const options = { onProgress: firstProgress };
  const first = Media.transform(request, options);
  const emitFirst = native.onProgress.mock.calls.at(-1).arguments[0];
  options.onProgress = replacement;
  const second = Media.transform(request, { onProgress: secondProgress });
  const emitSecond = native.onProgress.mock.calls.at(-1).arguments[0];
  for (const listener of [emitFirst, emitSecond]) {
    listener({ sessionId: first.id });
    listener({ sessionId: second.id });
  }
  assert.equal(firstProgress.mock.callCount(), 1);
  assert.equal(secondProgress.mock.callCount(), 1);
  assert.equal(replacement.mock.callCount(), 0);
  await Promise.all([first.result, second.result]);
});

test('unknown probe engines and invalid log levels do not cross the native boundary', async () => {
  const count = native.probe.mock.callCount();
  await assert.rejects(
    Media.probe(input, 'unknown'),
    /Unsupported probe engine/
  );
  assert.equal(native.probe.mock.callCount(), count);
  for (const level of [NaN, Infinity, 1.5, 2147483648]) {
    assert.throws(() => Media.setLogLevel(level), /integer FFmpeg log level/);
  }
});

test('public namespace retains the documented operations after moving modules', () => {
  assert.deepEqual(Object.keys(Media).sort(), [
    'capabilities',
    'extractAudio',
    'getBuildInfo',
    'isFFmpegAvailable',
    'pipeline',
    'probe',
    'setLogLevel',
    'thumbnail',
    'transform',
    'video',
  ]);
  assert.deepEqual(Object.keys(Media.video).sort(), [
    'compress',
    'crop',
    'merge',
    'presets',
    'resize',
    'rotate',
    'trim',
  ]);
});
