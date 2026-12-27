const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
// The portable app must use the same physical state as Codex; MSIX virtualizes AppData.
const locator = path.join(
  path.dirname(process.execPath),
  "state-location.json",
);
const smoke = process.argv.includes("--smoke");
const qa = process.argv.includes("--qa") || smoke;
const integrationQa = process.argv.includes("--integration-qa");
if (process.argv.includes("--integration-live-qa") || (integrationQa && qa)) {
  console.error("QA_UNSUPPORTED_MODE");
  return app.exit(1);
}
let scenario;
let locatorError = false;
let productionHome;
try {
  if (
    (integrationQa || !process.env.JINJINGTAI_HOME) &&
    fs.existsSync(locator)
  ) {
    const location = JSON.parse(fs.readFileSync(locator, "utf8"));
    if (typeof location.home !== "string" || !path.isAbsolute(location.home))
      throw Error("INVALID_STATE_LOCATION");
    productionHome = location.home;
    if (!integrationQa) process.env.JINJINGTAI_HOME = productionHome;
  }
} catch {
  locatorError = true;
}
function verifyQaEnvironment() {
  if (locatorError) throw Error("INVALID_STATE_LOCATION");
  return require("./qa-environment.cjs").desktopScenario(
    process.env,
    productionHome,
    path.join(__dirname, "..", ".local-data", "profile"),
  );
}
if (integrationQa) {
  try {
    // Check both sides of recovery before Electron starts the QA profile.
    // A restored pointer may refer to a different library.
    verifyQaEnvironment();
    require("../integration/connection.cjs").recover();
    scenario = verifyQaEnvironment();
  } catch (error) {
    console.error(error.message);
    return app.exit(1);
  }
}
app.setName("进境台");
// This portable app is updated in place. Never reuse cached file:// bundles.
app.commandLine.appendSwitch("disable-http-cache");
app.setPath(
  "userData",
  process.env.JINJINGTAI_PROFILE ||
    path.join(__dirname, "..", ".local-data", qa ? "qa-profile" : "profile"),
);
if (!qa && !integrationQa && !app.requestSingleInstanceLock())
  return app.exit(0);
