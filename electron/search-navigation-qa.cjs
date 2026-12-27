const assert = require("node:assert/strict");
exports.run = async ({
  win,
  S,
  report,
  js,
  check,
  click,
  fill,
  until,
  reload,
  shot,
  wait,
}) => {
  const original = S.personal();
  const day = S.day();
  const future = new Date(day + "T12:00:00Z");
  future.setUTCDate(future.getUTCDate() + 2);
  const date = future.toISOString().slice(0, 10);
  original.store.plans = {
    ...original.store.plans,
    [date]: "准备下一次现场走访",
  };
  for (let i = 0; i < 52; i++) {
    original.store.records.push({
      id: "visit-" + i,
      title: "现场走访 " + String(i + 1).padStart(2, "0"),
      date: day,
      project: "p",
      kind: "未验证实现",
      change: "逐条核对现场笔记，尚未验证。",
      next: "",
      manual: true,
    });
  }
  S.savePersonal(original.store, original.revision, original.libraryId);
  const before = S.personal();
  await reload();
  await click("搜索本地资料");
  const input = '[aria-label="全文搜索"]';
  const key = async (key, isComposing = false) =>
    js(
      `document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(key)},isComposing:${isComposing},bubbles:true,cancelable:true}))`,
    );
  await fill(input, "现场走访");
  await until(
    "planning and records share a dated local index",
    "document.querySelector('.search-dialog [role=status]').textContent.includes('53')",
  );
  await key("Enter", true);
  await check(
    "IME confirmation keeps the search active",
    "document.activeElement.matches('input[type=search]')",
  );
  await key("ArrowDown");
  await check(
    "arrow selects a future planning result",
    "document.activeElement.dataset.searchResult==='plan:" + date + "'",
  );
  await key("ArrowUp");
  await check(
    "up from the first result returns to the query",
    "document.activeElement.matches('input[type=search]')",
  );
  await key("ArrowUp");
  await key("ArrowDown");
  await until(
    "down from the last row enters the next page",
    "document.activeElement.dataset.searchResult==='record:visit-49'",
  );
  await key("ArrowUp");
  await until(
    "up from the next page returns to the last row",
    "document.activeElement.dataset.searchResult==='record:visit-48'",
  );
  await js("document.querySelector('.search-refinements summary').click()");
  await click("今天");
  await until(
    "quick dates exclude the future and retain today's records",
    "document.querySelector('.search-dialog [role=status]').textContent.includes('52')",
  );
  win.setContentSize(1024, 720);
  await wait(160);
  await check(
    "filters, pager and scrollable results fit the small window",
    `(()=>{
    const d=document.querySelector('.search-dialog'),r=document.querySelector('.search-results');
    return d.scrollHeight<=d.clientHeight+1&&r.clientHeight>90&&d.scrollWidth<=d.clientWidth;
  })()`,
  );
  await shot("filtered");
  await js("document.querySelector('.search-refinements summary').click()");
  await check(
    "collapsed filters show the active dates",
    "document.querySelector('.search-refinements summary').innerText.includes('今天')",
  );
  await click("清除筛选");
  await click("清空关键词");
  await check(
    "clearing results also restores the input",
    "document.activeElement.matches('input[type=search]')&&!document.querySelector('.search-result')",
  );
  await js("document.querySelector('.search-refinements summary').click()");
  await click("今天");
  await until(
    "a date alone can browse saved work without a keyword",
    "document.querySelector('[data-search-result^=\"record:visit-\"]')?.textContent.includes('现场笔记')&&!document.querySelector('[data-search-result^=\"plan:\"]')",
  );
  await click("清除筛选");
  await js("document.querySelector('.search-refinements summary').click()");
  await js("document.querySelector('.search-box input').focus()");
  await fill(input, "准备 走访");
  await until(
    "a single result fits its content",
    "document.querySelectorAll('.search-result mark').length===2&&document.querySelector('.search-dialog').offsetHeight<440",
  );
  await shot("plan");
  await key("Enter");
  await until(
    "enter opens and focuses the saved plan in its calendar month",
    "document.activeElement.matches('.future-plan')&&document.querySelector('.calendar-day.chosen').dataset.calendarDate==='" +
      date +
      "'",
  );
  await click("返回搜索结果");
  await until(
    "returning from a plan selects the same result without losing the query",
    `document.activeElement.dataset.searchResult === 'plan:${date}' && document.querySelector('.search-box input').value === "准备 走访"`,
  );
  assert.deepEqual(S.personal(), before);
};
