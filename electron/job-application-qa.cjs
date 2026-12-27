const path = require("node:path");
const assert = require("node:assert/strict");
exports.run = async ({ S, report, check, click, until, wait }) => {
  report.tier =
    "production Electron renderer/preload/integration, synthetic saved and failed jobs, no model";
  const O = require("../integration/consolidate.cjs"),
    realApply = O.apply,
    badId = "00000000-0000-4000-8000-000000000001",
    goodId = "ffffffff-ffff-4fff-8fff-ffffffffffff",
    attempts = [],
    today = S.day(),
    jobs = path.join(S.library(), "jobs");
  const material = (id) => ({
    id,
    workspace: "",
    kind: "finding",
    title: "隔离验收来源",
    summary: "合成短材料",
    evidence: [],
    relations: [],
  });
  const result = (source, title) => ({
    entries: [
      {
        sources: [source],
        title,
        summary: "完整覆盖的合成结果",
        next: "",
        work: { title, summary: "完整覆盖的合成结果" },
      },
    ],
    highlights: [],
    unprocessed: [],
  });
  const badJob = {
    id: badId,
    startedAt: today + "T00:00:00Z",
    date: today,
    state: "complete",
    policy: "daily-work-v3",
    mode: "drafts",
    materials: [material("bad:0")],
    result: { entries: [], highlights: [], unprocessed: [] },
  };
  O.apply = (...args) => {
    attempts.push(args[0]);
    return realApply(...args);
  };
  try {
    S.atomic(path.join(jobs, badId + ".json"), badJob);
    S.atomic(path.join(jobs, goodId + ".json"), {
      ...badJob,
      id: goodId,
      startedAt: today + "T01:00:00Z",
      materials: [material("good:0")],
      result: result("good:0", "完好任务继续保存"),
    });
    await until(
      "apply failure shows a retained result and retry, while status still succeeds",
      `(()=>{const s=window.jinjingtai.call('status');return s.libraryHealth.available&&document.querySelector('[data-job-apply-error="${badId}"]')?.textContent.includes('部分材料未处理')&&!document.body.innerText.includes('采集状态读取失败')&&!document.body.innerText.includes('正在保存整理结果')})()`,
    );
    assert(
      S.personal().store.records.some((r) => r.title === "完好任务继续保存"),
    );
    assert.equal(S.read(path.join(jobs, goodId + ".json")).applied, true);
    report.checks.push(
      "one failed apply does not starve a subsequent valid complete job",
    );
    await wait(2300);
    assert.deepEqual(attempts, [badId, goodId]);
    report.checks.push(
      "polling does not repeat either a failed apply or an already saved job",
    );
    await click("查看保存问题");
    await until(
      "workbench goes straight to this unsaved result in its own day",
      `document.activeElement?.dataset.historyJob===${JSON.stringify(badId)} && document.querySelector('[aria-label="整理历史状态"]').value==='pending' && document.querySelector('[aria-label="整理历史日期"]').value===${JSON.stringify(S.day())}`,
    );
    await until(
      "the pending task has a visible cause and a retry action in settings",
      `(()=>{const row=document.querySelector('.organizer-history-entry');return row?.innerText.includes('部分材料未处理') && row.innerText.includes('重试保存') && row.getClientRects().length>0})()`,
    );
    await click("重试保存");
    assert.deepEqual(attempts, [badId, goodId, badId]);
    await wait(2200);
    assert.equal(attempts.length, 3);
    await check(
      "a failed explicit retry remains visible and stops automatic retries again",
      `document.body.innerText.includes('部分材料未处理')&&document.body.innerText.includes('自动重试已停止')`,
    );
    S.atomic(path.join(jobs, badId + ".json"), {
      ...badJob,
      result: result("bad:0", "明确重试后保存"),
    });
    await wait(2200);
    assert.equal(attempts.length, 3);
    await click("重试保存");
    assert.deepEqual(attempts, [badId, goodId, badId, badId]);
    assert.equal(S.read(path.join(jobs, badId + ".json")).applied, true);
    assert(
      S.personal().store.records.some((r) => r.title === "明确重试后保存"),
    );
    await check(
      "successful explicit retry clears the save error",
      `!document.body.innerText.includes('整理结果未保存')&&!document.body.innerText.includes('部分材料未处理')`,
    );
    report.applyAttempts = [...attempts];
  } finally {
    O.apply = realApply;
  }
};
