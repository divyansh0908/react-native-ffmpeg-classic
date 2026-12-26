import { createSessionRunner } from '../src/smoke/sessionRunner';

test('stopping cancels the active job and prevents another from starting', async () => {
  const runner = createSessionRunner();
  const cancel = jest.fn();
  let settle: (result: {
    returnCode: number;
    cancelled: boolean;
  }) => void = () => {
    throw Error('Session was not started');
  };
  const result = new Promise<{ returnCode: number; cancelled: boolean }>(
    resolve => {
      settle = resolve;
    }
  );
  const start = jest.fn(() => ({ id: 1, cancel, result }));
  const pending = runner.run(start, 'Export failed');

  runner.stop();
  expect(cancel).toHaveBeenCalledTimes(1);
  settle({ returnCode: 255, cancelled: true });
  await expect(pending).rejects.toThrow('Stopped');
  await expect(runner.run(start, 'Export failed')).rejects.toThrow('Stopped');
  expect(start).toHaveBeenCalledTimes(1);
});

test('a settled session is no longer owned by the runner', async () => {
  const runner = createSessionRunner();
  const cancel = jest.fn();
  await runner.run(
    () => ({
      id: 1,
      cancel,
      result: Promise.resolve({ returnCode: 0, cancelled: false }),
    }),
    'Export failed'
  );
  runner.stop();
  expect(cancel).not.toHaveBeenCalled();
});
