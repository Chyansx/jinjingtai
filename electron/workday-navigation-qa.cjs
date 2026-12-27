const assert = require("node:assert/strict");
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
  shot,
  reload,
  until,
}) => {
  const original = S.personal();
  const jobs = S.list("jobs");
  const dateOf = (id) => original.store.records.find((r) => r.id === id).date;
  const today = dateOf("redesign-current");
  const prior = dateOf("redesign-prior");
  const old = dateOf("redesign-old-month");
  const picker = '[aria-label="跳转日期"]';
  const selected = async () => js(`document.querySelector('${picker}').value`);
  const fit = async () =>
    check(
      "date controls fit the window; ink and title do not overlap",
      `(()=>{
    const logo=document.querySelector('.brand img').getBoundingClientRect();
    const name=document.querySelector('.brand h2').getBoundingClientRect();
    const toolbar=document.querySelector('.workday-toolbar');
    return logo.right<=name.left&&toolbar.scrollWidth<=toolbar.clientWidth&&
      toolbar.offsetHeight<=64&&document.querySelector('.reading-pane').scrollWidth<=document.querySelector('.reading-pane').clientWidth;
  })()`,
    );
  await waitFor(".today-header");
  const rememberDay = (date) =>
    js(`(()=>{
      const key=Object.keys(localStorage).find(k=>k.includes('-location-'));
      const value=JSON.parse(localStorage.getItem(key));
      value.workday=${JSON.stringify(prior)};
      value.date=${JSON.stringify(date)};
      localStorage.setItem(key,JSON.stringify(value));
    })()`);
  await rememberDay(old);
  await reload();
  assert.equal(await selected(), old);
  await rememberDay(prior);
  await reload();
  assert.equal(await selected(), today);
  report.checks.push(
    "reopening follows a former today without moving an explicit older selection",
  );
  await shot("today");
  await fit();
  await click("上个记录日");
  assert.equal(await selected(), prior);
  await click("上个记录日");
  assert.equal(await selected(), old);
  await check(
    "skip empty days across months and stop at the first record",
    "document.querySelector('.record-day-links button').disabled && document.body.textContent.includes('检查历史读取')",
  );
  await click("下个记录日");
  assert.equal(await selected(), prior);
  win.setContentSize(1024, 720);
  await wait(130);
  await fit();
  await shot("small-day");
  await click("回到今天");
  await click("编辑心得");
  const draft = "跳转日期前保护草稿";
  await fill(".day-notes textarea", draft);
  await fill(picker, old);
  await waitFor("#guard-title");
  await click("继续编辑");
  assert.equal(await selected(), today);
  await check(
    "date input cannot bypass the unsaved note guard",
    `document.querySelector('.day-notes textarea').value===${JSON.stringify(draft)}`,
  );
  await click("上个记录日");
  await click("放弃修改");
  assert.equal(await selected(), prior);
  await click("日历");
  await fill(picker, old);
  await check(
    "direct date jump changes the visible month and its selected cell together",
    `document.querySelector('.calendar-day.chosen').dataset.calendarDate===${JSON.stringify(old)}&&document.querySelector('.calendar-grid').getAttribute('aria-label').startsWith(${JSON.stringify(old.slice(0, 7))})`,
  );
  await click("下个记录日");
  assert.equal(await selected(), prior);
  await fit();
  await shot("small-calendar");
  await click("回到今天");
  await click("查看全天");
  assert.equal(await selected(), today);
  await click("返回日历");
  await check(
    "return from the full day restores its selected calendar day",
    `document.querySelector('.calendar-day.chosen')?.dataset.calendarDate===${JSON.stringify(today)}`,
  );
  await click("查看全天");
  assert.deepEqual(S.personal(), original);
  assert.deepEqual(S.list("jobs"), jobs);
  report.checks.push(
    "day navigation, cancellation and full-day reading preserve authority and jobs",
  );
  const tomorrow = new Date(Date.parse(today + "T12:00:00Z") + 86400000)
      .toISOString()
      .slice(0, 10),
    planText = "跨 04:00 仍然保留并保存的规划正文",
    beforeRecords = S.personal().store.records;
  await click("今日");
  const shiftClock = async (day) => {
    await js(
      `Date.now=()=>${Date.parse(day + "T04:00:00+08:00")}; window.dispatchEvent(new Event("focus"));true`,
    );
  };
  await js("window.__qaOriginalDateNow=Date.now;true");
  try {
    await shiftClock(tomorrow);
    await until(
      "an idle workbench follows the next Shanghai workday",
      `document.querySelector('.today-header input').value===${JSON.stringify(tomorrow)}`,
    );
    await shiftClock(today);
    await click("今日");
    await fill(".quick-compose input", "今晚尚未写完");
    await shiftClock(tomorrow);
    await until(
      "a running draft stays on its original workday",
      `document.querySelector('.today-header input').value===${JSON.stringify(today)} && !!document.querySelector('.return-today') && document.querySelector('.quick-compose input').value==='今晚尚未写完'`,
    );
    await click("回到今天");
    await click("放弃修改");
  } finally {
    await js(
      "Date.now=window.__qaOriginalDateNow;delete window.__qaOriginalDateNow;window.dispatchEvent(new Event('focus'));true",
    );
  }
  await click("今日");
  await click("日历");
  await fill(picker, tomorrow);
  await click("写下规划");
  await fill('textarea[aria-label="未来规划"]', planText);
  await js("window.__qaOriginalDateNow=Date.now;true");
  try {
    await shiftClock(tomorrow);
    await waitFor('.future-plan [role="status"]');
    await check(
      "Shanghai 04:00 rollover retains a visible editable planning draft with original date",
      `document.querySelector('textarea[aria-label="未来规划"]')?.value===${JSON.stringify(planText)}&&document.querySelector('.calendar-summary-header').textContent.includes('今天')&&document.querySelector('.future-plan [role="status"]').textContent.includes('工作日已切换')`,
    );
    await shot("rollover");
    await click("今日");
    await check(
      "navigation still guards the retained rollover draft",
      `!!document.querySelector('#guard-title')`,
    );
    await click("保存并离开");
    await check(
      "save and leave completes rollover planning without a hidden editor or a stuck guard",
      `!document.querySelector('#guard-title,textarea[aria-label="未来规划"]') && !!document.querySelector('.today-header')`,
    );
    assert.equal(S.personal().store.plans[tomorrow], planText);
    assert.deepEqual(S.personal().store.records, beforeRecords);
    report.checks.push(
      "rollover save uses the original plan date and preserves every progress record",
    );
    await click("日历");
    await check(
      "saved rollover text is visible as the original date plan and offers no past-date creation",
      `document.querySelector('.calendar-past-plan')?.textContent.includes(${JSON.stringify(planText)})&&![...document.querySelectorAll('button')].some(b=>['写下规划','编辑规划'].includes(b.textContent.trim()))`,
    );
  } finally {
    await js(
      "Date.now=window.__qaOriginalDateNow;delete window.__qaOriginalDateNow;window.dispatchEvent(new Event('focus'));true",
    );
  }
};
