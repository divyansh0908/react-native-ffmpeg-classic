import Media, {
  transform,
  probe,
  type Request,
} from '../../packages/ffmpeg/src';
import native from '../../packages/ffmpeg/src/NativeFFmpegClassic';

jest.mock('../../packages/ffmpeg/src/NativeFFmpegClassic', () => ({
  transform: jest.fn(),
  cancel: jest.fn(),
  probe: jest.fn(),
  onProgress: jest.fn(),
  onLog: jest.fn(),
}));

const request: Request = {
  input: 'file:///tmp/a%20b.wav',
  output: '/tmp/out.wav',
  profile: 'wav-pcm16',
};
test('no command surface, no URL inputs or raw options', () => {
  expect(Media).not.toHaveProperty('execute');
  expect(Media).not.toHaveProperty('parseCommand');
  for (const patch of [
    { input: '-i' },
    { output: 'https://site' },
    { args: ['-y'] },
    { profile: 'mp4' },
    { edits: [{ type: 'filter', value: 'x' }] },
    { edits: [{ type: 'resize', width: 2, height: 2 }] },
    { edits: [{ type: 'volume', gainDb: NaN }] },
    { edits: [{ type: 'volume', gainDb: 4, option: '-i' }] },
  ]) {
    expect(() => transform({ ...request, ...patch } as Request)).toThrow();
  }
});
test('ordered edits, cancellation and cleanup', async () => {
  const remove = jest.fn(),
    callback = jest.fn();
  (native.onLog as jest.Mock).mockReturnValue({ remove });
  (native.transform as jest.Mock).mockResolvedValue(255);
  const s = transform(
    {
      ...request,
      edits: [
        { type: 'trim', startMs: 10, endMs: 500 },
        { type: 'volume', gainDb: -3 },
      ],
    },
    { onLog: callback }
  );
  expect(native.transform).toHaveBeenCalledWith(
    s.id,
    '/tmp/a b.wav',
    request.output,
    request.profile,
    [1, 10, 500, 2, -3]
  );
  const listener = (native.onLog as jest.Mock).mock.calls[0][0];
  listener({ sessionId: s.id + 1 });
  listener({ sessionId: s.id });
  expect(callback).toHaveBeenCalledTimes(1);
  s.cancel();
  expect(native.cancel).toHaveBeenCalledWith(s.id);
  expect(await s.result).toEqual({ returnCode: 255, cancelled: true });
  expect(remove).toHaveBeenCalledTimes(1);
});
test('rejection removes progress listener', async () => {
  const remove = jest.fn();
  (native.onProgress as jest.Mock).mockReturnValue({ remove });
  (native.transform as jest.Mock).mockRejectedValueOnce(Error('Output exists'));
  await expect(
    transform(request, { onProgress: jest.fn() }).result
  ).rejects.toThrow();
  expect(remove).toHaveBeenCalledTimes(1);
});
test('probe only accepts local files', async () => {
  (native.probe as jest.Mock).mockResolvedValue('{"streams":[]}');
  await probe('file://localhost/tmp/%2520');
  expect(native.probe).toHaveBeenCalledWith('/tmp/%20');
  for (const path of [
    'file://other/file',
    'file:///tmp/%00',
    'content://x',
    'ph://x',
    'data:xyz',
    'pipe:0',
  ])
    await expect(probe(path)).rejects.toThrow();
});
test('partial listener setup is cleaned up', () => {
  const remove = jest.fn();
  (native.onLog as jest.Mock).mockReturnValueOnce({ remove });
  (native.onProgress as jest.Mock).mockImplementationOnce(() => {
    throw Error('Subscription failed');
  });
  expect(() =>
    transform(request, { onLog: jest.fn(), onProgress: jest.fn() })
  ).toThrow('Subscription failed');
  expect(remove).toHaveBeenCalledTimes(1);
});

test('invalid callback options fail before native work', () => {
  const callCount = (native.transform as jest.Mock).mock.calls.length;
  for (const options of [
    null,
    { raw: '-y' },
    { onProgress: 1 },
    { onLog: true },
  ]) {
    expect(() => transform(request, options as never)).toThrow();
  }
  expect(native.transform).toHaveBeenCalledTimes(callCount);
});

test('direct plugin sessions retain the callback registered at dispatch', async () => {
  const handleLog = jest.fn();
  const replacement = jest.fn();
  const options = { onLog: handleLog };
  (native.onLog as jest.Mock).mockReturnValueOnce({ remove: jest.fn() });
  (native.transform as jest.Mock).mockResolvedValueOnce(0);
  const session = transform(request, options);
  const listener = (native.onLog as jest.Mock).mock.calls.at(-1)?.[0];
  options.onLog = replacement;
  listener({ sessionId: session.id });
  expect(handleLog).toHaveBeenCalledTimes(1);
  expect(replacement).not.toHaveBeenCalled();
  expect(await session.result).toEqual({ returnCode: 0, cancelled: false });
});
