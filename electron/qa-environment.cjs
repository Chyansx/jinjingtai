const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

function isolatedQa(env, productionHome, productionProfile) {
  const home = env.JINJINGTAI_HOME;
  const profile = env.JINJINGTAI_PROFILE;
  if (
    !home ||
    !profile ||
    !path.isAbsolute(home) ||
    !path.isAbsolute(profile)
  ) {
    throw Error("QA_REQUIRES_ISOLATED_HOME_AND_PROFILE");
  }
  const resolve = (value) => {
    let ancestor = path.resolve(value);
    const suffix = [];
    while (!fs.existsSync(ancestor)) {
      const parent = path.dirname(ancestor);
      if (parent === ancestor) break;
      suffix.unshift(path.basename(ancestor));
      ancestor = parent;
    }
    return path.join(fs.realpathSync.native(ancestor), ...suffix).toLowerCase();
  };
  const within = (value, root) => {
    const relative = path.relative(root, value);
    return (
      relative !== ".." &&
      !relative.startsWith(".." + path.sep) &&
      !path.isAbsolute(relative)
    );
  };
  const actual = resolve(home);
  const protectedRoots = [
    productionHome,
    productionProfile,
    path.join(env.LOCALAPPDATA || os.homedir(), "Jinjingtai"),
  ]
    .filter(Boolean)
    .map(resolve);
  for (const target of [actual, resolve(profile)]) {
    if (
      protectedRoots.some(
        (root) => within(target, root) || within(root, target),
      )
    )
      throw Error("QA_PRODUCTION_DATA_FORBIDDEN");
  }
  const inside = (value) =>
    typeof value === "string" &&
    path.isAbsolute(value) &&
    within(resolve(value), actual);
  if (env.CODEX_HOME && !inside(env.CODEX_HOME))
    throw Error("QA_CODEX_OUTSIDE_ISOLATION");
  // Match all three location choices in store.config(), including a recovered
  // pointer after connection.json disappears and a junction at the default path.
  if (!inside(path.join(home, "library")))
    throw Error("QA_LIBRARY_OUTSIDE_ISOLATION");
  for (const name of ["connection.json", "library-location.json"]) {
    const file = path.join(home, name);
    if (!fs.existsSync(file)) continue;
    const config = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!inside(config?.library)) throw Error("QA_LIBRARY_OUTSIDE_ISOLATION");
    if (config.codexHome && !inside(config.codexHome))
      throw Error("QA_CODEX_OUTSIDE_ISOLATION");
    if (config.legacyConfigFiles?.some((value) => !inside(value)))
      throw Error("QA_CONFIG_OUTSIDE_ISOLATION");
  }
  const journal = path.join(home, "internal", "connection-transaction.json");
  if (fs.existsSync(journal)) {
    const pending = JSON.parse(fs.readFileSync(journal, "utf8"));
    if (pending.entries?.some((entry) => !inside(entry.file)))
      throw Error("QA_RECOVERY_OUTSIDE_ISOLATION");
  }
  if (
    env.JINJINGTAI_QA_OUTPUT &&
    protectedRoots.some((root) =>
      within(resolve(env.JINJINGTAI_QA_OUTPUT), root),
    )
  )
    throw Error("QA_PRODUCTION_DATA_FORBIDDEN");
  return { home, profile, inside };
}

function desktopScenario(env, productionHome, productionProfile) {
  const { home, profile, inside } = isolatedQa(
    env,
    productionHome,
    productionProfile,
  );
  const mode = env.JINJINGTAI_QA_HOME_RESTART;
  const output = env.JINJINGTAI_QA_OUTPUT;
  const suites = require("./desktop-suites.cjs");
  if (!Object.hasOwn(suites, mode)) throw Error("QA_MODE_REQUIRED");
  if (
    !/^renderer-boundaries-[a-f0-9-]{36}$/.test(path.basename(home)) ||
    !inside(profile) ||
    !inside(env.CODEX_HOME) ||
    !inside(output) ||
    output !== path.join(home, mode + ".json") ||
    fs.existsSync(output)
  )
    throw Error("QA_FIXTURE_REQUIRED");
  return { mode, output, load: suites[mode].load };
}
module.exports = { isolatedQa, desktopScenario };
