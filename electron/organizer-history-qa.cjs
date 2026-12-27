const assert = require("node:assert/strict");
const path = require("node:path");

exports.run = async ({
  win,
  S,
  report,
  js,
  check,
  click,
  until,
  shot,
  reload,
  wait,
}) => {
  const library = S.library();
  assert.equal(library, path.join(S.HOME, "library"));
  const personal = S.personal();
  const date = "2021-07-02";
  for (let i = 0; i < 65; i++) {
    const id = "history-" + i;
    S.atomic(path.join(library, "jobs", id + ".json"), {
      id,
      date,
      startedAt: new Date(
        Date.parse(date + "T00:00:00Z") + i * 60000,
      ).toISOString(),
      state: i === 0 ? "failed" : "complete",
      applied: i !== 0,
      model: "gpt-6.1-sol",
      reasoningEffort: "medium",
      requestText: "合成输入 " + i,
      requestChars: 35,
      usage:
        i === 0
          ? null
          : { input_tokens: 10, output_tokens: 3, cached_input_tokens: 2 },
      materials: [
        { id: "source-" + i, title: "隔离材料", summary: "合成材料全文" },
      ],
      readStats: {
        calls: 1,
        chars: 6,
        requests: [{ result: "合成按需回执 " + i }],
      },
    });
  }
  const before = S.list("jobs");
  win.setContentSize(1024, 720);
  await reload();
  await click("设置");
  const expand = (selector) =>
    js(`document.querySelector('${selector} > summary').click()`);
  const select = async (name, value) => {
    await js(
      `(()=>{const node=document.querySelector('[aria-label=${name}]');node.value='${value}';node.dispatchEvent(new Event('change',{bubbles:true}))})()`,
    );
    await wait(80);
  };
  await expand(".connection-settings > .settings-advanced");
  await check(
    "closed history builds no job rows",
    "!document.querySelector('.organizer-history-entry')",
  );
  await expand(".organizer-history");
  await until(
    "only first batch mounts",
    "document.querySelectorAll('.organizer-history-entry').length===30",
  );
  await select("整理历史日期", date);
  await check(
    "usage includes all matching receipts, no invented totals",
    `(()=>{const t=document.querySelector('.history-count').textContent;return t.includes('30 / 65')&&t.includes('64 次')&&t.includes('输入 640')&&t.includes('输出 192')})()`,
  );
  await js(
    "document.querySelector('.organizer-history').scrollIntoView({block:'start'})",
  );
  await shot("history");
  await click("加载更多整理记录");
  await click("加载更多整理记录");
  await check(
    "all earlier jobs are reachable",
    "document.querySelectorAll('.organizer-history-entry').length===65&&!document.querySelector('.organizer-history-list > button')",
  );
  await js(
    `(()=>{const end=[...document.querySelectorAll('.organizer-history-entry-head button')].at(-1);window.entryButton=end;end.scrollIntoView({block:'center'});end.click()})()`,
  );
  await until(
    "receipt focuses its heading without rendering hidden raw sections",
    "document.activeElement.id==='history-title'&&!document.querySelector('.history-receipt pre')",
  );
  await expand(".history-receipt > details:first-of-type");
  await until(
    "on-demand initial input belongs to the oldest job",
    "document.querySelector('.history-receipt pre')?.textContent==='合成输入 0'",
  );
  await js(
    `[...document.querySelectorAll('.history-receipt summary')].find(s=>s.textContent==='按需读取记录').click()`,
  );
  await until(
    "raw material response remains available on demand",
    "document.querySelector('.history-receipt')?.innerText.includes('合成按需回执 0')",
  );
  await check(
    "receipt fits a small screen",
    "document.querySelector('.history-receipt').scrollWidth<=document.querySelector('.history-receipt').clientWidth+1&&document.getElementById('history-title').getBoundingClientRect().top>=document.querySelector('.settings-header').getBoundingClientRect().bottom-1",
  );
  await shot("receipt");
  await click("收起记录");
  await check(
    "receipt dismissal restores the exact originating task",
    "document.activeElement===entryButton&&document.activeElement.getBoundingClientRect().top>0&&document.activeElement.getBoundingClientRect().bottom<=innerHeight&&!document.querySelector('.history-receipt')",
  );
  await select("整理历史状态", "failed");
  await check(
    "switching filters resets the old list position",
    "document.querySelectorAll('.organizer-history-entry').length===1&&document.querySelector('.organizer-history-list').scrollTop===0",
  );
  await click("清除筛选");
  await select("整理历史日期", S.day());
  await click("查看记录");
  await expand(".history-receipt > details:first-of-type");
  await until(
    "missing initial input stays explicitly unavailable",
    "document.querySelector('.history-receipt')?.textContent.includes('没有保存原始输入')&&!document.querySelector('.history-receipt pre')",
  );
  await expand(".organizer-history");
  await until(
    "closing releases both loaded rows and detail",
    "!document.querySelector('.organizer-history-entry,.history-receipt')",
  );
  assert.deepEqual(S.personal(), personal);
  assert.deepEqual(S.list("jobs"), before);
};