let win;
let closing = false;
async function start() {
  if (locatorError) {
    await dialog.showMessageBox({
      type: "error",
      message: "资料位置配置无法读取",
      detail:
        "进境台没有打开空资料库。请检查软件旁的 state-location.json，原有记录仍保留。",
    });
    app.exit(1);
    return;
  }
  if (!qa && !integrationQa) {
    // Normal startup owns the single-instance lock before touching the journal.
    require("../integration/connection.cjs").recover();
  }
  win = new BrowserWindow({
    width: 1180,
    height: 850,
    minWidth: 1024,
    minHeight: 720,
    title: "进境台 · 见日有所行，知身有所至",
    icon: path.join(
      __dirname,
      "..",
      "dist",
      "client",
      "assets",
      "ink-circle.png",
    ),
    backgroundColor: "#ffffff",
    autoHideMenuBar: true,
    show: !qa && !integrationQa,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      offscreen: qa || integrationQa,
      additionalArguments: qa ? ["--jinjingtai-prototype"] : [],
      preload: path.join(__dirname, "preload.cjs"),
    },
  });
  win.on("close", (event) => {
    if (closing || qa) return;
    event.preventDefault();
    win.webContents.executeJavaScript(
      "window.dispatchEvent(new Event('jinjingtai-close'))",
    );
  });
  ipcMain.on("jinjingtai:close-approved", (event) => {
    if (event.sender === win.webContents) {
      closing = true;
      win.destroy();
    }
  });
  win.setMenu(null);
  const errors = [];
  if (!qa) {
    const preventModel = () => {
      errors.push("QA_MODEL_CALL_BLOCKED");
      throw Error("QA_MODEL_CALL_BLOCKED");
    };
    require("./integration.cjs").setup(
      win,
      integrationQa ? preventModel : undefined,
    );
    const S = require("../integration/store.cjs");
    try {
      const c = S.config();
      S.diagnostic("desktop-start-" + process.pid + ".json", {
        at: new Date().toISOString(),
        appPath: app.getAppPath(),
        home: S.HOME,
        physicalHome: fs.existsSync(S.HOME)
          ? fs.realpathSync.native(S.HOME)
          : null,
        library: c.library,
        enabled: c.enabled,
        profile: app.getPath("userData"),
        override: !!process.env.JINJINGTAI_HOME,
      });
    } catch {}
  }
  require("./window-security.cjs").protectContents(win.webContents);
  win.webContents.on("console-message", (event) => {
    if (event.level === "error") errors.push(event.message);
  });
  await win.webContents.session.clearCache();
  const entry = path.join(__dirname, "..", "dist", "client", "index.html");
  await win.loadFile(entry, {
    query: {
      build: require("node:crypto")
        .createHash("sha256")
        .update(fs.readFileSync(entry))
        .digest("hex")
        .slice(0, 16),
    },
  });
  if (!qa && !integrationQa) {
    const S = require("../integration/store.cjs"),
      file = path.join(S.HOME, "connection.json");
    const probe = (reader) => {
      try {
        const bytes = reader.readFileSync(file);
        const c = JSON.parse(bytes);
        return {
          exists: true,
          bytes: bytes.length,
          enabled: c.enabled,
          library: c.library,
        };
      } catch (e) {
        return { error: e.code || e.name };
      }
    };
    setTimeout(async () => {
      try {
        S.diagnostic("desktop-loaded-" + process.pid + ".json", {
          at: new Date().toISOString(),
          pid: process.pid,
          home: S.HOME,
          nodeFs: probe(fs),
          nativeFs: probe(require("original-fs")),
          entryHash: require("node:crypto")
            .createHash("sha256")
            .update(fs.readFileSync(entry))
            .digest("hex"),
          ui: await win.webContents.executeJavaScript(
            `({scripts:[...document.scripts].map(s=>s.src),ready:!!document.querySelector('.workbench'),works:document.querySelectorAll('.work-heading').length})`,
          ),
        });
      } catch {}
    }, 1500);
  }
  if (!qa && !integrationQa && process.argv.includes("--connection-check")) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const check = await win.webContents.executeJavaScript(
      `(()=>{const s=window.jinjingtai.call('status');return {enabled:s.config.enabled,library:s.config.library,stages:s.stages.length,personalRecords:window.jinjingtai.call('load',null,null).store.records.length};})()`,
    );
    check.ui = await win.webContents.executeJavaScript(
      `({date:document.querySelector('.day-date')?.textContent||'',rows:document.querySelectorAll('.record-row').length,status:document.querySelector('.capture-status')?.textContent||'',notice:document.querySelector('[role="status"]')?.textContent||''})`,
    );
    fs.writeFileSync(
      path.join(__dirname, "..", "normal-connection-check.json"),
      JSON.stringify(
        {
          tier: "desktop startup and local connection status",
          at: new Date().toISOString(),
          ...check,
        },
        null,
        2,
      ),
    );
  }
  if (integrationQa) {
    try {
      await require("./daily-home-qa.cjs").run(win, errors, scenario);
      app.exit(0);
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
    return;
  }
  if (qa) {
    if (smoke) {
      try {
        const ready = await require("./qa.cjs").run(win, errors, false);
        const output = process.env.JINJINGTAI_QA_OUTPUT;
        if (output)
          fs.writeFileSync(
            output,
            JSON.stringify(
              {
                passed: true,
                ready,
                electron: process.versions.electron,
                appPath: app.getAppPath(),
                errors,
              },
              null,
              2,
            ),
          );
        console.log("Portable desktop smoke passed");
        app.exit(0);
      } catch (error) {
        console.error(error);
        app.exit(1);
      }
      return;
    }
    try {
      await require("./qa.cjs").run(win, errors);
      app.exit(0);
    } catch (error) {
      fs.mkdirSync(path.join(__dirname, "..", "qa"), { recursive: true });
      fs.writeFileSync(
        path.join(__dirname, "..", "qa", "failure.txt"),
        error.stack,
      );
      console.error(error);
      app.exit(1);
    }
  }
}
app
  .whenReady()
  .then(start)
  .catch(async (error) => {
    if (qa || integrationQa) console.error(error);
    else {
      const busy = error.message === "CONNECTION_UPDATE_BUSY";
      const recovery = error.message?.startsWith("CONNECTION_");
      await dialog.showMessageBox({
        type: "error",
        message: busy
          ? "连接设置正在更新"
          : recovery
            ? "未能恢复连接设置"
            : "进境台未能启动",
        detail: busy
          ? "请等另一项操作完成后重新打开进境台。"
          : recovery
            ? "请保留原资料、连接配置和恢复日志，检查文件权限和备份后再试。"
            : "请检查程序文件是否完整，以及资料目录的读写权限。请勿删除原资料。",
      });
    }
    app.exit(1);
  });
app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => {
  if (!qa) {
    require("./status-reader.cjs").close();
    require("../integration/consolidate.cjs").shutdown();
  }
});
app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
});
