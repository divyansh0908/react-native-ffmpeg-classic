// Run after packing and installing the example's dev dependencies.
// Only React Native tooling is borrowed. Both libraries must resolve from tarballs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const tooling = join(root, "example/node_modules");
const cli = join(tooling, "@react-native-community/cli/build/bin.js");
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const { version } = read(join(root, "package.json"));
const core = "react-native-media-forge";
const engine = core + "-ffmpeg";

export function verifyConsumers({ requireCli = true } = {}) {
  const discover = existsSync(cli);
  if (!discover && !requireCli)
    console.log(
      "Skipping native discovery until example dependencies are installed"
    );
  if (requireCli)
    assert(discover, "Install example dependencies for React Native discovery");
  for (const names of [[core], [core, engine]]) {
    const cwd = realpathSync(mkdtempSync(join(tmpdir(), "media-forge-app-")));
    try {
      const manifest = join(cwd, "package.json");
      const modules = join(cwd, "node_modules");
      const app = { name: "consumer", version: "1.0.0", private: true };
      writeFileSync(manifest, JSON.stringify(app));
      execFileSync(
        "npm",
        [
          "install",
          "--offline",
          "--ignore-scripts",
          "--legacy-peer-deps",
          "--no-audit",
          "--no-fund",
          "--cache",
          join(cwd, ".cache"),
          ...names.map((name) =>
            join(root, "dist", name + "-" + version + ".tgz")
          ),
        ],
        { cwd, stdio: "inherit" }
      );
      const require = createRequire(manifest);
      assert.equal(existsSync(join(modules, engine)), names.includes(engine));
      const builder = join(modules, ".bin", "media-forge-ffmpeg");
      assert.equal(existsSync(builder), names.includes(engine));
      if (names.includes(engine)) {
        assert.match(
          execFileSync(builder, ["--help"], { cwd, encoding: "utf8" }),
          /doctor\|build/
        );
        assert.throws(
          () =>
            execFileSync(builder, ["build", "android", "unknown"], {
              cwd,
              stdio: "pipe",
            }),
          { status: 2 }
        );
        assert(!existsSync(join(modules, engine, "prebuilt")));
      }
      for (const name of names) {
        const dir = join(modules, name);
        const pkg = read(join(dir, "package.json"));
        assert.equal(pkg.name, name);
        assert.equal(pkg.version, version);
        assert(!pkg.private && !pkg.scripts && !pkg.peerDependenciesMeta);
        assert(
          pkg.peerDependencies.react && pkg.peerDependencies["react-native"]
        );
        assert.equal(require.resolve(name), join(dir, "src/index.ts"));
        for (const key of ["types", "react-native", "source"])
          assert.equal(pkg[key], pkg.main);
        assert.equal(
          pkg.codegenConfig.name,
          name === core ? "MediaForgeSpec" : "RNFFmpegClassicSpec"
        );
      }
      if (discover) {
        const installed = read(manifest);
        symlinkSync(
          join(tooling, "react-native"),
          join(modules, "react-native"),
          "dir"
        );
        installed.dependencies["react-native"] = read(
          join(tooling, "react-native/package.json")
        ).version;
        writeFileSync(manifest, JSON.stringify(installed));
        const { dependencies } = JSON.parse(
          execFileSync(process.execPath, [cli, "config"], {
            cwd,
            encoding: "utf8",
            stdio: ["ignore", "pipe", "inherit"],
          })
        );
        assert.equal(Boolean(dependencies[engine]), names.includes(engine));
        for (const name of names) {
          const dir = join(modules, name);
          const dep = dependencies[name];
          assert.equal(dep?.root, dir, name + " discovery");
          const { android, ios } = dep.platforms;
          assert.equal(
            ios.podspecPath,
            join(
              dir,
              name === core ? "MediaForge.podspec" : "RNFFmpegClassic.podspec"
            )
          );
          assert.equal(android.sourceDir, join(dir, "android"));
          if (name === core) {
            assert.match(
              android.packageImportPath,
              /com\.mediaforge\.MediaForgePackage/
            );
            assert.equal(android.packageInstance, "new MediaForgePackage()");
          } else {
            assert.equal(android.libraryName, "RNFFmpegClassicSpec");
            assert.equal(android.cxxModuleHeaderName, "NativeFFmpegClassic");
            assert.equal(
              android.cxxModuleCMakeListsModuleName,
              "rnffmpegclassic"
            );
            assert.equal(
              android.cxxModuleCMakeListsPath,
              join(dir, "android/CMakeLists.txt")
            );
          }
        }
      }
      console.log(
        names.join(" + "),
        "offline install OK",
        discover ? "and Android/iOS discovery OK" : ""
      );
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }
}

if (import.meta.main) verifyConsumers();
