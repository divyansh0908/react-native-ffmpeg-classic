// Stage the reviewed release inputs without changing the checkout.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const dist = resolve(process.argv[2] || "dist");
const pkg = JSON.parse(readFileSync(join(root, "package.json")));
const manifest = JSON.parse(readFileSync(join(dist, "prebuilt.json")));
if (manifest.version !== "v" + pkg.version)
  throw Error("Tag and package version differ");
for (const platform of ["android", "ios"]) {
  const { url, sha256 } = manifest[platform];
  const base = pkg.repository.url.replace(/^git\+/, "").replace(/\.git$/, "");
  const file = platform + "-full.zip";
  if (
    url !== base + "/releases/download/" + manifest.version + "/" + file ||
    createHash("sha256")
      .update(readFileSync(join(dist, file)))
      .digest("hex") !== sha256
  )
    throw Error("Wrong archive URL or checksum for " + platform);
}

const stage = mkdtempSync(join(tmpdir(), "rnff-pack-"));
try {
  for (const file of [
    "src",
    "cpp",
    "android/CMakeLists.txt",
    "android/prebuilt.cmake",
    "ios",
    "react-native.config.js",
    "RNFFmpegClassic.podspec",
    "README.md",
    "LICENSE",
  ]) {
    cpSync(join(root, file), join(stage, file), { recursive: true });
  }
  for (const file of ["prebuilt.json", "THIRD_PARTY_NOTICES.txt"]) {
    cpSync(join(dist, file), join(stage, file));
  }
  delete pkg.private;
  pkg.files.push("THIRD_PARTY_NOTICES.txt");
  writeFileSync(
    join(stage, "package.json"),
    JSON.stringify(pkg, null, 2) + "\n"
  );
  const [pack] = JSON.parse(
    execFileSync(
      "npm",
      ["pack", "--ignore-scripts", "--json", "--pack-destination", dist],
      { cwd: stage }
    )
  );
  const entries = new Set(pack.files.map((f) => f.path));
  for (const file of [
    "LICENSE",
    "THIRD_PARTY_NOTICES.txt",
    "prebuilt.json",
    "src/index.ts",
    "src/NativeFFmpegClassic.ts",
    "cpp/NativeFFmpegClassic.cpp",
    "ios/FFmpegClassicModuleProvider.mm",
    "RNFFmpegClassic.podspec",
    "android/CMakeLists.txt",
    "android/prebuilt.cmake",
    "react-native.config.js",
  ]) {
    if (!entries.has(file)) throw Error("Missing from npm tarball: " + file);
  }
  console.log(pack.filename);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
