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
  const original = S.personal();
  assert(
    await js(`(()=>{
    const fake={writeText:async text=>{window.copiedDraft=text}};
    Object.defineProperty(navigator,'clipboard',{value:fake,configurable:true});
    return navigator.clipboard===fake;
  })()`),
  );
  const key = async (key, extra = {}) => {
    await js(
      `document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:${JSON.stringify(key)},...${JSON.stringify(extra)},bubbles:true,cancelable:true}))`,
    );
    await wait(90);
  };
  await click("项目");
  await click("新建项目");
  await fill(".dialog input", "保留我的草稿");
  await key("Escape", { isComposing: true });
  await check(
    "IME escape is ignored",
    "!!document.querySelector('#project-form-title')&&!document.querySelector('#guard-title')",
  );
  await key("Escape");
  await check(
    "guard is the only active dialog",
    "document.querySelectorAll('[role=dialog]').length===1&&document.activeElement.textContent==='继续编辑'&&document.querySelector('.main-area').inert",
  );
  await shot("guard");
  await key("Tab", { shiftKey: true });
  await check(
    "reverse Tab wraps within guard",
    "document.activeElement.textContent==='保存并离开'",
  );
  await click("复制草稿");
  await check(
    "copy in leave dialog preserves the exact draft, focus scope and data",
    "copiedDraft==='保留我的草稿'&&!!document.querySelector('#guard-title')&&document.querySelector('.dialog-actions').clientWidth>=document.querySelector('.dialog-actions').scrollWidth",
  );
  await key("Escape");
  await check(
    "guard restores project draft and input focus",
    "document.activeElement.value==='保留我的草稿'",
  );
  await click("取消");
  await click("放弃修改");
  await click("搜索本地资料");
  await fill('[aria-label="全文搜索"]', "隔离合成正文");
  await until(
    "three synthetic records are available",
    "document.querySelectorAll('.search-result').length===3",
  );
  await key("Enter");
  await until(
    "first result receives focus",
    "document.activeElement.matches('.detail-drawer')",
  );
  await key("ArrowRight");
  await check(
    "keyboard moves within originating sequence",
    "document.querySelector('.record-title').textContent==='调整保存方式'",
  );
  await key("ArrowLeft");
  await click("记录选项");
  await check(
    "record menu is a native popover beside its trigger",
    "document.querySelector('.record-menu:popover-open')?.getBoundingClientRect().right<=innerWidth",
  );
  await js("document.querySelector('.record-menu').hidePopover()");
  await shot("drawer");
  const width = () =>
    js("document.querySelector('.detail-drawer').offsetWidth");
  const originalWidth = await width();
  await js("document.querySelector('.reader-divider').focus()");
  await key("ArrowLeft");
  await until(
    "keyboard resize adjusts the reader without moving through the search results",
    `document.querySelector('.detail-drawer').offsetWidth===${originalWidth + 24} && document.querySelector('.reader-divider').getAttribute('aria-valuenow')==='${originalWidth + 24}' && document.querySelector('.reader-navigation span').innerText==='1 / 3'`,
  );
  win.setContentSize(1024, 720);
  await until(
    "resizing the window preserves a usable list alongside the reader",
    "document.querySelector('.main-area').offsetWidth>=440 && document.querySelector('.detail-drawer').offsetWidth>=400 && document.querySelector('.sidebar').offsetWidth<=100",
  );
  await key("Enter");
  await until(
    "divider reset restores the default width at the current window size",
    "document.querySelector('.detail-drawer').offsetWidth===400",
  );
  await click("展开阅读");
  await js(
    "document.querySelector('.workbench').style.setProperty('--reading-font','20px')",
  );
  await wait(165);
  const aligned = `(()=>{const d=document.querySelector('.reader-expanded'),c=d.querySelector('.drawer-content');const r=d.getBoundingClientRect(),s=document.querySelector('.sidebar').getBoundingClientRect();return Math.abs(r.left-s.right)<1&&Math.abs(r.right-innerWidth)<1&&c.scrollWidth===c.clientWidth;})()`;
  await check(
    "expanded reader fits the live sidebar at minimum width",
    aligned,
  );
  await shot("expanded");
  await click("编辑记录");
  await wait(165);
  await check("expanded editing preserves the same canvas", aligned);
  await fill(".title-input", " ");
  await js("document.querySelector('.drawer-content').scrollTop=10000");
  await key("Enter", { ctrlKey: true });
  await check(
    "keyboard save rejects a blank title in a fixed error area",
    "!!document.querySelector('.drawer-footer [role=alert]')&&document.activeElement.matches('.title-input[aria-invalid=true]')&&document.activeElement.getBoundingClientRect().top>=document.querySelector('.drawer-header').getBoundingClientRect().bottom-1",
  );
  await fill(".title-input", "修改后的隔离标题");
  await key("Escape");
  await click("继续编辑");
  await check(
    "escape protects the latest editor state",
    "document.querySelector('.title-input').value==='修改后的隔离标题'",
  );
  const current = S.personal();
  S.savePersonal(current.store, current.revision, current.libraryId);
  await click("保存修改");
  await check(
    "revision conflict keeps field contents with an actionable visible error",
    "document.querySelector('.drawer-footer [role=alert]').textContent.includes('保存失败')&&document.querySelector('.title-input').value==='修改后的隔离标题'&&!document.querySelector('.drawer-footer').closest('[inert]')",
  );
  await shot("conflict");
  await click("复制草稿");
  await check(
    "copying a failed draft is explicit, text-only and leaves the editor open",
    "copiedDraft.includes('修改后的隔离标题') && copiedDraft.includes('未验证实现') && copiedDraft.includes('检查隔离重开后的正文') && !copiedDraft.includes('redesign-source') && document.querySelector('.title-input').value==='修改后的隔离标题'",
  );
  await click("取消");
  await click("放弃修改");
  await click("关闭详情");
  await until(
    "returns to the search anchor after abandoning a failed edit",
    "document.activeElement.dataset.searchResult==='record:redesign-current'",
  );
  await key("Escape");
  await check(
    "search dismissal restores the sidebar",
    "document.activeElement.matches('.search-launch')",
  );
  assert.deepEqual(S.personal().store, original.store);
  const history = S.personal();
  const sample = history.store.records.find((r) => r.id === "redesign-current");
  for (const n of [1, 2])
    history.store.records.push({
      ...sample,
      id: "before-merge-" + n,
      title: "归并前材料 " + n,
      evidence: "隔离依据",
      sourceIds: [S.hash("redesign-cross-month-backlog") + ":0"],
      supersededDraftBy: "j",
    });
  S.savePersonal(history.store, history.revision, history.libraryId);
  const { ipcMain } = require("electron");
  let requests = 0;
  const count = () => {
    requests++;
  };
  ipcMain.on("jinjingtai:source-info", count);
  try {
    await reload();
    await click("工作台");
    await js("document.querySelector('.draft-history summary').click()");
    await until(
      "expanding history loads the original records",
      "!!document.querySelector('[data-record-id=before-merge-1]')",
    );
    await js(
      "document.querySelector('[data-record-id=before-merge-1]').click()",
    );
    await until(
      "only explicitly opened originals are readable together and remain read-only",
      "document.querySelector('.reader-navigation span')?.innerText==='1 / 2' && !document.querySelector('.record-use-trigger,[aria-label=编辑记录],.reader-actions .copy-text')",
    );
    await click("下一条记录");
    await click("查看依据");
    assert.equal(requests, 0);
    await js("document.querySelector('.technical-source summary').click()");
    await until(
      "opening technical source details fetches metadata on demand",
      "document.querySelector('.technical-source').innerText.includes('redesign-isolated')",
    );
    assert.equal(requests, 1);
    await click("关闭详情");
    await click("搜索本地资料");
    await fill('[aria-label="全文搜索"]', "归并前材料");
    await until(
      "pre-merge originals stay out of search",
      "document.querySelectorAll('.search-result').length===0 && document.querySelector('.search-dialog').innerText.includes('没有')",
    );
  } finally {
    ipcMain.removeListener("jinjingtai:source-info", count);
  }
  assert.deepEqual(S.personal().store, history.store);
  await key("Escape");
  await js(
    "document.querySelector('[data-record-id=redesign-current]').click()",
  );
  await click("编辑记录");
  await fill(".title-input", "核对修改后重试");
  const other = S.personal();
  other.store.notes[S.day()] = {
    lesson: "其他日期或栏目的独立更新",
    tomorrow: "",
  };
  S.savePersonal(other.store, other.revision, other.libraryId);
  const independent = S.personal();
  await click("保存修改");
  await check(
    "stale write refreshes the same library but never silently retries",
    "document.querySelector('.drawer-footer [role=alert]').innerText.includes('已读取最新资料') && document.querySelector('.title-input').value==='核对修改后重试'",
  );
  assert.deepEqual(S.personal(), independent);
  await click("保存修改");
  await until(
    "explicit retry succeeds without a restart",
    "document.querySelector('.record-title')?.textContent==='核对修改后重试'",
  );
  const concurrent = S.personal();
  assert.equal(concurrent.revision, independent.revision + 1);
  assert.deepEqual(concurrent.store.notes, independent.store.notes);
  await click("编辑记录");
  await fill(".title-input", "同条记录的未保存草稿");
  concurrent.store.records.find((r) => r.id === "redesign-current").title =
    "外部保存的新标题";
  S.savePersonal(concurrent.store, concurrent.revision, concurrent.libraryId);
  const competing = S.personal();
  await click("保存修改");
  await click("保存修改");
  await check(
    "a changed original stays protected even on explicit retry",
    "document.querySelector('.drawer-footer [role=alert]').innerText.includes('原记录已改变') && document.querySelector('.title-input').value==='同条记录的未保存草稿'",
  );
  assert.deepEqual(S.personal(), competing);
  await click("取消");
  await click("放弃修改");
  await until(
    "return reads the externally changed title",
    "document.querySelector('.record-title')?.textContent==='外部保存的新标题'",
  );
  await click("记录选项");
  await click("移除记录");
  await until(
    "removal closes the reader and offers a single undo action",
    "!document.querySelector('.detail-drawer,[data-record-id=redesign-current]') && document.querySelector('.toast')?.innerText.includes('撤销')",
  );
  assert(
    S.personal().store.records.find((r) => r.id === "redesign-current").removed,
  );
  await click("撤销");
  await until(
    "undo restores the same record without overwriting the independent edit",
    "!!document.querySelector('[data-record-id=redesign-current]') && document.querySelector('.toast')?.innerText.includes('已恢复')",
  );
  const restored = S.personal();
  assert.equal(restored.revision, competing.revision + 2);
  const returned = restored.store.records.find(
    (r) => r.id === "redesign-current",
  );
  assert(!returned.removed);
  assert.equal(returned.title, "外部保存的新标题");
  assert.deepEqual(restored.store.notes, competing.store.notes);
};
