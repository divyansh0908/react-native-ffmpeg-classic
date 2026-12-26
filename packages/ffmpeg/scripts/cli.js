#!/usr/bin/env node
// Consumer CLI: validate arguments and local prerequisites before starting a platform build.
'use strict';

const { spawnSync } = require('node:child_process');
const { readFileSync, accessSync, constants } = require('node:fs');
const { join } = require('node:path');
const dir = join(__dirname, '..', 'ffmpeg-build');
const config = readFileSync(join(dir, 'versions.env'), 'utf8');
const abis = config.match(/^ANDROID_ABIS="([^"]+)"/m)[1].split(' ');
const ndk = config.match(/^ANDROID_NDK_VERSION=([\d.]+)/m)[1];
const usage = [
  'Usage: media-forge-ffmpeg <doctor|build> <ios|android> [Android ABIs...]',
  'Android defaults to all supported ABIs: ' + abis.join(' '),
  'doctor checks prerequisites offline. build compiles FFmpeg locally.',
].join('\n');

function main([command, platform, ...targets]) {
  if (command === '--help' || command === '-h') {
    console.log(usage);
    return 0;
  }
  const ios = platform === 'ios';
  if (
    !['build', 'doctor'].includes(command) ||
    (!ios && platform !== 'android') ||
    (ios && targets.length) ||
    targets.some(t => !abis.includes(t))
  ) {
    console.error(usage);
    return 2;
  }
  const mac = process.platform === 'darwin';
  const errors = [];
  if (ios && !mac) errors.push('iOS builds require macOS with Xcode.');
  if (!ios && !mac && process.platform !== 'linux')
    errors.push('Use Linux or macOS for Android.');
  if (/\s/.test(dir)) errors.push('Move the app to a path without spaces.');
  const tools = ['bash', 'git', 'make', 'python3', 'pkg-config', 'cc'];
  if (ios || !targets.length || targets.some(t => t.startsWith('x86')))
    tools.push('nasm');
  for (const tool of tools) {
    if (spawnSync(tool, ['--version'], { stdio: 'ignore' }).status !== 0)
      errors.push('Missing tool: ' + tool);
  }
  if (ios && mac) {
    for (const sdk of ['iphoneos', 'iphonesimulator']) {
      if (
        spawnSync('xcrun', ['--sdk', sdk, '--show-sdk-path'], {
          stdio: 'ignore',
        }).status !== 0
      )
        errors.push('Select Xcode with the ' + sdk + ' SDK.');
    }
  }
  if (!ios) {
    const sdk =
      process.env.ANDROID_HOME ||
      process.env.ANDROID_SDK_ROOT ||
      join(
        require('node:os').homedir(),
        mac ? 'Library/Android/sdk' : 'Android/Sdk'
      );
    process.env.ANDROID_HOME = sdk;
    const host = mac ? 'darwin-x86_64' : 'linux-x86_64';
    try {
      accessSync(
        join(sdk, 'ndk', ndk, 'toolchains/llvm/prebuilt', host, 'bin/clang'),
        constants.X_OK
      );
    } catch {
      errors.push(
        'Install NDK ' + ndk + ' in ' + sdk + ' or set ANDROID_HOME.'
      );
    }
  }
  if (errors.length) {
    console.error(errors.join('\n'));
    return 1;
  }
  console.log('Build prerequisites found for ' + platform);
  if (command === 'doctor') return 0;
  const script = join(dir, ios ? 'local-ios.sh' : 'build-android.sh');
  const result = spawnSync('bash', [script, ...targets], { stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  return result.status ?? 1;
}
process.exitCode = main(process.argv.slice(2));
