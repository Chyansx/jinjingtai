const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  S = require("../integration/store.cjs");
exports.run = async (win, errors, { mode, output, load }) => {
  const appPath = require("electron").app.getAppPath(),
    manifestFile = [
      path.join(appPath, "build-manifest.json"),
      path.join(appPath, "dist", "build-manifest.json"),
    ].find((file) => fs.existsSync(file));
  const report = {
    tier: "production Electron UI, isolated local authority and simulated capture, no model",
    appPath,
    electron: process.versions.electron,
    build: manifestFile
      ? { ...JSON.parse(fs.readFileSync(manifestFile, "utf8")), manifestFile }
      : null,
    mode,
    checks: [],
    at: new Date().toISOString(),
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)),
    js = (code) => win.webContents.executeJavaScript(code);
  const check = async (name, code) => {
    assert(await js(code), name);
    report.checks.push(name);
  };
  const click = async (text) => {
    assert(
      await js(
        `(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}||b.getAttribute('aria-label')===${JSON.stringify(text)});if(!b)return false;b.click();return true})()`,
      ),
      text,
    );
    await wait(120);
  };
  const fill = async (selector, value) => {
    report.step = selector;
    assert(
      await js(`!!document.querySelector(${JSON.stringify(selector)})`),
      "missing field " + selector,
    );
    await js(
      `(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`,
    );
    await wait(80);
  };
  const waitFor = async (selector, timeout = 5000) => {
    const end = Date.now() + timeout;
    while (
      !(await js(`!!document.querySelector(${JSON.stringify(selector)})`))
    ) {
      if (Date.now() > end) throw Error("Missing element: " + selector);
      await wait(40);
    }
  };
  const waitUntil = async (name, condition) => {
    const end = Date.now() + 7000;
    while (Date.now() < end) {
      if (await js(condition)) return;
      await wait(60);
    }
    throw Error("Timed out: " + name);
  };
  const until = async (name, condition) => {
    await waitUntil(name, condition);
    report.checks.push(name);
  };
  const reload = async () => {
    await new Promise((resolve) => {
      win.webContents.once("did-finish-load", resolve);
      win.webContents.reload();
    });
    await until(
      "workspace loads",
      "!!document.querySelector('.search-launch')",
    );
  };
  const shot = async (name) => {
    await js(
      `(async () => {
        await document.fonts.ready;
        await Promise.allSettled(document.getAnimations().filter(animation =>
          animation.playState === 'running' && animation.effect?.getComputedTiming().endTime < 1000
        ).map(animation => animation.finished));
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return true;
      })()`,
    );
    // The packaged, offscreen window sometimes has no capturePage surface.
    // Always capture its actual painted frame after the fonts are ready.
    const frame = await new Promise((resolve, reject) => {
      let retry;
      function cleanup() {
        clearTimeout(retry);
        win.webContents.removeListener("paint", painted);
      }
      const timeout = setTimeout(() => {
        cleanup();
        reject(Error("OFFSCREEN_PAINT_TIMEOUT: " + name));
      }, 5000);
      function painted(_event, _dirty, image) {
        // After reload a nonempty PNG may still be just a white surface.
        // Sample luminance on a thumbnail, but save the full original frame.
        if (image.isEmpty() || !hasContent(image)) {
          clearTimeout(retry);
          retry = setTimeout(() => win.webContents.invalidate(), 40);
          return;
        }
        clearTimeout(timeout);
        cleanup();
        resolve(image);
      }
      win.webContents.on("paint", painted);
      win.webContents.invalidate();
    });
    fs.writeFileSync(output.replace(".json", `-${name}.png`), frame.toPNG());
  };
  try {
    assert.equal(path.resolve(S.library()), path.resolve(S.HOME, "library"));
    await waitFor(".workbench");
    await waitUntil(
      "initial capture status received",
      "!/正在读取采集状态|采集状态读取失败/.test(document.body.innerText)",
    );
    await load().run({
      win,
      S,
      report,
      js,
      check,
      click,
      fill,
      wait,
      waitFor,
      until,
      reload,
      shot,
    });
    if (!report.checks.length) throw Error("QA_CHECKS_REQUIRED: " + mode);
    assert.deepEqual(errors, []);
    report.modelsCalled = false;
    report.passed = true;
    fs.writeFileSync(output, JSON.stringify(report, null, 2));
  } catch (e) {
    report.error = e.stack;
    fs.writeFileSync(output, JSON.stringify(report, null, 2));
    throw e;
  }
};

function hasContent(image) {
  const sample = image.resize({ width: 192 }).toBitmap();
  let dark = 0,
    light = 0;
  for (let i = 0; i < sample.length; i += 4) {
    if (sample[i + 3] < 192) continue;
    const green = sample[i + 1];
    if (green < 172) dark++;
    if (green > 210) light++;
    if (dark >= 8 && light >= 8) return true;
  }
  return false;
}
