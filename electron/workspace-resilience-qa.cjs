const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

// Exercise the real worker, IPC and renderer. The fixture has no usable CLI.
exports.run = async ({
  S,
  report,
  js,
  check,
  click,
  fill,
  wait,
  until,
  reload,
}) => {
  const first = S.library(),
    second = path.join(S.HOME, "second");
  assert(path.basename(S.HOME).startsWith("renderer-boundaries-"));
  assert.equal(path.resolve(first), path.resolve(S.HOME, "library"));
  assert.equal(S.config().codex, path.join(S.HOME, "codex-unavailable.exe"));
  assert(!fs.existsSync(second));
  const personal = S.personal();
  for (let n = 0; n < 105; n++) {
    personal.store.records.push({
      id: "paging-" + n,
      title: "翻页阅读 " + n,
      date: S.day(),
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString(),
      project: "p",
      kind: "发现",
      change: "分页合成记录",
      next: "",
      manual: true,
    });
  }
  S.savePersonal(personal.store, personal.revision, personal.libraryId);
  await reload();
  await click("搜索本地资料");
  await fill('[aria-label="全文搜索"]', "翻页阅读");
  await until(
    "105 local matches render only 50 rows",
    "document.querySelectorAll('.search-result').length===50 && document.querySelector('.search-dialog [role=status]').textContent.includes('105')",
  );
  const anchor = await js(
    "document.querySelector('.search-result:last-child').dataset.searchResult",
  );
  await click("下一页");
  await until(
    "next page focuses its first result",
    "document.activeElement === document.querySelector('.search-result') && document.querySelector('.search-dialog .dialog-actions').textContent.includes('2 / 3')",
  );
  const title = await js(
    "document.querySelector('.search-result strong').textContent",
  );
  await click("上一页");
  await until(
    "previous page restores its ordered results",
    `document.querySelector('.search-result:last-child')?.dataset.searchResult===${JSON.stringify(anchor)}`,
  );
  await js("document.querySelector('.search-result:last-child').click()");
  await wait(120);
  await click("下一条记录");
  await check(
    "continuous reading crosses page 50 to 51",
    `document.querySelector('.record-title')?.textContent===${JSON.stringify(title)}`,
  );
  await until(
    "the split list follows the current record onto page two without taking focus",
    `document.querySelector('.search-pane .dialog-actions')?.textContent.includes('2 / 3') && document.querySelector('.search-result[aria-current] strong')?.textContent===${JSON.stringify(title)} && document.activeElement.matches('.detail-drawer')`,
  );
  await click("下一页");
  await until(
    "browsing a different page in the split list does not replace the open record",
    `document.querySelector('.search-pane .dialog-actions')?.textContent.includes('3 / 3')&&document.activeElement===document.querySelector('.search-result')&&document.querySelector('.record-title').textContent===${JSON.stringify(title)}`,
  );
  await click("下一条记录");
  await until(
    "continuing in the reader resumes following it on page two",
    "document.querySelector('.search-pane .dialog-actions')?.textContent.includes('2 / 3')&&document.querySelector('.search-result[aria-current] strong')?.textContent===document.querySelector('.record-title').textContent",
  );
  await click("关闭详情");
  await until(
    "closing detail restores the original result and keyboard focus",
    `document.activeElement.dataset.searchResult===${JSON.stringify(anchor)}`,
  );
  await click("关闭搜索");
  const bytes = (dir) => fs.readFileSync(path.join(dir, "personal.json"));
  const original = bytes(first);
  let secondOriginal;
  fs.mkdirSync(second);
  await click("回望");
  await click("写本期回望");
  const draft = "仅在旧库编辑器中的隔离草稿";
  const exercise = async (selector, target, save, label) => {
    await fill(selector, draft);
    S.selectLibrary(target);
    secondOriginal ??= bytes(second);
    await until(
      label + " detects an external library switch",
      "!!document.querySelector('.library-error')",
    );
    const intact = `document.querySelector(${JSON.stringify(selector)})?.value===${JSON.stringify(draft)}`;
    await check(label + " keeps the editable draft visible", intact);
    await click(save);
    await check(label + " keeps the draft after a blocked save", intact);
    await click("工作台");
    await check(
      label + " guards unsaved navigation",
      "!!document.querySelector('[aria-labelledby=guard-title]')",
    );
    await click("放弃修改");
    await click("今日");
    await click("重新读取");
    await until(
      label + " reloads only after explicit discard",
      "!document.querySelector('.library-error')",
    );
    assert.deepEqual(bytes(second), secondOriginal);
    assert.deepEqual(bytes(first), original);
    report.checks.push(label + " leaves both authorities unchanged");
  };
  await exercise(".period-review-panel textarea", second, "保存回望", "review");
  await click("搜索本地资料");
  await check(
    "new library does not inherit the old search query or results",
    "document.querySelector('[aria-label=全文搜索]').value==='' && !document.querySelector('.search-result')",
  );
  await click("关闭搜索");
  await click("写下心得或下一步");
  await exercise('[aria-label="每日心得"]', first, "保存", "daily note");
  await click("项目");
  await click("添加项目下一步");
  await exercise(
    ".continuation-panel textarea",
    second,
    "保存下一步",
    "project continuation",
  );
  await click("日历");
  if (
    !(await js(
      "!!document.querySelector('.calendar-day.future:not(:disabled)')",
    ))
  )
    await click("下一月");
  await js(
    "document.querySelector('.calendar-day.future:not(:disabled)').click()",
  );
  await wait(120);
  await click("写下规划");
  await exercise('[aria-label="未来规划"]', first, "保存规划", "calendar plan");
  assert.equal(S.personal().libraryId, personal.libraryId);
  await click("设置");
  await js(`(()=>{
    document.querySelector('.connection-settings > .settings-advanced').open = true;
    [...document.querySelectorAll('.settings-advanced > details')].find(e=>e.querySelector('summary')?.textContent==='工作目录名称').open=true;
  })()`);
  await until(
    "directory aliases are available",
    "!!document.querySelector('.workspace-mapping input')",
  );
  await fill(".workspace-mapping input", draft);
  const preferences = () =>
    [first, second].map((dir) =>
      S.read(path.join(dir, "preferences.json"), null),
    );
  const before = preferences();
  S.selectLibrary(second);
  await until(
    "a library switch retains the editable alias and blocks saving it",
    `document.querySelector('.workspace-mapping input')?.value===${JSON.stringify(draft)} && !![...document.querySelectorAll('button')].find(b=>b.textContent==='保存名称'&&b.disabled)`,
  );
  await click("工作台");
  await click("保存并离开");
  await check(
    "the failed save does not dismiss the old alias",
    `document.querySelector('.workspace-mapping input')?.value===${JSON.stringify(draft)}`,
  );
  await click("工作台");
  await click("放弃修改");
  await click("设置");
  await until(
    "clean settings show the library warning instead of offering to reconnect",
    "!!document.querySelector('.library-error') && !document.querySelector('.connection-settings')",
  );
  await click("重新读取");
  // Switching back restores the destination's own last page (the calendar).
  await until(
    "explicit reload restores the new library's saved calendar view",
    "!!document.querySelector('.calendar-layout') && !document.querySelector('.library-error')",
  );
  await check(
    "the new workspace receives the switch confirmation without the old workspace's actions",
    "document.querySelector('.toast')?.innerText.includes('已重新读取当前资料库') && !document.querySelector('.toast')?.innerText.includes('撤销')",
  );
  await click("设置");
  await check(
    "settings recover in the new library",
    "!!document.querySelector('.connection-settings') && !document.querySelector('.library-error')",
  );
  assert.deepEqual(preferences(), before);
  assert.deepEqual(bytes(first), original);
  assert.deepEqual(bytes(second), secondOriginal);
  report.checks.push(
    "switching libraries preserves both sets of preferences and personal records",
  );
};
