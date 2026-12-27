import test from "node:test";
import assert from "node:assert/strict";
import { panelHarness } from "./helpers/panel-harness.mjs";

function snapshot(libraryId, revision, title = libraryId) {
  return {
    libraryId,
    revision,
    storageError: "",
    store: { version: 1, projects: [], records: [{ title }], notes: {} },
  };
}

test("连续写入读取同一批次的最新版本，不混用其他窗口的库或迟到的响应", () => {
  const first = panelHarness("../useLibrarySession.ts", [
    () => snapshot("A", 4),
  ]);
  const second = panelHarness("../useLibrarySession.ts", [
    () => snapshot("B", 9),
  ]);
  const a = first.value;
  const previous = a.read();
  a.publish(snapshot("A", 5, "刚保存的正文"));
  assert.notEqual(a.read(), previous);
  assert.equal(a.read().store.records[0].title, "刚保存的正文");
  a.publish(snapshot("A", a.read().revision + 1, "追加"));
  assert.throws(() => a.publish(previous), /REVISION_CONFLICT/);
  assert.throws(() => a.publish(second.value.read()), /LIBRARY_CHANGED/);
  assert.equal(first.render().revision, 6);
  assert.equal(second.render().revision, 9);
  a.reload(snapshot("B", 1, "新库"));
  assert.throws(() => a.publish(snapshot("A", 7)), /LIBRARY_CHANGED/);
  assert.throws(() => a.publish(snapshot("B", 8)), /LIBRARY_CHANGED/);
  assert.deepEqual(first.render().read(), snapshot("B", 1, "新库"));
  first.unmount();
  second.unmount();
});

test("读取故障时保留最后可读正文，只有重新读取可以解除写保护", () => {
  const view = panelHarness("../useLibrarySession.ts", [
    () => snapshot("A", 3),
  ]);
  const original = view.value.read();
  view.value.setStorageError("LIBRARY_CHANGED");
  assert.throws(() => view.value.publish(snapshot("A", 4)), /LIBRARY_CHANGED/);
  assert.equal(view.render().store, original.store);
  view.value.reload(snapshot("A", 4));
  assert.equal(view.render().storageError, "");
  view.value.publish(snapshot("A", 5));
  assert.equal(view.render().revision, 5);
  view.unmount();
});

test("保存冲突只接收当前库更高版本，不卸载正在编辑的项目，不接受迟到的读取结果", () => {
  const session = panelHarness("../useLibrarySession.ts", [
    () => snapshot("A", 3),
  ]).value;
  const newer = snapshot("A", 4);
  assert.equal(
    session.refreshConflict(() => newer, "p"),
    false,
  );
  assert.equal(
    session.refreshConflict(() => snapshot("A", 2)),
    false,
  );
  assert.throws(
    () => session.refreshConflict(() => snapshot("B", 5)),
    /LIBRARY_CHANGED/,
  );
  assert.equal(session.read().revision, 3);
  newer.store.projects = [{ id: "p" }];
  assert.equal(
    session.refreshConflict(() => newer, "p"),
    true,
  );
  assert.equal(session.read().revision, 4);
  assert.equal(
    session.refreshConflict(() => {
      session.reload(snapshot("B", 1));
      return snapshot("A", 5);
    }),
    false,
  );
  assert.equal(session.read().libraryId, "B");
  assert.equal(
    session.refreshConflict(() => assert.fail("旧会话不得再读取")),
    false,
  );
});
