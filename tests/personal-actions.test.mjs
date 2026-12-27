import test from "node:test";
import assert from "node:assert/strict";
import { createPersonalActions } from "../src/personal-actions.ts";

test("恢复从最新资料生成变更，保留后来新增的记录；写入失败不通知成功", () => {
  let store = {
    records: [{ id: "a", date: "2026-10-11", removed: true }],
    projects: [],
  };
  const notifications = [];
  let writable = true;
  const actions = createPersonalActions({
    read: () => store,
    commit(next) {
      if (!writable) return false;
      store = next;
      return true;
    },
    notify: (text) => notifications.push(text),
    safely: (action) => action(),
  });
  store = {
    ...store,
    records: [
      ...store.records,
      { id: "new", date: "2026-10-11" },
      {
        id: "old",
        date: "2026-10-11",
        removed: true,
        supersededDraftBy: "new",
      },
      { id: "hidden", date: "2026-10-11", removed: true, progressHidden: true },
    ],
  };
  writable = false;
  assert.equal(actions.restoreRecord("a"), false);
  assert.equal(store.records[0].removed, true);
  assert.equal(notifications.length, 0);
  writable = true;
  assert(actions.restoreDay("2026-10-11"));
  assert.equal(store.records[0].removed, false);
  assert.deepEqual(store.records[1], { id: "new", date: "2026-10-11" });
  assert.equal(store.records[2].removed, true);
  assert.equal(store.records[3].removed, true);
  assert.deepEqual(notifications, ["本日移除的记录已恢复"]);
  assert.equal(actions.restoreRecord("old"), false);
  assert.equal(actions.restoreRecord("hidden"), false);
  assert.equal(actions.restoreDay("2026-10-11"), false);
  assert.equal(actions.restoreRecord("missing"), false);
  assert(notifications.at(-1).includes("重新核对"));
});
test("移除绑定正在阅读的快照，撤销不能恢复被隐藏或归并的内容", () => {
  const record = { id: "a", title: "先前的标题" };
  const changed = { ...record, title: "更新后的标题" };
  let store = { records: [changed] };
  const writes = [];
  const actions = createPersonalActions({
    read: () => store,
    commit(next) {
      writes.push(next);
      store = next;
      return true;
    },
    notify() {},
    safely: (action) => action(),
  });
  assert.equal(actions.remove(record), false);
  assert(actions.remove(changed));
  const removed = store.records[0];
  assert(removed.removed);
  for (const patch of [{ progressHidden: true }, { supersededDraftBy: "b" }]) {
    store = { records: [{ ...removed, ...patch }] };
    assert.equal(actions.restoreRecord("a"), false);
    assert.equal(actions.remove(store.records[0]), false);
  }
  assert.equal(writes.length, 1);
  store = { records: [removed, { id: "new" }] };
  assert(actions.restoreRecord("a"));
  assert.deepEqual(store.records, [
    { ...changed, removed: false },
    { id: "new" },
  ]);
});
test("归档先经过未保存输入保护，真正执行时使用最新项目状态", () => {
  let pending,
    writes = 0;
  let store = { records: [], projects: [{ id: "p", archived: false }] };
  const actions = createPersonalActions({
    read: () => store,
    commit(next) {
      writes++;
      store = next;
      return true;
    },
    notify() {},
    safely: (action) => {
      pending = action;
    },
  });
  actions.toggleProjectArchive("p");
  assert.equal(writes, 0);
  store = { ...store, projects: [{ id: "p", archived: true }, { id: "new" }] };
  pending();
  assert.equal(writes, 1);
  assert.equal(store.projects[0].archived, false);
  assert.equal(store.projects[1].id, "new");
});
