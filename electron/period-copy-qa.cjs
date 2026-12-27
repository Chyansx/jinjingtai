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
  shot,
  reload,
}) => {
  const day = S.day(),
    month = day.slice(0, 7);
  const source = S.personal();
  for (let i = 0; i < 211; i++)
    source.store.records.push({
      id: "copy-" + i,
      title: "测试观察 " + String(i).padStart(3, "0"),
      kind: "未验证实现",
      date: day,
      project: "p",
      change: "实现本地读取，仍需在设备上验证。",
      next: "不应复制的下一步",
      manual: true,
      evidence: "不应复制的原始依据",
    });
  S.savePersonal(source.store, source.revision, source.libraryId);
  await reload();
  // Install a renderer-only fake before any interaction. Never write to the
  // machine clipboard during acceptance tests, even on the permission path.
  assert(
    await js(`(()=>{
    window.copies=[];
    const fake={writeText:async text=>{if(window.denyCopy)throw Error('denied');window.copies.push(text);}};
    Object.defineProperty(navigator,'clipboard',{value:fake,configurable:true});return navigator.clipboard===fake;
  })()`),
  );
  await click("工作台");
  await click("复制当天记录");
  await check(
    "day copy follows the full day, even with folded rows, without evidence or next steps",
    "copies.length===1 && copies[0].split('测试观察').length===212 && copies[0].includes('【未验证实现】') && !copies[0].includes('不应复制')",
  );
  await js("document.querySelector('[data-record-id^=copy-]').click()");
  await until(
    "the active detail has its own copy action",
    "!!document.querySelector('.reader-actions .copy-text') && !document.querySelector('.day-actions .copy-text')",
  );
  await click("复制记录");
  await check(
    "detail copy contains exactly the displayed item and retains its unverified status",
    "copies.length===2 && copies[1].split('测试观察').length===2 && copies[1].includes('【未验证实现】'+document.querySelector('.record-title').innerText) && copies[1].includes('仍需在设备上验证') && !copies[1].includes('不应复制')",
  );
  await click("下一条记录");
  await check(
    "switching records clears the previous copy receipt",
    "document.querySelector('.reader-actions .copy-text')?.innerText==='复制记录'",
  );
  await click("关闭详情");
  await js("window.copies=[]");
  await click("回望");
  await click("月");
  await check(
    "initial view preserves the 200 work limit",
    "document.querySelectorAll('.review-day .work-heading').length===200",
  );
  await click("复制本期记录");
  await check(
    "all matching records reach the local copy, no raw evidence",
    "copies.length===1&&copies[0].split('测试观察').length===212&&!copies[0].includes('不应复制')&&copies[0].includes('未验证实现')",
  );
  await click("写本期回望");
  await fill(".period-review-panel textarea", "本月走访安排需继续核对。");
  await js(
    "document.querySelector('.period-review-panel .reference-candidate input').click()",
  );
  await click("筛选引用项目");
  await fill(".project-picker-menu:popover-open input", "未归");
  await js("document.querySelector('.picker-options [role=option]').click()");
  await check(
    "narrowing available citations keeps the text and the selected reference",
    "document.querySelector('.period-review-panel textarea').value==='本月走访安排需继续核对。' && document.querySelectorAll('.reference-selection > div').length===1 && !document.querySelector('.reference-options').textContent.includes('测试观察')",
  );
  await click("保存回望");
  const original = S.personal();
  assert.equal(
    original.store.periodReviews["月:" + month + "-01"].references.length,
    1,
  );
  await fill('[aria-label="查找记录"]', "测试观察 005");
  await click("复制筛选记录");
  await check(
    "filtered text stays separate from handwritten prose",
    "copies.length===2&&copies[1].includes('测试观察 005')&&!copies[1].includes('测试观察 006')&&!copies[1].includes('走访安排')",
  );
  win.setContentSize(1024, 720);
  await wait(165);
  await shot("filtered");
  await click("复制回望");
  await check(
    "saved review includes current citation titles and no raw evidence",
    "copies.length===3&&copies[2].includes('走访安排')&&copies[2].includes('引用记录')&&!copies[2].includes('不应复制')",
  );
  await click("清除筛选");
  await js("window.denyCopy=true");
  await click("复制本期记录");
  await check(
    "clipboard failure is recoverable",
    "document.querySelector('[aria-label=复制本期记录]').innerText.includes('失败')&&copies.length===3",
  );
  await js("window.denyCopy=false");
  await click("复制本期记录");
  await check(
    "an explicit retry reproduces the complete selection",
    "copies.length===4&&copies[3]===copies[0]",
  );
  const old = source.store.records.find(
    (r) => r.id === "redesign-old-month",
  ).date;
  await fill('[aria-label="跳转回望日期"]', old);
  await until(
    "date picker jumps directly to a different month",
    "document.querySelector('.review-section')?.innerText.includes('检查历史读取')&&!document.querySelector('.review-section').innerText.includes('测试观察')",
  );
  const preference = `(()=>{const key=Object.keys(localStorage).find(k=>k.includes('-location-'));return JSON.parse(localStorage.getItem(key))})()`;
  const stored = await js(preference);
  assert.equal(stored.reviewStart, old.slice(0, 7) + "-01");
  // Simulate an old relative offset left behind by a different workday.
  await js(
    `(()=>{const key=Object.keys(localStorage).find(k=>k.includes('-location-'));const p=JSON.parse(localStorage.getItem(key));p.offset=0;localStorage.setItem(key, JSON.stringify(p))})()`,
  );
  await reload();
  await until(
    "reopening restores the actual month instead of a stale relative offset",
    "document.querySelector('.review-section')?.innerText.includes('检查历史读取')",
  );
  await click("回到本月");
  assert.equal((await js(preference)).reviewStart, undefined);
  await click("年");
  await js(
    "document.querySelector('.workbench').style.setProperty('--reading-font','20px')",
  );
  await wait(150);
  await check(
    "year controls and large text fit the small window",
    `[...document.querySelectorAll('.review-header,.review-layout,.reading-pane')].every(node=>node.scrollWidth<=node.clientWidth+1)`,
  );
  await shot("large-year");
  assert.deepEqual(S.personal(), original);
};
