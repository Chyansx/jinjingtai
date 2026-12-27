const assert = require("node:assert/strict");
const path = require("node:path");

exports.run = async ({
  win,
  S,
  report,
  js,
  check,
  click,
  fill,
  waitFor,
  wait,
  until,
  shot,
}) => {
  const reader = require("./status-reader.cjs");
  const preview = reader.preview;
  const personal = S.personal(),
    jobs = S.list("jobs");
  const pause = Promise.withResolvers();
  let first = true;
  function material(n, area, recovery = false) {
    const cwd = path.join(S.HOME, area, "走访");
    return {
      id: "sample-" + n,
      cwd,
      project: { id: area, workspace: cwd, name: "走访记录" },
      items: [
        {
          id: "item-" + n,
          title: recovery
            ? "等待检查的补记"
            : n % 2
              ? "核对汇总表 " + n
              : "整理访谈纪要 " + n,
          used: false,
          kind: "finding",
        },
      ],
      recovery,
    };
  }
  const materials = [
    ...Array.from({ length: 54 }, (_, i) => material(i, "北区")),
    material(54, "南区"),
    material(55, "南区", true),
  ];
  reader.preview = async (...args) => {
    const data = await preview(...args);
    if (first) {
      first = false;
      await pause.promise;
    }
    return { ...data, materials };
  };
  const inspect = async (selector) => {
    await js(`document.querySelector(${JSON.stringify(selector)}).click()`);
    await wait(85);
  };
  try {
    await click("整理今天");
    await check(
      "pending preview cannot start",
      "document.querySelector('.daily-scope-dialog .ink-button').disabled",
    );
    await click("取消");
    pause.resolve();
    await wait(200);
    await check(
      "a cancelled delayed preview does not reopen its dialog",
      "!document.querySelector('.scope-dialog')",
    );
    await click("整理今天");
    const input = '[aria-label="筛选整理材料"]';
    await waitFor(input);
    await check(
      "group names are disambiguated and recovery is excluded",
      "document.querySelectorAll('.scope-project-directory').length===2&&document.querySelector('.scope-count').textContent.includes('55 份材料 · 2 个项目')&&!document.querySelector('.scope-material')",
    );
    win.setContentSize(1024, 720);
    await wait(125);
    await inspect(".scope-project-details summary");
    await until(
      "large groups are loaded on demand",
      "document.querySelectorAll('.scope-material').length===50",
    );
    await inspect(".scope-material-list > button");
    await check(
      "the next batch retains selections",
      "document.querySelectorAll('.scope-material input:checked').length===54",
    );
    await inspect(".scope-material input");
    await check(
      "deselecting one row exposes the partial state",
      "document.querySelector('.scope-project-title input').indeterminate",
    );
    await fill(input, "南区");
    await check(
      "filtered preview shows omitted selections and keeps recovery separate",
      "document.querySelector('.scope-count strong').textContent.includes('53')&&document.querySelectorAll('.scope-material input:checked').length===1",
    );
    await shot("filtered");
    await click("取消匹配");
    await click("全选匹配");
    await check(
      "bulk toggles do not include a recovery",
      "document.querySelectorAll('.scope-material input:checked').length===1 && document.querySelector('.scope-count').textContent.includes('54 份')",
    );
    await click("仅保留匹配");
    await fill(input, "");
    await check(
      "retaining matches is explicit, and selection survives clearing the filter",
      "document.querySelector('.scope-count').textContent.includes('1 份材料 · 1 个项目')&&!document.querySelector('.scope-project-title input').checked",
    );
    await shot("groups");
    await click("取消全选");
    await check(
      "empty selection prevents a job",
      "document.querySelector('.scope-dialog .ink-button').disabled",
    );
    await click("取消");
    assert.deepEqual(S.personal(), personal);
    assert.deepEqual(S.list("jobs"), jobs);
  } finally {
    pause.resolve();
    reader.preview = preview;
  }
};
