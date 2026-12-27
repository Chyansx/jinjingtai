const path = require("node:path");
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
  shot,
}) => {
  assert(S.HOME.includes("renderer-boundaries-"));
  assert(path.resolve(S.library()).startsWith(path.resolve(S.HOME) + path.sep));
  const original = S.personal().store;
  const preferences = require("../integration/preferences.cjs");
  const id = S.personal().libraryId;
  const savedEffort = () =>
    js(
      `window.jinjingtai.call('preferences',${JSON.stringify(S.personal().libraryId)}).organizerEffort`,
    );
  const jobs = S.list("jobs");
  const baseline = process.env.JINJINGTAI_QA_HIERARCHY_BASELINE === "1";
  const reload = async () => {
    await new Promise((resolve) => {
      win.webContents.once("did-finish-load", resolve);
      win.webContents.reload();
    });
    await wait(550);
  };
  const expand = async (selector) => {
    assert(
      await js(
        `(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return false;e.querySelector('summary').click();return true})()`,
      ),
    );
    await wait(100);
  };
  const select = async (label, value) => {
    await js(
      `(()=>{const e=document.querySelector('[aria-label="'+${JSON.stringify(label)}+'"]');if(!e||!e.checkVisibility())throw Error('Control not visible');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}))})()`,
    );
    await wait(90);
  };
  const rawStatus = S.status;
  const reader = require("./status-reader.cjs");
  const originalRead = reader.read;
  if (!baseline)
    reader.read = async () => ({ status: S.status(), signature: "fixture" });
  let mode = "normal";
  if (!baseline)
    S.status = () => {
      const value = rawStatus();
      value.sourceHealth = { available: true };
      value.errors = value.errors.filter((e) => e.at);
      if (mode === "error")
        value.sourceHealth = {
          available: false,
          error: "SOURCE_ADAPTER_UNAVAILABLE",
        };
      if (mode === "metadata") {
        value.errors = [];
        value.metadataHealth = {
          ...value.metadataHealth,
          errors: [{ folder: "stages", file: "qa-metadata.json" }],
        };
      }
      if (mode === "blocked")
        value.jobs.push({
          id: "qa-unsaved",
          date: S.day(),
          state: "complete",
          applied: false,
          saveBlocked: true,
        });
      if (mode === "first") {
        value.stages = [];
        value.turns = [];
      }
      return value;
    };
  try {
    win.setContentSize(1180, 850);
    if (!baseline) await reload();
    await click("工作台");
    await shot("today");
    if (!baseline) {
      await check(
        "ordinary record headings keep prose without status badges",
        "!document.querySelector('.work-result-caption')&&!document.querySelector('.work-status')&&!!document.querySelector('.work-result .outcome-summary')",
      );
      await js(
        "document.querySelector('[data-record-id=redesign-current]').click()",
      );
      await wait(100);
      await check(
        "record detail explains unverified implementation without changing its stored kind",
        "!document.querySelector('.record-status-explanation')&&document.querySelector('.detail-meta .kind').textContent.trim()==='实际效果尚未验证'",
      );
      await click("关闭详情");
    }
    await click("设置");
    await shot("connection");
    if (!baseline) {
      await check(
        "normal settings put state and common choices before advanced tools",
        "document.querySelectorAll('.connection-settings > .settings-group').length===2&&document.querySelector('.common-settings [aria-label=整理模型]').checkVisibility()&&!document.querySelector('.settings-advanced').open&&!document.querySelector('[aria-label=推理强度]').checkVisibility()&&!document.querySelector('.connection-wizard').checkVisibility()",
      );
      await select("整理模型", "gpt-6-luna");
      await expand(".connection-settings > .settings-advanced");
      await js(
        "document.querySelector('.settings-advanced').scrollIntoView({block:'start'})",
      );
      await wait(120);
      await shot("advanced");
      await check(
        "advanced entries have consistent full-row disclosure targets",
        "[...document.querySelectorAll('.settings-advanced > details > summary')].every(e=>e.getBoundingClientRect().height>=44)&&!document.querySelector('[aria-label=推理强度]').checkVisibility()",
      );
      for (const selector of [
        ".organizer-history",
        ".connection-wizard",
        ".connection-diagnostics",
      ]) {
        await expand(selector);
        await js(
          `document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'start'})`,
        );
        await wait(120);
        await shot("advanced-" + selector.slice(1));
        await expand(selector);
      }
      await expand(".organizer-options");
      await select("推理强度", "none");
      assert.equal(await savedEffort(), "none");
      await select("整理模型", "gpt-6.1-sol");
      assert.equal(await savedEffort(), "medium");
      report.checks.push(
        "model and advanced effort still save with compatible values",
      );
      await js(
        "[...document.querySelectorAll('.settings-advanced > details')].find(e=>e.querySelector('summary')?.textContent==='工作目录名称').open=true",
      );
      await wait(180);
      await fill(".workspace-mapping input", "层级验收项目");
      await click("阅读");
      await check(
        "directory-name edits retain the navigation guard",
        "!!document.querySelector('[aria-labelledby=guard-title]')",
      );
      await click("继续编辑");
      await check(
        "returning to directory edit keeps input",
        "document.querySelector('.workspace-mapping input').value==='层级验收项目'",
      );
      const previous = preferences.readSettings(id);
      const concurrent = preferences.save(
        { ...previous, fontSize: 15 },
        id,
        previous,
      );
      await click("保存名称");
      await check(
        "a concurrent change keeps the alias draft and gives a settings-only reload",
        "document.querySelector('.workspace-mapping input').value==='层级验收项目' && document.querySelector('.settings-alert')?.innerText.includes('已在别处更新')",
      );
      assert.deepEqual(preferences.readSettings(id), concurrent);
      await click("重新读取设置");
      await check(
        "reloading settings keeps the input and updates the reading size",
        "document.querySelector('.workspace-mapping input').value==='层级验收项目' && getComputedStyle(document.querySelector('.workbench')).getPropertyValue('--reading-font').trim()==='15px'",
      );
      await click("保存名称");
      const saved = preferences.readSettings(id);
      assert.equal(saved.fontSize, 15);
      assert.equal(
        Object.values(saved.workspaceNames).filter((v) => v === "层级验收项目")
          .length,
        1,
      );
      assert(
        Object.keys(saved.workspaceNames).length <=
          Object.keys(previous.workspaceNames).length + 1,
      );
      await js(
        "document.querySelector('.settings-footer').scrollIntoView({block:'end'})",
      );
      await wait(80);
      await check(
        "settings sections remain reachable after scrolling to the bottom",
        "document.querySelector('.settings-tabs').getBoundingClientRect().top>=0",
      );
      await click("资料与备份");
    } else await click("资料与备份");
    await shot("library");
    if (!baseline) {
      await check(
        "backup and save location stay visible while recovery stays secondary",
        "[...document.querySelectorAll('button')].find(e=>e.textContent==='创建备份').checkVisibility()&&!document.querySelector('.settings-advanced').open&&!document.querySelector('.library-restore').checkVisibility()",
      );
      await expand(".settings-advanced");
      await expand(".library-restore");
      await check(
        "restore instructions remain reachable",
        "document.querySelector('.library-restore ol').checkVisibility()",
      );
    }
    await click("阅读");
    await shot("reading");
    if (!baseline) {
      const start = await js(
        "document.querySelector('.settings-header').getBoundingClientRect().top",
      );
      await js(
        `document.querySelector('.font-sizes input[value="17"]').click()`,
      );
      await wait(90);
      await check(
        "the selected reading size reflects the saved preference",
        `document.querySelector('.font-sizes input:checked')?.value==='17'`,
      );
      assert.equal(preferences.readSettings(id).fontSize, 17);
      await check(
        "a save receipt does not move the reading pane and the preview updates immediately",
        `document.querySelector('.save-receipt')?.textContent.includes('设置已保存') && document.querySelector('.settings-header').getBoundingClientRect().top===${start} && getComputedStyle(document.querySelector('.reading-preview-row p')).fontSize==='17px'`,
      );
      await js(
        "document.querySelector('[role=tab][aria-selected=true]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}))",
      );
      await wait(100);
      await check(
        "keyboard navigation selects and focuses the previous settings section",
        "document.activeElement.textContent==='资料与备份' && document.activeElement.getAttribute('aria-selected')==='true'",
      );
      for (const page of ["Codex连接", "资料与备份", "阅读"]) {
        win.setContentSize(1024, 720);
        await click(page);
        await check(
          "small window stays usable: " + page,
          "document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.settings-tabs').checkVisibility()",
        );
        if (page === "Codex连接")
          await check(
            "common model choice is in the first small viewport",
            "document.querySelector('.common-settings [aria-label=整理模型]').getBoundingClientRect().bottom<innerHeight",
          );
        await shot(
          "small-" +
            { Codex连接: "connection", 资料与备份: "library", 阅读: "reading" }[
              page
            ],
        );
        if (page === "Codex连接") {
          await expand(".connection-settings > .settings-advanced");
          await expand(".organizer-history");
          await js(
            "document.querySelector('.organizer-history').scrollIntoView({block:'start'})",
          );
          await wait(120);
          await check(
            "advanced history fits a small viewport with compact date filtering",
            "document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.organizer-history').scrollWidth<=document.querySelector('.organizer-history').clientWidth&&document.querySelector('.organizer-history-filter select').getBoundingClientRect().width<=200",
          );
          await shot("small-advanced-history");
          await expand(".organizer-history");
          await expand(".connection-settings > .settings-advanced");
        }
      }
      win.setContentSize(1180, 850);
      mode = "error";
      await reload();
      await click("Codex连接");
      await check(
        "current faults remain visible before advanced diagnostics",
        "document.querySelector('.settings-alert').checkVisibility()&&!document.querySelector('.settings-advanced').open",
      );
      await shot("alert");
      await click("查看原因");
      await check(
        "fault action opens and focuses its actual diagnostic destination",
        "document.querySelector('.settings-advanced').open&&document.querySelector('.connection-diagnostics').open&&document.activeElement===document.querySelector('.connection-diagnostics > summary')",
      );
      await check(
        "the source error and recovery button are readable at the destination",
        `(()=>{const row=document.querySelector('.connection-diagnostics > .setting-row'); const rect=row.getBoundingClientRect();return rect.top>=document.querySelector('.settings-header').getBoundingClientRect().bottom && rect.bottom<=innerHeight && row.innerText.includes('检查程序版本和文件权限') && row.innerText.includes('重新检查')})()`,
      );
      await shot("error");
      mode = "metadata";
      await reload();
      await check(
        "metadata-only faults do not misreport an unavailable work source",
        "document.querySelector('.settings-alert').textContent.includes('部分资料文件需要检查')&&!document.querySelector('.settings-alert').textContent.includes('来源暂不可读取')",
      );
      mode = "blocked";
      await reload();
      await check(
        "unsaved organizer output is visible without expanding advanced tools",
        "document.querySelector('.settings-alert').textContent.includes('整理结果尚未保存')&&!document.querySelector('.settings-advanced').open",
      );
      await click("查看未保存结果");
      await check(
        "unsaved result action reaches organizer history",
        "document.querySelector('.settings-advanced').open&&document.querySelector('.organizer-history').open && document.querySelector('[aria-label=整理历史状态]').value==='pending'&&document.querySelectorAll('.organizer-history-entry').length===1 && document.querySelector('.organizer-history-entry').innerText.includes('等待修复记录后保存')",
      );
      mode = "first";
      await reload();
      await check(
        "first connection guide stays visible outside advanced tools",
        "document.querySelector('.connection-summary .connection-wizard').open&&document.querySelector('.connection-wizard').checkVisibility()&&!document.querySelector('.settings-advanced').open",
      );
      await shot("first-connection");
      await click("检查 Codex 环境");
      await wait(180);
      await click("我已完成信任并重启");
      await click("等待新记录");
      await click("阅读");
      await click("Codex连接");
      await check(
        "connection session survives settings sections",
        "document.querySelector('.connection-receipt [role=status]').textContent.includes('等待新记录')",
      );
      assert.deepEqual(S.personal().store, original);
      assert.deepEqual(S.list("jobs"), jobs);
      report.checks.push(
        "reading and settings changes leave record bodies, provenance, validation and organizer tasks unchanged",
      );
    } else
      report.checks.push(
        "baseline captured from previous build without changing personal prose",
      );
    report.simulatedHealthStates = !baseline;
  } finally {
    S.status = rawStatus;
    reader.read = originalRead;
  }
};
