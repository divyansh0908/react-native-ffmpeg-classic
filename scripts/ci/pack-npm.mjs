// Pack only the source allowlist. Keep the checkout private.
import { verifyConsumers } from './verify-consumer.mjs';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
const dist = resolve(root, 'dist');
const repo = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
for (const workspace of repo.workspaces) pack(workspace);
verifyConsumers({ requireCli: false });

function pack(workspace) {
  const cwd = join(root, workspace);
  const pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'));
  const ffmpeg = workspace === 'packages/ffmpeg';
  const expected = 'react-native-media-forge' + (ffmpeg ? '-ffmpeg' : '');
  if (pkg.name !== expected || pkg.version !== repo.version)
    throw Error('Unexpected package name or version in ' + workspace);
  const stage = mkdtempSync(join(tmpdir(), 'media-forge-source-'));
  function files(packageDir) {
    const [info] = JSON.parse(
      execFileSync(
        'npm',
        [
          'pack',
          '--workspaces=false',
          '--offline',
          '--json',
          '--ignore-scripts',
          '--dry-run',
        ],
        {
          cwd: packageDir,
          stdio: ['ignore', 'pipe', 'inherit'],
          encoding: 'utf8',
        }
      )
    );
    const paths = info.files.map(f => f.path).sort();
    for (const file of paths) {
      if (
        !/^(LICENSE|scripts\/cli\.js|README\.md|package\.json|react-native\.config\.js|[\w-]+\.podspec|android\/build\.gradle|android\/src\/main\/AndroidManifest\.xml|android\/CMakeLists\.txt|(android|src|cpp|ios|scripts|ffmpeg-build)\/[\w./-]+\.(ts|h|hpp|cpp|kt|java|swift|m|mm|py|mk|env|flags|sh|cmake))$/.test(
          file
        )
      )
        throw Error('Unexpected package file ' + file);
    }
    for (const file of [
      ...pkg.files.filter(f => f.includes('.') && !f.includes('*')),
      'src/index.ts',
      'src/edits.ts',
      'src/editProtocol.ts',
      'src/metadata.ts',
      'src/session.ts',
      'src/transform.ts',
      'src/validation.ts',
      'LICENSE',
      'README.md',
      ...(ffmpeg
        ? [
            'src/NativeFFmpegClassic.ts',
            'cpp/NativeFFmpegClassic.h',
            'ios/FFmpegClassicModuleProvider.h',
            'cpp/MediaPlan.h',
            'cpp/NativeFFmpegClassic.cpp',
            'ios/FFmpegClassicModuleProvider.mm',
            ...['rnff.h', 'prepare.py', 'embed.mk'].map(
              f => 'ffmpeg-build/patches/fftools/' + f
            ),
          ]
        : [
            'src/NativeMediaForge.ts',
            'src/backend.ts',
            'src/video.ts',
            'android/src/main/AndroidManifest.xml',
            'android/src/main/java/com/mediaforge/MediaForgePackage.java',
            'android/src/main/java/com/mediaforge/MediaForgeModule.java',
            'android/src/main/java/com/mediaforge/VideoExport.java',
            'ios/MFVideoEdits.hpp',
            'ios/MFMP4.hpp',
            'ios/MFVideoExport.h',
            'ios/MFVideoExport.mm',
            'ios/MediaForge.h',
            'ios/MediaForge.mm',
            'MediaForge.podspec',
          ]),
    ]) {
      if (!paths.includes(file)) throw Error('Missing ' + file);
    }
    return paths;
  }
  try {
    const paths = files(cwd);
    for (const path of paths) {
      mkdirSync(dirname(join(stage, path)), { recursive: true });
      copyFileSync(join(cwd, path), join(stage, path));
    }
    delete pkg.private;
    delete pkg.scripts;
    // Metro supplies these peers from the app during workspace development.
    delete pkg.peerDependenciesMeta;
    writeFileSync(
      join(stage, 'package.json'),
      JSON.stringify(pkg, null, 2) + '\n'
    );
    if (JSON.stringify(files(stage)) !== JSON.stringify(paths))
      throw Error('Staged files changed');
    mkdirSync(dist, { recursive: true });
    const [info] = JSON.parse(
      execFileSync(
        'npm',
        [
          'pack',
          '--workspaces=false',
          '--offline',
          '--json',
          '--ignore-scripts',
          '--pack-destination',
          dist,
        ],
        { cwd: stage, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' }
      )
    );
    console.log(info.filename, paths.length, 'source package files');
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
