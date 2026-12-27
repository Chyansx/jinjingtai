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
  const previous = new Date(day + "T12:00:00Z");
  previous.setUTCDate(previous.getUTCDate() - 1);
  const saved = {
    date: previous.toISOString().slice(0, 10),
    project: "p",
    kind: "未验证实现",
    manual: true,
    next: "",
  };
  original.store.records.push(
    {
      ...saved,
      id: "riverside",
      title: "核对沿岸步行路线",
      summary: "旧码头附近有两处渡口，水位较高时还需复测。",
      change:
        "沿岸有一段石阶，旁边留有量水的刻度。\n".repeat(240) + "尽头是芦苇滩。",
      next: "回访船工，确认夏季水位。",
      evidence: "记录在手绘草图的左下角。",
      sourceIds: ["riverside-source"],
      relations: [{ type: "supplements", target: "river-map" }],
    },
    {
      ...saved,
      id: "river-map",
      title: "重绘沿河地图",
      change: "标出旧码头的位置。",
    },
  );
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
  const key = async (key, isComposing = false, shiftKey = false) =>
    js(
      `document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(key)},isComposing:${isComposing},shiftKey:${shiftKey},bubbles:true,cancelable:true}))`,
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
  await js(
    "document.querySelector('[data-search-result^=\"record:visit-\"]').click()",
  );
  await until(
    "browsing by date opens an ordinary reader without a keyword bar",
    "!!document.querySelector('.record-title')&&!document.querySelector('.reader-find,.drawer-content mark')",
  );
  await until(
    "the split search list shows the date filter and selection, with the unrelated page inert",
    "document.querySelector('.search-criteria')?.innerText==='今天'&&document.querySelector('.main-area').inert && document.querySelector('.search-result[aria-current]')?.dataset.searchResult.startsWith('record:visit-') && document.querySelector('.search-launch').getAttribute('aria-current')==='page' && !document.querySelector('[role=dialog]')",
  );
  await js(
    "document.querySelector('.search-pane [data-search-result=\"record:visit-2\"]').click()",
  );
  await until(
    "clicking another search result changes the record in place",
    "document.querySelector('.record-title')?.textContent==='现场走访 03' && document.querySelector('.search-result[aria-current]')?.dataset.searchResult==='record:visit-2'",
  );
  await click("编辑记录");
  await fill(".title-input", "保留这条未保存的记录");
  await js(
    "document.querySelector('.search-pane [data-search-result=\"record:visit-0\"]').click()",
  );
  await until(
    "a draft is guarded when switching search hits",
    "!!document.querySelector('[aria-labelledby=guard-title]') && document.querySelector('.search-pane').inert",
  );
  await click("继续编辑");
  await check(
    "declining the switch keeps both the selection and draft",
    "document.querySelector('.title-input').value==='保留这条未保存的记录' && document.querySelector('.search-result[aria-current]')?.dataset.searchResult==='record:visit-2'",
  );
  await click("取消");
  await click("放弃修改");
  await click("关闭详情");
  await until(
    "the original date controls remain open on return",
    "document.querySelector('.search-refinements')?.open && document.activeElement.dataset.searchResult?.startsWith('record:visit-')",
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
  const openRoute = async (text) => {
    await fill(input, text);
    await until(
      "route found for " + text,
      "!!document.querySelector('[data-search-result=\"record:riverside\"]')",
    );
    await js(
      "document.querySelector('[data-search-result=\"record:riverside\"]').click()",
    );
    await until(
      "route opens for " + text,
      "document.querySelector('.record-title')?.textContent==='核对沿岸步行路线'",
    );
  };
  await openRoute("旧码头 芦苇滩");
  await check(
    "a matching summary is visible without skipping the unverified status",
    "document.querySelector('.drawer-content').scrollTop===0 && document.querySelector('.detail-meta').innerText.includes('尚未验证') && document.querySelector('.detail-section h3').textContent==='摘要' && document.querySelector('.detail-section mark').textContent==='旧码头'",
  );
  await shot("matches");
  await click("上一处匹配");
  await check(
    "wrap to a distant match keeps the entire line in view",
    "(()=>{const p=document.querySelector('.drawer-content'),m=p.querySelector('mark[aria-current]');return m.textContent==='芦苇滩'&&p.scrollTop>1000&&m.getBoundingClientRect().bottom<=p.getBoundingClientRect().bottom})()",
  );
  const atMatch = await js(
    "document.querySelector('.drawer-content').scrollTop",
  );
  await js(
    "[...document.querySelectorAll('.detail-section button')].find(b=>b.textContent==='重绘沿河地图').click()",
  );
  await until(
    "a related record does not inherit the search highlights",
    "document.querySelector('.record-title')?.textContent==='重绘沿河地图'&&!document.querySelector('.reader-find,.drawer-content mark')&&document.querySelector('.search-result[aria-current]')?.dataset.searchResult==='record:riverside'",
  );
  await click("返回原记录");
  await check(
    "return restores the matched summary and the original scroll position",
    "!!document.querySelector('.reader-find') && Math.abs(document.querySelector('.drawer-content').scrollTop-" +
      atMatch +
      ")<2",
  );
  await click("关联记录…");
  await key("Escape");
  await until(
    "closing the association editor restores the matched record",
    "!document.querySelector('.record-usage-dialog') && document.querySelector('.detail-section mark')?.textContent==='旧码头'",
  );
  await click("关闭详情");
  await until(
    "the original query and result regain focus",
    "document.activeElement.dataset.searchResult==='record:riverside'&&document.querySelector('.search-box input').value==='旧码头 芦苇滩'",
  );
  await openRoute("石阶");
  await key("F3", true);
  await check(
    "composing text never jumps to a match",
    "!document.querySelector('.drawer-content mark[aria-current]')",
  );
  await key("F3", false, true);
  await check(
    "frequent matches reach the very last occurrence without a mark for every line",
    "document.querySelector('.reader-find [role=status]').innerText==='240 / 240'&&document.querySelectorAll('.drawer-content mark').length<240&&document.querySelector('.drawer-content mark[aria-current]').nextSibling.textContent.endsWith('尽头是芦苇滩。')",
  );
  await click("下一处匹配");
  await check(
    "next wraps to the first match without changing records",
    "document.querySelector('.reader-find [role=status]').innerText==='1 / 240' && document.querySelector('.drawer-content').scrollTop<500",
  );
  await js("document.querySelector('.reader-find button').focus()");
  await key("F3");
  await check(
    "keyboard and pointer use the same position inside the record",
    "document.querySelector('.reader-find [role=status]').innerText==='2 / 240' && document.querySelector('.record-title').textContent==='核对沿岸步行路线'",
  );
  await click("关闭详情");
  await fill(input, "手绘草图");
  await until(
    "saved evidence is excluded by default",
    "document.querySelector('.search-dialog [role=status]').textContent.includes('没有找到')",
  );
  await js(
    "document.querySelector('.search-refinements summary').click();document.querySelector('.search-options input').click()",
  );
  await openRoute("手绘草图");
  await key("F3");
  await check(
    "an evidence match remains closed even during keyboard navigation",
    "document.querySelector('.reader-find').innerText.includes('查看匹配依据')&&!document.querySelector('.evidence,.technical-source')",
  );
  await click("查看匹配依据");
  await check(
    "an explicit jump reveals saved evidence while leaving technical details closed",
    "document.querySelector('.evidence mark[aria-current]').textContent==='手绘草图'&&document.querySelector('.technical-source').open===false&&document.querySelector('.drawer-content').scrollTop>1000",
  );
  await key("Escape");
  await until(
    "escape first collapses the saved evidence",
    "!!document.querySelector('.reader-find')&&!document.querySelector('.evidence')",
  );
  await key("Escape");
  await until(
    "a second escape returns to the matching result",
    "document.activeElement.dataset.searchResult==='record:riverside'",
  );
  assert.deepEqual(S.personal(), before);
  await js("document.activeElement.click()");
  await until(
    "the matching record can be read again",
    "!!document.querySelector('.record-title')",
  );
  await click("记录选项");
  await click("移除记录");
  await until(
    "removing the only result keeps the search, scope and reachable undo together",
    "document.querySelector('.search-dialog .toast')?.innerText.includes('撤销')&&document.querySelectorAll('.toast').length===1&&!document.querySelector('.search-result')&&document.querySelector('.search-dialog [role=status]').innerText.includes('没有找到')&&document.querySelector('.search-box input').value==='手绘草图'&&document.querySelector('.search-options input').checked",
  );
  assert.equal(
    S.personal().store.records.find((r) => r.id === "riverside").removed,
    true,
  );
  await shot("undo");
  await js("document.querySelector('.search-dialog .toast button').focus()");
  await click("撤销");
  await until(
    "undo rebuilds the result list and restores keyboard focus to the exact hit",
    "document.activeElement.dataset.searchResult==='record:riverside' && document.querySelector('.search-dialog .toast')?.innerText.includes('已恢复')",
  );
  const restored = S.personal();
  assert.equal(restored.revision, before.revision + 2);
  assert.deepEqual(restored.store, {
    ...before.store,
    records: before.store.records.map((r) =>
      r.id === "riverside" ? { ...r, removed: false } : r,
    ),
  });
};
