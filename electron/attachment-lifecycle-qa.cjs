const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

exports.run = async ({ S, report, check, click, fill, until, wait }) => {
  report.tier =
    "production Electron renderer/preload/IPC, isolated libraries, simulated file picker, no model";
  const { dialog } = require("electron");
  const originalPicker = dialog.showOpenDialog;
  const library = S.library();
  const files = ["normal", "late-edit", "late-library"].map((name) => {
    const file = path.join(S.HOME, name + ".txt");
    fs.writeFileSync(file, "Synthetic " + name);
    return file;
  });
  let resolvePicker;
  try {
    await click("编辑心得");
    await fill('textarea[aria-label="每日心得"]', "组件拆分后的回顾正文");
    await click("保存");
    assert.equal(
      S.personal().store.notes[S.day()].lesson,
      "组件拆分后的回顾正文",
    );
    report.checks.push("extracted note component saves through production IPC");
    await click("补充详情");
    await fill('textarea[aria-label="记录标题"]', "隔离附件验收");
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [files[0]],
    });
    await click("添加图片或附件");
    await check(
      "normal attachment belongs to the current editor",
      `document.querySelector('.detail-drawer').textContent.includes('normal.txt')`,
    );
    await click("保存补记");
    const saved = S.personal().store.records.find(
      (record) => record.title === "隔离附件验收",
    );
    assert.equal(saved.attachments.length, 1);
    assert.equal(
      fs.readFileSync(
        path.join(library, "attachments", saved.attachments[0].id),
        "utf8",
      ),
      "Synthetic normal",
    );
    const beforeFiles = fs.readdirSync(path.join(library, "attachments"));
    assert.deepEqual(beforeFiles, [saved.attachments[0].id]);
    await click("编辑记录");
    dialog.showOpenDialog = () =>
      new Promise((resolve) => {
        resolvePicker = resolve;
      });
    await click("添加图片或附件");
    assert(resolvePicker);
    await click("保存修改");
    await click("编辑记录");
    resolvePicker({ canceled: false, filePaths: [files[1]] });
    resolvePicker = null;
    await wait(200);
    await check(
      "same record reopened in a new edit session rejects late picker result",
      `!document.querySelector('.detail-drawer').textContent.includes('late-edit.txt')`,
    );
    assert.deepEqual(
      fs.readdirSync(path.join(library, "attachments")),
      beforeFiles,
    );
    report.checks.push(
      "closing the original editor also prevents an unreferenced disk copy",
    );
    await click("添加图片或附件");
    assert(resolvePicker);
    const target = path.join(S.HOME, "library-b");
    fs.mkdirSync(target);
    S.selectLibrary(target);
    const before = fs.readFileSync(path.join(target, "personal.json"));
    resolvePicker({ canceled: false, filePaths: [files[2]] });
    resolvePicker = null;
    await until(
      "error explains the cancelled attachment after a library switch",
      "document.body.textContent.includes('附件未添加')",
    );
    assert(!fs.existsSync(path.join(target, "attachments")));
    assert.deepEqual(
      fs.readdirSync(path.join(library, "attachments")),
      beforeFiles,
    );
    assert(fs.readFileSync(path.join(target, "personal.json")).equals(before));
    await check(
      "library switch rejects attachment without discarding editor text",
      `document.querySelector('textarea[aria-label="记录标题"]').value==='隔离附件验收'&&!document.querySelector('.detail-drawer').textContent.includes('late-library.txt')&&document.body.textContent.includes('附件未添加')`,
    );
    report.checks.push(
      "both libraries receive no late cross-library attachment; new authority unchanged",
    );
  } finally {
    resolvePicker?.({ canceled: true, filePaths: [] });
    dialog.showOpenDialog = originalPicker;
  }
};
