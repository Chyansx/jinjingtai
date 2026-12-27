const assert = require("node:assert/strict");
const path = require("node:path");
const { ipcMain } = require("electron");

exports.run = async ({
  win,
  S,
  report,
  js,
  check,
  click,
  wait,
  until,
  shot,
}) => {
  assert(S.HOME.includes("renderer-boundaries-"));
  assert(path.resolve(S.library()).startsWith(path.resolve(S.HOME) + path.sep));
  const original = S.personal();
  const jobs = S.list("jobs");
  const rawStatus = S.status;
  const reader = require("./status-reader.cjs");
  const originalRead = reader.read;
  reader.read = async () => ({ status: S.status(), signature: "fixture" });
  const listeners = ipcMain.listeners("jinjingtai:apply");
  const today = S.day();
  let organized = true;
  let application = false;
  const resultId = "qa-content-result";
  S.status = () => {
    const value = rawStatus();
    value.stages = [];
    value.turns = [];
    if (!organized) value.jobs = value.jobs.filter((j) => j.date !== today);
    if (application)
      value.jobs.push({
        id: resultId,
        date: today,
        state: "complete",
        applied: false,
      });
    return value;
  };
  ipcMain.removeAllListeners("jinjingtai:apply");
  ipcMain.on("jinjingtai:apply", (event, id) => {
    assert.equal(id, resultId);
    const personal = S.personal();
    event.returnValue = {
      ok: true,
      value: {
        ...personal,
        date: today,
        added: 0,
        store: {
          ...personal.store,
          records: personal.store.records.map((r) =>
            r.date === today ? { ...r, organizeJob: resultId } : r,
          ),
        },
      },
    };
  });
  const reload = async () => {
    await new Promise((resolve) => {
      win.webContents.once("did-finish-load", resolve);
      win.webContents.reload();
    });
    await wait(650);
  };
  try {
    await reload();
    await click("工作台");
    await check(
      "organized days without new materials have no empty information control",
      "document.querySelector('.day-overview').textContent.includes('本日已整理')&&!document.querySelector('.day-organization-info')",
    );
    await shot("no-additions");
    organized = false;
    await reload();
    await check(
      "saved prose does not create a permanent save acknowledgement",
      "!!document.querySelector('.work-heading')&&!document.querySelector('.day-overview')&&!document.body.textContent.includes('记录已保存')",
    );
    organized = true;
    application = true;
    await reload();
    const ids = original.store.records
      .filter((r) => r.date === today && !r.removed && !r.progressHidden)
      .map((r) => r.id);
    assert(ids.length > 1);
    await check(
      "applied results are a compact count without a second record list",
      `document.querySelector('.organizing-result').textContent.includes('本次更新 ${ids.length} 条记录')&&!document.querySelector('.organizing-result .record-list')`,
    );
    await check(
      "the current day does not duplicate its result feedback in a global banner",
      "!document.querySelector('.toast')",
    );
    await shot("result");
    await click("查看更新");
    await check(
      "result action opens only the updated record sequence",
      `document.querySelector('.reader-navigation span').textContent.trim()==='1 / ${ids.length}'`,
    );
    await click("下一条记录");
    await check(
      "result navigation continues through the updated records",
      `document.querySelector('.reader-navigation span').textContent.trim()==='2 / ${ids.length}'`,
    );
    await click("关闭详情");
    await click("关闭整理结果");
    await check(
      "the compact result acknowledgement can be dismissed",
      "!document.querySelector('.organizing-result')",
    );
    await js(
      "document.querySelector('.progress-section .work-group > summary').click()",
    );
    const row = `.work-group[open] [data-record-id="${ids[0]}"]`;
    await until(
      "expanding the organized item makes its source records available",
      `document.querySelector('${row}')?.checkVisibility()`,
    );
    await js(`document.querySelector('${row}').click()`);
    await until(
      "detail retains validation and source boundaries without repeated generic explanation",
      "!!document.querySelector('.detail-meta .kind')&&!document.querySelector('.record-status-explanation')&&!document.querySelector('.detail-source-section').textContent.includes('年')",
    );
    await shot("detail");
    assert.deepEqual(S.personal(), original);
    assert.deepEqual(S.list("jobs"), jobs);
    report.checks.push(
      "display and simulated application leave persisted records, kinds, sources, manual notes and jobs unchanged",
    );
    report.simulatedApplication = true;
  } finally {
    S.status = rawStatus;
    reader.read = originalRead;
    ipcMain.removeAllListeners("jinjingtai:apply");
    for (const listener of listeners) ipcMain.on("jinjingtai:apply", listener);
  }
};
