const assert = require("node:assert/strict");

exports.run = async ({
  S,
  win,
  js,
  click,
  fill,
  until,
  check,
  report,
  reload,
  shot,
}) => {
  const beforePreview = S.personal();
  assert.equal(S.config().disconnected, true);
  const input = ".quick-compose input";
  const key = (key, extra = {}) =>
    js(
      `document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:${JSON.stringify(key)},...(${JSON.stringify(extra)}),bubbles:true,cancelable:true}))`,
    );
  const paste = (text) =>
    js(
      `(()=>{const data=new DataTransfer();data.setData('text/plain',${JSON.stringify(text)});return !document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}))})()`,
    );
  const begin = async (title) => {
    await js("document.querySelector('.quick-compose input').focus()");
    await fill(input, title);
  };
  const projectSearch = ".project-picker-menu:popover-open input";
  const openPicker = async (label) => {
    await click(label);
    await until(
      "project picker opens with the search field focused",
      `document.activeElement.matches('${projectSearch}')`,
    );
  };
  await click("工作台");
  await until(
    "offline writing starts with recent dates and no automatic collection",
    "document.querySelectorAll('.recent-days .date-link').length===3 && document.querySelector('.capture-link')?.textContent==='未连接 Codex' && !document.querySelector('.day-actions .ink-button')",
  );
  await shot("empty");
  const recent = ".recent-day [data-record-id=names]";
  await js(`document.querySelector('${recent}').focus()`);
  await key("ArrowDown");
  await check(
    "the keyboard moves between recent titles independently of the dates",
    "document.activeElement.dataset.recordId==='print'",
  );
  await key("Home");
  await js("document.activeElement.click()");
  await until(
    "a title opens its actual record while the workday stays on today",
    "document.querySelector('.record-title')?.textContent==='补全南岸沿线的三处旧地名' && !document.querySelector('.return-today')",
  );
  await click("下一条记录");
  await check(
    "continuous reading follows the list of recent previews",
    "document.querySelector('.record-title')?.textContent==='筛选装帧样纸' && document.querySelector('.recent-day .selected')?.dataset.recordId==='print'",
  );
  assert.deepEqual(S.personal(), beforePreview);
  await click("编辑记录");
  const originalTitle = await js(
    "document.querySelector('.title-input').value",
  );
  await fill(".title-input", "临时改动");
  await check(
    "a changed title uses the same unsaved state as the leave guard",
    "document.querySelector('.draft-state')?.innerText==='尚未保存'",
  );
  await fill(".title-input", originalTitle);
  await check(
    "restoring the title removes the unsaved state without a write",
    "!document.querySelector('.draft-state')?.textContent",
  );
  assert.deepEqual(S.personal(), beforePreview);
  await fill(".title-input", "为折页筛选装帧样纸");
  await click("保存修改");
  await until(
    "the saved edit has a receipt with no stale draft marker",
    "document.querySelector('.save-receipt')?.innerText.includes('修改已保存') && !document.querySelector('.draft-state')",
  );
  await click("关闭详情");
  await until(
    "editing an earlier entry leaves the reader at its original starting point",
    `document.activeElement.matches('${recent}') && document.querySelector('.recent-days').innerText.includes('为折页筛选装帧样纸') && !document.querySelector('.return-today')`,
  );
  const initial = S.personal();
  assert.equal(initial.revision, beforePreview.revision + 1);
  await js(
    "(()=>{const link=document.querySelector('.recent-days .date-link');link.focus();link.click()})()",
  );
  await until(
    "the date still opens the full day, including its handwritten reflection",
    "!!document.querySelector('.day-notes') && !!document.querySelector('.progress-section [data-record-id=names]')",
  );
  await click("返回原日期");
  await until(
    "returning from a whole day restores the date link",
    "document.activeElement.matches('.recent-days .date-link') && !!document.querySelector('.quick-compose input')",
  );
  const photo = "校对老码头的历史照片",
    caption = "对照 1986 年的河道图，把三张照片标注到对应的河段。";
  await js("document.querySelector('.quick-compose input').focus()");
  assert(await paste(photo + "\r\n" + caption));
  await until(
    "multiline paste opens the same unsaved record with a title and editable result",
    `document.querySelector('.title-input')?.value===${JSON.stringify(photo)} && document.activeElement.value===${JSON.stringify(caption)} && document.querySelector('.field-pair .project-picker').textContent==='清溪河岸图志'`,
  );
  assert.deepEqual(S.personal(), initial);
  await js("document.querySelectorAll('#record-form textarea')[2].focus()");
  await fill(
    "#record-form > label:nth-of-type(3) textarea",
    "和渡船师傅确认照片中的桥名。",
  );
  await check(
    "a new unsaved draft cannot display confirmation for the previous record",
    "document.querySelector('.draft-state')?.innerText==='尚未保存' && !document.querySelector('.save-receipt')",
  );
  await shot("write");
  await key("Enter", { ctrlKey: true });
  await until(
    "saving the expanded draft shows its result",
    `document.querySelector('.record-title')?.textContent===${JSON.stringify(photo)}`,
  );
  await check(
    "the expanded entry is confirmed before continuing",
    "!!document.querySelector('.save-receipt') && !document.querySelector('.draft-state')",
  );
  await click("关闭详情");
  const second = "完成西岸步行路线初稿";
  await begin(second);
  await check(
    "starting another quick entry immediately retires the last confirmation",
    "!document.querySelector('.save-receipt')",
  );
  for (const extra of [
    { isComposing: true },
    { keyCode: 229 },
    { repeat: true },
  ])
    await key("Enter", extra);
  await check(
    "IME confirmation and key repeat do not submit the input",
    `document.querySelector('.quick-compose input').value===${JSON.stringify(second)}`,
  );
  assert.equal(S.personal().revision, initial.revision + 1);
  await js(
    "document.querySelector('.quick-compose input').setSelectionRange(3,5); document.querySelectorAll('.sidebar nav .nav-item')[2].focus()",
  );
  await click("项目");
  await click("继续编辑");
  await until(
    "the leave guard restores the live quick draft",
    `document.activeElement.value===${JSON.stringify(second)} && document.activeElement.selectionStart===3 && document.activeElement.selectionEnd===5`,
  );
  await key("Enter", { shiftKey: true });
  await until(
    "Shift Enter opens the result field without saving",
    "document.activeElement===document.querySelectorAll('#record-form textarea')[1]",
  );
  await fill(
    "#record-form > label:nth-of-type(2) textarea",
    "把两座石桥和沿岸四个停靠点串起来，步行约四十分钟。",
  );
  await click("保存补记");
  await click("关闭详情");
  await begin("试印第一份折页样稿");
  await openPicker("记录到项目");
  await fill(projectSearch, "书店");
  await check(
    "archived project is clearly identified without changing the draft",
    "document.querySelector('.picker-options').innerText.includes('已归档')",
  );
  await key("Escape");
  await until(
    "Escape only dismisses the project list and keeps unsaved work",
    "!document.querySelector('#guard-title, :popover-open') && document.querySelector('.quick-compose input').value==='试印第一份折页样稿'",
  );
  await openPicker("记录到项目");
  await fill(projectSearch, "手作 工作室");
  await key("Enter", { isComposing: true });
  await key("Enter", { ctrlKey: true });
  await check(
    "IME confirmation and Ctrl Enter cannot change projects or save behind the list",
    "document.querySelector('.project-picker').textContent==='清溪河岸图志' && document.activeElement.matches('.picker-query input')",
  );
  await key("Enter");
  await until(
    "matching by project and subject changes only the target and resumes typing",
    "document.querySelector('.project-picker').textContent==='手作笔记' && document.activeElement.value==='试印第一份折页样稿'",
  );
  assert.equal(S.personal().revision, initial.revision + 2);
  await key("Enter");
  await until(
    "Enter saves a single line and leaves the cursor ready for the next entry",
    "document.activeElement.matches('.quick-compose input') && !document.activeElement.value && !document.querySelector('.detail-drawer')",
  );
  const after = S.personal();
  assert.equal(after.revision, initial.revision + 3);
  assert.deepEqual(
    after.store.records.slice(-3).map((r) => r.project),
    ["river", "river", "book"],
  );
  assert.equal(after.store.records.at(-3).change, caption);
  assert.equal(after.store.records.at(-1).title, "试印第一份折页样稿");
  await js(
    "document.querySelector('.save-receipt [data-saved-record]').focus()",
  );
  await click("查看记录");
  await until(
    "quick receipt opens the exact saved entry in the chosen project without creating another edit",
    "document.querySelector('.record-title')?.innerText==='试印第一份折页样稿' && document.querySelector('.reader-project')?.innerText==='手作笔记' && !document.querySelector('.save-receipt')",
  );
  await click("上一条记录");
  await until(
    "previous entry crosses the project boundary in the displayed day order",
    `document.querySelector('.record-title')?.innerText===${JSON.stringify(photo)} && document.querySelector('.reader-navigation span')?.innerText==='2 / 3'`,
  );
  await click("关闭详情");
  await until(
    "closing the saved entry returns to the empty composer with its original project",
    "document.activeElement.matches('.quick-compose input') && !document.activeElement.value && document.querySelector('.project-picker').textContent==='手作笔记'",
  );
  await begin("未保存的测试文字");
  await key("Escape");
  await click("放弃修改");
  assert.deepEqual(S.personal(), after);
  await click("写下心得或下一步");
  await fill(
    '[aria-label="每日心得"]',
    "同一地点的老照片，最好和今天的视角一起看。",
  );
  await fill('[aria-label="每日下一步"]', "去档案馆核对北岸两个渡口的旧名。");
  await click("保存");
  await reload();
  await until(
    "all three records and the personal note survive an offline restart",
    "document.querySelectorAll('.progress-section .work-heading').length===3 && document.querySelector('.day-notes')?.innerText.includes('老照片') && !!document.querySelector('.capture-link')",
  );
  await shot("day");
  await click("日历");
  if (await js("!!document.querySelector('.return-today')"))
    await click("回到今天");
  await js("document.querySelectorAll('.calendar-work')[1].click()");
  await click("下一条记录");
  await until(
    "calendar reading uses the same cross-project sequence as the workbench",
    "document.querySelector('.record-title')?.innerText==='试印第一份折页样稿' && document.querySelector('.calendar-work.selected')?.textContent.includes('试印第一份折页样稿')",
  );
  await click("关闭详情");
  await click("今日");
  win.setContentSize(1024, 720);
  await js(
    "document.querySelector('.workbench').style.setProperty('--reading-font','20px')",
  );
  await begin("折页：");
  await js(
    "document.querySelector('.quick-compose input').setSelectionRange(3,3)",
  );
  assert(await paste("调整页码\n尺寸按印样核对。\n\n保留三毫米出血。"));
  await until(
    "a multiline paste preserves the in-progress prefix and paragraph breaks",
    "document.querySelector('.title-input')?.value==='折页：调整页码' && document.activeElement.value==='尺寸按印样核对。\\n\\n保留三毫米出血。'",
  );
  await click("取消");
  await click("放弃修改");
  assert.equal(S.personal().revision, initial.revision + 4);
  await begin("装订第一册样书");
  await key("Enter", { shiftKey: true });
  await openPicker("记录所属项目");
  await fill(projectSearch, "装订试验");
  await key("Enter");
  await check(
    "an unmatched query never creates a project on Enter",
    "!!document.querySelector('.picker-create') && !document.querySelector('.picker-options [role=option]')",
  );
  await js("document.querySelector('.picker-create').click()");
  await until(
    "explicit creation selects the new project without clearing or saving the record draft",
    "document.querySelector('.field-pair .project-picker').textContent==='装订试验' && document.querySelector('.title-input')?.value==='装订第一册样书'",
  );
  const created = S.personal();
  assert.equal(created.revision, initial.revision + 5);
  assert.deepEqual(created.store.records, after.store.records);
  assert.equal(created.store.projects.at(-1).name, "装订试验");
  await click("保存补记");
  const updated = S.personal();
  assert.equal(updated.revision, created.revision + 1);
  assert.equal(
    updated.store.records.at(-1).project,
    created.store.projects.at(-1).id,
  );
  assert.equal(updated.store.records.at(-1).title, "装订第一册样书");
  await click("关闭详情");
  await until(
    "a project chosen in full details carries into the next blank quick entry",
    "document.activeElement.matches('.quick-compose input') && !document.activeElement.value && document.querySelector('.quick-compose .project-picker').innerText==='装订试验'",
  );
  await begin("暂时切换到其他项目");
  await openPicker("记录到项目");
  await fill(projectSearch, "手作");
  await key("Enter");
  await check(
    "changing the project of the current draft is visible before saving",
    "document.querySelector('.quick-compose .project-picker').innerText==='手作笔记'",
  );
  await key("Escape");
  await click("放弃修改");
  await until(
    "discarding the draft retains the previous saved project and cursor",
    "document.activeElement.matches('.quick-compose input') && document.querySelector('.quick-compose .project-picker').innerText==='装订试验'",
  );
  assert.deepEqual(S.personal(), updated);
  await begin("补印折页封面");
  await js("document.querySelector('.quick-compose .ink-button').focus()");
  await click("保存");
  await until(
    "the save button resumes writing just like pressing Enter",
    "document.activeElement.matches('.quick-compose input') && !document.activeElement.value",
  );
  const final = S.personal();
  assert.equal(final.revision, updated.revision + 1);
  assert.equal(
    final.store.records.at(-1).project,
    created.store.projects.at(-1).id,
  );
  assert.equal(final.store.records.at(-1).title, "补印折页封面");
  assert.equal(S.config().disconnected, true);
  assert.equal(S.list("jobs").length, 0);
  report.checks.push(
    "the writing flow persisted only the requested drafts, with capture still off and no organizer jobs",
  );
};
