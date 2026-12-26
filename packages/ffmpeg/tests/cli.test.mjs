import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../scripts/cli.js', import.meta.url));

test('doctor is offline and build forwards only supported ABIs and propagates failure', t => {
  const dir = mkdtempSync(join(tmpdir(), 'forge-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (...args) => {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: { PATH: dir, ANDROID_HOME: dir },
    });
    // Distinguish a CLI exit code from an OS failure to launch the process.
    assert.ifError(result.error);
    return result;
  };
  const stub = (name, body = 'exit 0') =>
    writeFileSync(join(dir, name), '#!/bin/sh\n' + body + '\n', {
      mode: 0o755,
    });
  for (const name of ['git', 'make', 'cc', 'python3', 'pkg-config', 'nasm'])
    stub(name);
  stub(
    'bash',
    'if [ "$1" = --version ]; then exit 0; fi\nprintf "%s\\n" "$@"\nexit 17'
  );
  const missing = run('doctor', 'android');
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Install NDK/);
  const ndk = missing.stderr.match(/Install NDK ([\d.]+)/)[1];
  const host = process.platform === 'darwin' ? 'darwin' : 'linux';
  const bin =
    'ndk/' + ndk + '/toolchains/llvm/prebuilt/' + host + '-x86_64/bin';
  mkdirSync(join(dir, bin), { recursive: true });
  stub(bin + '/clang');
  assert.equal(run('doctor', 'android').status, 0);
  assert.equal(run('build', 'android', '../bad').status, 2);
  assert.equal(run('build', 'ios', 'arm64-v8a').status, 2);
  const build = run('build', 'android', 'arm64-v8a', 'x86_64');
  assert.equal(build.status, 17);
  assert.match(build.stdout, /build-android\.sh\narm64-v8a\nx86_64\n$/);
});
