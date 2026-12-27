import test from "node:test";
import assert from "node:assert/strict";
import {
  assignThreadRecord,
  saveThread,
  changeThread,
} from "../src/thread-commands.ts";
import { PersonalValidationError } from "../src/personal-errors.ts";

function fixture() {
  const thread = (id, recordIds) => ({
    id,
    title: id,
    project: "p",
    description: "说明",
    recordIds,
    createdAt: "then",
    updatedAt: "now",
  });
  return {
    version: 1,
    projects: [{ id: "p", name: "项目" }],
    notes: {},
    threads: {
      a: thread("a", ["one", "two"]),
      b: thread("b", ["missing"]),
      c: thread("c", []),
    },
    records: ["one", "two", "free"].map((id) => ({
      id,
      project: "p",
      date: "2026-10-11",
      title: id,
      change: "保留记录",
      kind: "进展",
    })),
  };
}

test("分组批量移动逐条核对原归属，中途另有移动则整次取消，保留其他分组的独立修改", () => {
  const s = fixture();
  const draft = {
    ...s.threads.b,
    original: s.threads.b,
    members: [
      { id: "missing" },
      { id: "one", moveFrom: "a" },
      { id: "two", moveFrom: "a" },
      { id: "free" },
    ],
  };
  const moved = assignThreadRecord(s, "c", { id: "two", moveFrom: "a" });
  assert.throws(() => saveThread(moved, draft), /所属分组已改变/);
  assert.throws(
    () => assignThreadRecord(moved, "b", { id: "two", moveFrom: "a" }),
    /所属分组已改变/,
  );
  assert.deepEqual(moved.threads.a.recordIds, ["one"]);
  assert.deepEqual(moved.threads.c.recordIds, ["two"]);
  const changed = structuredClone(s);
  changed.threads.a.title = "其他窗口的新标题";
  const result = saveThread(changed, draft);
  assert.deepEqual(result.threads.a.recordIds, []);
  assert.equal(result.threads.a.title, "其他窗口的新标题");
  assert.deepEqual(result.threads.b.recordIds, [
    "missing",
    "one",
    "two",
    "free",
  ]);
  assert.deepEqual(result.records, s.records);
  assert.deepEqual(s.threads.a.recordIds, ["one", "two"]);
});

test("新增成员只接受当前可读同项目记录，已有缺失引用可以保留或解除", () => {
  for (const change of [
    { progressHidden: true },
    { removed: true },
    { supersededDraftBy: "new" },
    { project: "other" },
    { kind: "未采纳建议" },
  ]) {
    const s = fixture();
    Object.assign(s.records[2], change);
    assert.throws(
      () => assignThreadRecord(s, "b", { id: "free", allowHistorical: true }),
      PersonalValidationError,
    );
    const unlink = saveThread(s, {
      ...s.threads.b,
      original: s.threads.b,
      members: [],
    });
    assert.deepEqual(unlink.threads.b.recordIds, []);
    assert.equal(unlink.records, s.records);
  }
});

test("迟到的归档、删除及编辑不覆盖确认后已修改的分组", () => {
  const s = fixture();
  const old = s.threads.a;
  const updated = assignThreadRecord(s, "a", { id: "free" });
  for (const action of ["archive", "delete"])
    assert.throws(() => changeThread(updated, old, action), /已在别处更新/);
  const archived = changeThread(s, old, "archive");
  assert.throws(
    () => assignThreadRecord(archived, "a", { id: "free" }),
    /未归档/,
  );
  assert.throws(
    () => saveThread(archived, { ...old, original: old, members: [] }),
    /已在别处更新/,
  );
  assert.deepEqual(archived.threads.a.recordIds, old.recordIds);
  assert.equal(archived.records, s.records);
});
