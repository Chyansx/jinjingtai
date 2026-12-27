import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fingerprint, root } from "./build-manifest.mjs";

import desktopSuites from "../electron/desktop-suites.cjs";
const suites = Object.keys(desktopSuites);
const options = new Set(process.argv.slice(2));
const packaged = options.delete("--packaged");
const smokeOnly = options.delete("--smoke");
assert(
  !smokeOnly || !options.size,
  "--smoke runs separately from named scenarios",
);
for (const mode of options)
  assert(suites.includes(mode), "Unknown suite: " + mode);
const program = packaged
  ? path.join(root, "release/进境台/进境台.exe")
  : path.join(root, "node_modules/electron/dist/electron.exe");
const appPath = packaged
  ? path.join(path.dirname(program), "resources/app")
  : root;
const build = JSON.parse(
  fs.readFileSync(
    path.join(
      appPath,
      packaged ? "build-manifest.json" : "dist/build-manifest.json",
    ),
    "utf8",
  ),
);
assert.equal(
  build.fingerprint,
  fingerprint(),
  packaged ? "安装包与当前源码不一致" : "请先运行 npm run build:desktop",
);
const env = { ...process.env };
for (const key of Object.keys(env))
  if (
    key.startsWith("JINJINGTAI_") ||
    key === "ELECTRON_RUN_AS_NODE" ||
    key === "CODEX_HOME"
  )
    delete env[key];

// Check the real bundle with a disposable prototype profile before the
// integration suite. CI can also run this check alone on the built client.
if (!options.size) {
  const qa = path.join(root, "qa");
  fs.mkdirSync(qa, { recursive: true });
  const home = fs.mkdtempSync(path.join(qa, "smoke-"));
  const output = path.join(home, "ready.json");
  execFileSync(program, packaged ? ["--smoke"] : [".", "--smoke"], {
    cwd: root,
    windowsHide: true,
    timeout: 45000,
    stdio: "inherit",
    env: {
      ...env,
      JINJINGTAI_HOME: home,
      JINJINGTAI_PROFILE: path.join(home, "profile"),
      CODEX_HOME: path.join(home, "codex-unavailable"),
      JINJINGTAI_QA_OUTPUT: output,
    },
  });
  const result = JSON.parse(fs.readFileSync(output, "utf8"));
  assert.equal(result.passed, true);
  assert.equal(result.appPath, appPath);
  assert.deepEqual(result.errors, []);
  assert(
    result.ready.day &&
      result.ready.images > 0 &&
      result.ready.fonts.length === 2,
  );
  console.log("启动检查通过", output);
}
let checks = 0;
for (const mode of smokeOnly ? [] : options.size ? options : suites) {
  // Fixture builders create a new UUID directory and set HOME before loading
  // any integration code. The renderer never receives the caller's profile.
  const setup = desktopSuites[mode].fixture;
  const { home, library } = JSON.parse(
    execFileSync(
      process.execPath,
      [path.join(root, `scripts/setup-${setup}-qa.cjs`)],
      { cwd: root, env, windowsHide: true, encoding: "utf8", timeout: 30000 },
    ),
  );
  assert.equal(path.dirname(home), path.join(root, "qa"));
  assert.match(path.basename(home), /^renderer-boundaries-[a-f0-9-]{36}$/);
  assert.equal(library, path.join(home, "library"));
  const output = path.join(home, mode + ".json");
  assert(!fs.existsSync(output));
  console.log(mode, output);
  execFileSync(
    program,
    packaged ? ["--integration-qa"] : [".", "--integration-qa"],
    {
      cwd: root,
      windowsHide: true,
      timeout: 120000,
      stdio: "inherit",
      env: {
        ...env,
        JINJINGTAI_HOME: home,
        JINJINGTAI_PROFILE: path.join(home, "profile"),
        CODEX_HOME: path.join(home, "codex-unavailable"),
        JINJINGTAI_QA_HOME_RESTART: mode,
        JINJINGTAI_QA_OUTPUT: output,
      },
    },
  );
  const result = JSON.parse(fs.readFileSync(output, "utf8"));
  assert.equal(result.passed, true);
  assert.equal(result.mode, mode);
  assert.equal(result.appPath, appPath);
  assert.equal(result.build.fingerprint, build.fingerprint);
  assert.equal(result.build.version, build.version);
  assert(result.checks.length > 0 && result.modelsCalled === false);
  checks += result.checks.length;
  console.log(`${mode} 通过 ${result.checks.length} 项`);
}
if (!smokeOnly)
  console.log(`进境台 ${build.version} 隔离桌面验收通过 ${checks} 项`);
