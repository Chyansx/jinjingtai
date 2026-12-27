const assert = require("node:assert/strict");
const path = require("node:path");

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
  waitFor,
}) => {
  assert(S.HOME.includes("renderer-boundaries-"));
  assert(path.resolve(S.library()).startsWith(path.resolve(S.HOME) + path.sep));
  const baseline = process.env.JINJINGTAI_QA_SIMPLICITY_BASELINE === "1";
  const original = S.personal().store;
  const jobs = S.list("jobs");
  const key = "月:" + S.day().slice(0, 7) + "-01";
  const summary = async (selector) => {
    assert(
      await js(
        `(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return false;e.click();return true})()`,
      ),
      selector,
    );
    await wait(100);
  };
  const noOverflow = () =>
    check(
      "no horizontal overflow at " + win.getContentSize().join("x"),
      "document.documentElement.scrollWidth<=innerWidth",
    );
  win.setContentSize(1180, 850);
  await click("工作台");
  await shot("today");
  if (!baseline) {
    await check(
      "ordinary lists and daily notes avoid repeated status and headings",
      "!document.querySelector('.work-status')&&!document.querySelector('.notes-toolbar > span')",
    );
    await check(
      "organizing remains finished while later sources remain available",
      "document.querySelector('.day-overview').textContent.includes('本日已整理')&&document.querySelector('.day-overview').textContent.includes('整理后新增')&&!document.querySelector('.day-organization-info').open&&!document.querySelector('.badge')",
    );
    await check(
      "old additions are optional without a pending-day badge",
      "document.querySelector('.backlog-panel > summary').textContent==='其他日期的记录'&&!!document.querySelector('.backlog-panel .organized-additions')",
    );
    await js(
      `(()=>{const link=document.querySelector('[data-reading-link="connection"]');link.focus();link.click()})()`,
    );
    await until(
      "a source warning opens the current connection without opening old diagnostics",
      "document.activeElement.matches('.connection-summary') && !document.querySelector('.connection-diagnostics').open",
    );
    await click("返回工作台");
    await until(
      "back from connection settings restores the workbench action",
      "document.activeElement.matches('.capture-link')",
    );
    await click("整理今天");
    await waitFor(".scope-project-title");
    await check(
      "organize still requires explicit scope and does not start a model",
      "!!document.querySelector('.scope-dialog')&&document.querySelectorAll('.scope-project-title').length>0",
    );
    await shot("scope");
    await click("取消");
    assert.deepEqual(S.list("jobs"), jobs);
    await click("日历");
    await check(
      "calendar stays reachable and organized dates do not regain a pending marker",
      "!!document.querySelector('.calendar-grid')&&!document.querySelector('.calendar-day.is-today .material-dot')",
    );
    await noOverflow();
    await shot("calendar");
  }
  await click("项目");
  await shot("project-empty-options");
  if (!baseline) {
    await check(
      "optional blank project fields do not render empty panels",
      "document.querySelector('.project-body').textContent.includes('添加项目说明')&&document.querySelector('.continuation-panel').classList.contains('personal-panel-empty')&&!document.querySelector('.continuation-panel .personal-panel-text')&&!document.querySelector('.recent-project-changes')",
    );
    await click("添加项目说明");
    await fill(
      '[aria-label="当前情况"]',
      "保存与读取流程已实现，异常边界仍待验证。",
    );
    await click("保存说明");
    await check(
      "project updates show a date without second-level timestamps",
      "!document.querySelector('.overview-updated').textContent.includes(':')",
    );
    await click("添加项目下一步");
    await fill(".continuation-panel textarea", "核对异常退出后的记录。");
    await click("保存下一步");
    await check(
      "handwritten next actions do not repeat their input method",
      "!document.querySelector('.continuation-panel').textContent.includes('手动填写')",
    );
    await click("记录分组");
    await click("新建分组");
    await fill(".thread-panel .person-editor > label input", "保存流程调整");
    await js(
      "[...document.querySelectorAll('.thread-candidate input')].slice(0,2).forEach(e=>e.click())",
    );
    await wait(80);
    await click("保存分组");
    const group = Object.values(S.personal().store.threads).find(
      (t) => t.title === "保存流程调整",
    );
    assert(group && group.recordIds.length === 2);
    await shot("project-group");
    await click("全部记录");
    await check(
      "project information and next action persist",
      "document.querySelector('.project-description').textContent.includes('异常边界仍待验证')&&document.querySelector('.continuation-panel').textContent.includes('核对异常退出')",
    );
    await shot("project");
  }
  await click("回望");
  if (!baseline)
    await check(
      "ordinary save feedback leaves with its page",
      "!document.querySelector('.toast')?.textContent.includes('项目说明已保存')",
    );
  await click("月");
  await shot("review-empty-options");
  if (!baseline) {
    await check(
      "period writing is optional and historical next actions do not imply a task",
      "document.querySelector('.period-review-panel').classList.contains('personal-panel-empty')&&document.querySelector('.review-section h2').textContent==='本期记录'&&document.querySelector('.review-aside').textContent.includes('不代表当前仍需执行')",
    );
    await click("写本期回望");
    await fill(
      ".period-review-panel textarea",
      "本月调整了保存方式，下一阶段需要核对异常边界。",
    );
    await js("document.querySelector('.reference-option input').click()");
    await click("保存回望");
    await check(
      "period prose does not repeat a handwriting caption",
      "!document.querySelector('.period-review-panel').textContent.includes('手写回望')",
    );
    assert.equal(S.personal().store.periodReviews[key].references.length, 1);
    await click("搜索本地资料");
    await check(
      "search filters are available on demand",
      "!document.querySelector('.search-refinements').open",
    );
    await fill('[aria-label="全文搜索"]', "不存在的隔离检索词");
    await wait(350);
    await check(
      "empty search reports one clear result state",
      "document.querySelector('.search-dialog [role=status]').textContent==='没有找到符合条件的内容。'&&!document.querySelector('.search-results').textContent.includes('没有找到')",
    );
    await fill('[aria-label="全文搜索"]', "仅正文定位词");
    await wait(350);
    await check(
      "saved body-only keyword finds its record",
      "document.querySelector('.search-result')?.textContent.includes('核对保存边界')",
    );
    await shot("search");
    await js("document.querySelector('.search-result').click()");
    await wait(120);
    await check(
      "record truth stays visible in a simplified detail",
      "document.querySelector('.detail-drawer .kind').textContent.trim()==='实际效果尚未验证'&&document.querySelector('.record-title').textContent==='核对保存边界'",
    );
    await shot("detail");
    await click("关联记录…");
    await click("保存关联");
    assert.equal(
      S.personal().store.continuations.p.recordId,
      "redesign-current",
    );
    await click("关闭详情");
    await click("关闭搜索");
    await check(
      "closing search returns keyboard focus to its sidebar button",
      "document.activeElement===document.querySelector('.search-launch')",
    );
  }
  await click("设置");
  await shot("settings");
  if (!baseline) {
    await check(
      "historical errors do not force open diagnostics",
      "!document.querySelector('.connection-diagnostics').open&&![...document.querySelectorAll('.connection-settings > .setting-feedback')].some(e=>/来源授权|验证已失效/.test(e.textContent))",
    );
    await summary(".connection-settings > .settings-advanced > summary");
    await summary(".connection-diagnostics > summary");
    await check(
      "historical error details remain grouped and readable",
      "document.querySelector('.connection-diagnostics').textContent.includes('历史异常日志')&&document.querySelector('.connection-diagnostics').textContent.includes('6次')",
    );
    await shot("settings-diagnostics");
    const scroll = await js(`(async()=>{
      const pane=document.querySelector('.reading-pane');
      const key=Object.keys(localStorage).find(key=>key.includes('-location-'));
      const write=Storage.prototype.setItem;
      let writes=0;
      Storage.prototype.setItem=function(k,value){
        if(k===key) writes++;
        return write.call(this,k,value);
      };
      try {
        for(let i=1;i<=25;i++){
          pane.scrollTop=i*4;
          pane.dispatchEvent(new Event('scroll'));
        }
        await new Promise(resolve=>setTimeout(resolve,280));
        const location=JSON.parse(localStorage.getItem(key));
        return {writes,top:pane.scrollTop,saved:Object.entries(location.positions).find(([id])=>id.startsWith('设置:'))?.[1]};
      } finally {
        Storage.prototype.setItem=write;
        pane.scrollTop=0;
      }
    })()`);
    assert(
      scroll.top > 0 && scroll.saved === scroll.top && scroll.writes === 1,
      JSON.stringify(scroll),
    );
    report.checks.push(
      "scrolling persists the final reading position once per burst",
    );
    await summary(".connection-diagnostics > summary");
    await summary(".connection-settings > .settings-advanced > summary");
    await click("阅读");
    await js(`document.querySelector('.font-sizes input[value="17"]').click()`);
    for (const page of ["工作台", "项目", "回望", "设置"]) {
      win.setContentSize(1024, 720);
      await click(page);
      if (page === "工作台") {
        await click("今日");
        await waitFor(".today-header");
      }
      await noOverflow();
      await shot(
        "small-" +
          {
            工作台: "today",
            项目: "project",
            回望: "review",
            设置: "settings",
          }[page],
      );
    }
    await click("项目");
    await click("编辑");
    await fill(".project-overview-editor textarea", "未保存的项目说明");
    const revisionBeforeInput = S.personal().revision;
    await js(`(() => {
      const editor = document.querySelector('.project-overview-editor textarea');
      for(const key of ['Escape','Enter'])
        editor.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key,isComposing:true,ctrlKey:key==='Enter'}));
    })()`);
    await wait(80);
    await check(
      "input method keys leave an in-progress Chinese draft and its editor intact",
      "!document.querySelector('[aria-labelledby=guard-title]')&&document.querySelector('.project-overview-editor textarea')?.value==='未保存的项目说明'",
    );
    assert.equal(S.personal().revision, revisionBeforeInput);
    await click("回望");
    await check(
      "optional editors keep unsaved navigation protection",
      "!!document.querySelector('[aria-labelledby=guard-title]')",
    );
    await click("继续编辑");
    await check(
      "continuing edit preserves input",
      "document.querySelector('.project-overview-editor textarea').value==='未保存的项目说明'",
    );
    await click("回望");
    await click("放弃修改");
    await new Promise((resolve) => {
      win.webContents.once("did-finish-load", resolve);
      win.webContents.reload();
    });
    await wait(650);
    assert.equal(
      S.personal().store.continuations.p.recordId,
      "redesign-current",
    );
    assert.equal(S.personal().store.periodReviews[key].references.length, 1);
    assert.deepEqual(S.personal().store.records, original.records);
    assert.deepEqual(S.personal().store.notes, original.notes);
    assert.deepEqual(S.list("jobs"), jobs);
    report.checks.push(
      "manual fields survive reload; original record bodies, validation states, daily notes and jobs unchanged",
    );
  } else
    report.checks.push(
      "baseline screenshots captured from existing build without personal prose changes",
    );
  report.baseline = baseline;
};
