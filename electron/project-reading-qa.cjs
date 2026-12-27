const assert = require("node:assert/strict");
exports.run = async ({
  win,
  S,
  report,
  js,
  check,
  click,
  fill,
  wait,
  until,
  reload,
  shot,
}) => {
  const source = S.personal();
  const p = source.store.projects.find((p) => p.id === "p");
  p.next = "保留已有下一步";
  const original = source.store.records.find(
    (r) => r.id === "redesign-current",
  );
  for (let i = 1; i <= 6; i++) {
    const date = new Date(original.date + "T12:00:00Z");
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - i);
    source.store.records.push({
      id: "journey-" + i,
      date: date.toISOString().slice(0, 10),
      project: "p",
      manual: true,
      kind: "发现",
      title: "更新行程 " + i,
      change: "查看行程单 " + i,
      next: i === 6 ? "补充站点资料" : "",
      evidence: "隐私原始依据",
    });
  }
  S.savePersonal(source.store, source.revision, source.libraryId);
  await reload();
  await click("项目");
  await check(
    "recent months only, all older days stay in the reading order",
    "!document.querySelector('[data-record-id=journey-6]')&&document.querySelector('.timeline').innerText.includes('加载更早')",
  );
  await js(
    "document.querySelector('.timeline button[data-record-id=journey-2]').click()",
  );
  await until(
    "last initially visible item opens its detail",
    "document.querySelector('.record-title')?.textContent==='更新行程 2'",
  );
  await click("下一条记录");
  await check(
    "next crosses the initial month limit",
    "document.querySelector('.record-title').textContent==='更新行程 3'",
  );
  await click("关闭详情");
  const query = '[aria-label="在项目内查找"]';
  await fill(query, "行程 站点");
  await check(
    "project search covers text and next steps in earlier months",
    "document.querySelectorAll('.timeline .work-heading').length===1&&!!document.querySelector('.timeline [data-record-id=journey-6]')",
  );
  await fill(query, "隐私原始依据");
  await check(
    "project search excludes raw evidence",
    "!document.querySelector('.timeline .work-heading,.project-reading-controls')&&document.querySelector('.history-feedback').innerText.includes('没有符合')",
  );
  await click("清除筛选");
  await click("添加项目说明");
  await fill('[aria-label="当前情况"]', "完成车站走访，仍需核实换乘耗时。");
  await click("保存说明");
  const saved = S.personal();
  const updated = saved.store.projects.find((project) => project.id === "p");
  assert.equal(updated.next, p.next);
  assert(updated.overviewRecordIds.includes("journey-6"));
  assert.deepEqual(saved.store.records, source.store.records);
  await click("关闭提示");
  await click("项目选项");
  await until(
    "project options remain a native popover",
    "document.querySelector('.project-menu').matches(':popover-open')",
  );
  await js("document.querySelector('.project-menu').hidePopover()");
  win.setContentSize(1024, 720);
  await wait(160);
  await shot("overview");
  await fill(query, "行程 站点");
  await js(
    "document.querySelector('.workbench').style.setProperty('--reading-font','20px')",
  );
  await wait(120);
  await check(
    "small window and large text retain project controls",
    "[...document.querySelectorAll('.project-body,.project-options,.project-record-toolbar,.reading-pane')].every(e=>e.scrollWidth<=e.clientWidth+1)",
  );
  await shot("filter");
  const filteredRow = ".timeline [data-record-id=journey-6]";
  await js(
    `(()=>{const b=document.querySelector('${filteredRow}');b.focus();b.click()})()`,
  );
  await until(
    "the small split view keeps the selected record visible above the fold",
    `(()=>{const item=document.querySelector('${filteredRow}');const r=item.getBoundingClientRect();return item.classList.contains("selected") && !document.querySelector('.project-brief').offsetHeight && r.top>=document.querySelector('.project-record-toolbar').getBoundingClientRect().bottom && r.bottom<=innerHeight})()`,
  );
  await check(
    "the project filter highlights title, change and next, never evidence",
    "[...document.querySelectorAll('.drawer-content mark')].map(m=>m.textContent).join() === '行程,行程,站点' && !document.querySelector('.evidence')",
  );
  await shot("split");
  await click("当前情况与下一步");
  await check(
    "the overview remains accessible without losing the filtered detail",
    "document.querySelector('.project-brief').offsetHeight>0 && document.querySelector('.project-brief').innerText.includes('完成车站走访') && document.querySelector('.record-title')?.textContent==='更新行程 6'",
  );
  await click("返回项目列表");
  await until(
    "leaving the split view restores the index, the overview and the active query",
    "document.querySelector('.project-index').offsetHeight>0 && document.querySelector('.project-brief').offsetHeight>0 && document.querySelector('.history-feedback').innerText.includes('找到 1 件事项')",
  );
  await fill('[aria-label="查找项目"]', "未归项");
  await js(
    "const e=document.querySelector('[aria-label=查找项目]');e.focus();e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))",
  );
  await until(
    "enter selects the sole matching project",
    "document.querySelector('.project-title h2').textContent==='未归项目'",
  );
  await check(
    "project query does not leak to a different project",
    "!document.querySelector('.history-feedback')",
  );
  assert.deepEqual(S.personal(), saved);
};
