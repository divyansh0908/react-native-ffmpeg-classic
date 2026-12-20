import { execute, parseCommand, probe } from '../../src';
import native from '../../src/NativeFFmpegClassic';

jest.mock('../../src/NativeFFmpegClassic', () => ({
  execute: jest.fn(),
  cancel: jest.fn(),
  probe: jest.fn(),
  onProgress: jest.fn(),
  onLog: jest.fn(),
}));

test('quotes, empty tokens and literal escapes', () => {
  expect(parseCommand(`-i "my file" '' a\\ b '$HOME'`)).toEqual([
    '-i',
    'my file',
    '',
    'a b',
    '$HOME',
  ]);
  expect(() => parseCommand("'missing")).toThrow();
});

test('session events are filtered and subscriptions are removed', async () => {
  const remove = jest.fn();
  const callback = jest.fn();
  const events = native.onLog as jest.Mock;
  events.mockReturnValue({ remove });
  (native.execute as jest.Mock).mockResolvedValue(255);
  const s = execute(['-i', 'file:///tmp/a%20b.wav', '-'], { onLog: callback });
  expect(native.execute).toHaveBeenCalledWith(s.id, [
    '-i',
    '/tmp/a b.wav',
    '-',
  ]);
  const listener = events.mock.calls[0][0];
  listener({ sessionId: s.id + 1 });
  listener({ sessionId: s.id });
  expect(callback).toHaveBeenCalledTimes(1);
  s.cancel();
  expect(native.cancel).toHaveBeenCalledWith(s.id);
  expect(await s.result).toEqual({ returnCode: 255, cancelled: true });
  expect(remove).toHaveBeenCalledTimes(1);
});

test('probe decodes local URLs exactly once and rejects unsafe paths', async () => {
  (native.probe as jest.Mock).mockResolvedValue('{"streams":[]}');
  await expect(probe('file://localhost/tmp/%2520')).resolves.toEqual({
    streams: [],
  });
  expect(native.probe).toHaveBeenCalledWith('/tmp/%20');
  for (const path of [
    'file://other/file',
    'file:///tmp/%00',
    'content://x',
    'ph://x',
  ]) {
    await expect(probe(path)).rejects.toThrow();
  }
});
