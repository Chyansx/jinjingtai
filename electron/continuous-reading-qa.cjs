const assert = require("node:assert/strict");

// All identities come from a fresh isolated fixture. Reading a linked record
// must not change its verification state, the original sequence or the file.
exports.run = async ({
  win,
  S,
  js,
  click,
  check,
  until,
  reload,
  shot,
  fill,
  report,
}) => {
  const original = S.personal();
  const date = S.day();
  const project = original.store.projects.find((p) => p.id === "p");
  const titles = [
    "核对沿河步行路线",
    "标注旧码头的位置",
    "西岸有两处旧渡口",
    "确认另一处为货运泊位",
    "走访老街织布坊",
    "测量河岸石阶的宽度",
    "补录桥下的水位线",
    "校对手绘地图",
    "挑选折页用纸",
    "重新排印北岸地图",
    "检查照片署名",
    "记录东岸渡船的航线",
    ...Array.from({ length: 48 }, (_, i) => "核对图例编号 " + (i + 1)),
  ];
  const records = titles.map((title, i) => ({
    id: "walk-" + i,
    project: project.id,
    title,
    date,
    manual: true,
    confirmed: true,
    change:
      i === 0
        ? "沿西岸走访旧码头，沿途核对旧地名与渡口位置。\n".repeat(32)
        : "按旧地图和现场照片核对。",
    next: "与口述记录交叉验证。",
    kind: "发现",
    createdAt: new Date(
      Date.parse(date + "T18:00:00.000Z") - i * 60_000,
    ).toISOString(),
  }));
  records[0].relations = [{ target: "walk-1", type: "supplements" }];
  records[0].evidence = "仅供核对的来源";
  records[1].relations = [{ target: "walk-2", type: "supplements" }];
  records[3].relations = [{ target: "walk-2", type: "negates" }];
  S.savePersonal(
    { ...original.store, records },
    original.revision,
    original.libraryId,
  );
  const baseline = S.personal();
  win.setContentSize(1024, 720);
  await reload();
  await click("工作台");
  await check(
    "a folded long day only mounts the two preview rows",
    "document.querySelectorAll('.progress-section .record-row').length===2",
  );
  const row = '[data-record-id="walk-0"]';
  const top = await js(
    `(()=>{const el=document.querySelector('${row}');el.focus();const y=el.getBoundingClientRect().top;el.click();return y})()`,
  );
  await until(
    "a long day opens in the actual displayed order",
    "document.querySelector('.reader-navigation span')?.textContent==='1 / 60'",
  );
  const turnPage = (key) =>
    js(
      `document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:${JSON.stringify(key)},bubbles:true,cancelable:true}))`,
    );
  await turnPage("PageDown");
  await check(
    "Page Down reads the active record without losing the day's place",
    "document.querySelector('.drawer-content').scrollTop>100 && document.querySelector('.reading-pane').scrollTop===0",
  );
  await turnPage("Home");
  await check(
    "Home moves to the top of the same record",
    "document.querySelector('.drawer-content').scrollTop===0",
  );
  await click("查看依据");
  const scroll = await js(
    `(()=>{const content=document.querySelector('.drawer-content');content.scrollTop=content.scrollHeight;return content.scrollTop})()`,
  );
  assert(scroll > 100);
  await click(titles[1]);
  await until(
    "related record opens at its start without exposing prior evidence",
    "document.querySelector('.return-record') && !document.querySelector('.evidence') && document.querySelector('.drawer-content').scrollTop===0",
  );
  await click(titles[2]);
  await until(
    "linked historical text keeps a correction warning",
    "!!document.querySelector('.reference-history small') && !document.querySelector('.reader-actions .copy-text')",
  );
  await shot("historical");
  await click("查看更正：" + titles[3]);
  await click(titles[2]);
  await click("返回原记录");
  await check(
    "a reverse edge returns to its ancestor instead of creating a loop",
    `document.querySelector('.record-title').textContent===${JSON.stringify(titles[1])}`,
  );
  await click("编辑记录");
  await fill(".title-input", "仅用于测试临时编辑");
  await click("取消");
  await click("放弃修改");
  await until(
    "cancelling an edit preserves the linked reading path",
    "!!document.querySelector('.return-record')",
  );
  await js(
    "document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',altKey:true,bubbles:true,cancelable:true}))",
  );
  await until(
    "return restores original scroll, evidence and full reading sequence",
    `document.querySelector('.reader-navigation span')?.textContent==='1 / 60' && !!document.querySelector('.drawer-content .evidence') && Math.abs(document.querySelector('.drawer-content').scrollTop-${scroll})<2`,
  );
  for (let n = 0; n < 9; n++) await click("下一条记录");
  await until(
    "reading follows the selected item through a folded group and below the first screen",
    `(()=>{const b=document.querySelector('.remaining-progress .record-row.selected');if(!b)return false;const r=b.getBoundingClientRect(),p=b.closest('.reading-pane').getBoundingClientRect();return r.top>=p.top-1&&r.bottom<=p.bottom+1&&document.querySelector('.record-title').textContent===b.querySelector('strong').textContent})()`,
  );
  await shot("follow");
  await check(
    "the sticky date stays above the current row when scrolling a narrow reader",
    `(()=>{const header=document.querySelector('.today-header').getBoundingClientRect(),row=document.querySelector('.record-row.selected').getBoundingClientRect();return Math.abs(header.top)<1&&row.top>=header.bottom})()`,
  );
  await click("关闭详情");
  await until(
    "closing restores the clicked row and its viewport offset",
    `document.activeElement.matches('${row}') && Math.abs(document.activeElement.getBoundingClientRect().top-${top})<2`,
  );
  await check(
    "following a selection loads one batch without mounting the whole day",
    "document.querySelectorAll('.progress-section .record-row').length===52 && !!document.querySelector('.progress-section .load-records')",
  );
  await js(
    "(()=>{const b=document.querySelectorAll('.progress-section [data-record-id]')[51];b.focus();b.click()})()",
  );
  await until(
    "last visible item retains the full sequence",
    "document.querySelector('.reader-navigation span')?.textContent==='52 / 60'",
  );
  await click("下一条记录");
  await until(
    "next record crosses the loaded boundary and reveals the correct row",
    `(()=>{const b=document.querySelectorAll('.progress-section [data-record-id]')[52];return b?.matches('.selected') && b.getBoundingClientRect().bottom<=document.querySelector('.reading-pane').getBoundingClientRect().bottom && document.querySelector('.reader-navigation span')?.textContent==='53 / 60' && !document.querySelector('.progress-section .load-records')})()`,
  );
  await click("关闭详情");
  await until(
    "a page expansion does not replace the calling row",
    "document.activeElement === document.querySelectorAll('.progress-section [data-record-id]')[51]",
  );
  assert.deepEqual(S.personal(), baseline);
  report.checks.push(
    "all reading, following links and cancelling drafts left stored records unchanged",
  );
};
