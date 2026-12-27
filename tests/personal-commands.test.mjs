import test from "node:test";
import assert from "node:assert/strict";
import {
  saveDayNote,
  savePlanningDraft,
  saveProjectName,
  savePeriodReview,
  continuationBaseline,
  saveContinuation,
} from "../src/personal-commands.ts";
import { createPlanningDraft } from "../src/planning-draft.ts";

const date = "2026-11-03";
const original = { lesson: "初稿", tomorrow: "整理照片" };
const fixture = () => ({
  version: 1,
  notes: { [date]: original },
  projects: [{ id: "p", name: "旧名", next: "旧版下一步", status: "未验证" }],
  records: [
    {
      id: "r",
      date,
      title: "记录",
      project: "p",
      change: "正文",
      next: "下一步",
      kind: "发现",
    },
  ],
});

test("心得只更新改过的栏，保留同日独立编辑、旧元数据和其他日期", () => {
  const draft = { date, original, ...original, lesson: "写完的心得" };
  const store = fixture();
  store.notes[date] = {
    ...original,
    tomorrow: "外部新行动",
    confirmed: original,
  };
  store.notes["2026-11-04"] = { lesson: "跨日后", tomorrow: "" };
  const saved = saveDayNote(store, draft);
  assert.deepEqual(saved.notes[date], {
    ...store.notes[date],
    lesson: draft.lesson,
    reviewed: true,
  });
  assert.equal(saved.notes["2026-11-04"], store.notes["2026-11-04"]);
  assert.throws(
    () => saveDayNote(saved, { ...draft, lesson: "迟到的覆盖" }),
    /心得已在别处更新/,
  );
  assert.equal(store.notes[date].lesson, "初稿");
});

test("跨日清空规划、项目重命名和第一次编辑旧下一步都要核对各自的起始内容", () => {
  const store = fixture();
  const plan = createPlanningDraft(date, "2026-11-02", "行程");
  store.plans = { [date]: "行程" };
  const cleared = savePlanningDraft(store, { ...plan, text: " " });
  assert.deepEqual(cleared.plans, {});
  assert.throws(() => savePlanningDraft(cleared, plan), /规划已在别处更新/);
  const name = { id: "p", name: "新名", original: "旧名" };
  const renamed = saveProjectName(store, name, "p");
  assert.throws(
    () => saveProjectName(renamed, name, "p"),
    /项目名称已在别处更新/,
  );
  assert.throws(
    () => saveProjectName({ ...store, projects: [] }, name, "p"),
    /项目名称/,
  );
  const baseline = continuationBaseline(store, "p");
  const command = { mode: "manual", text: "自写下一步" };
  const next = saveContinuation(renamed, "p", command, baseline);
  assert.equal(next.projects[0].name, "新名");
  assert.equal(next.continuations.p.text, command.text);
  assert.throws(
    () => saveContinuation(next, "p", command, baseline),
    /下一步已在别处更新/,
  );
});

test("新引用须仍属本期且可读，原引用即使改期或撤回也保留摘录", () => {
  const store = fixture();
  const draft = {
    period: "月",
    start: "2026-11-01",
    end: "2026-11-30",
    text: "回望",
    references: [{ recordId: "r", date, title: "记录" }],
  };
  const saved = savePeriodReview(store, draft, undefined);
  const previous = saved.periodReviews["月:2026-11-01"];
  for (const change of [
    { date: "2026-10-30" },
    { title: "修订" },
    { removed: true },
    { progressHidden: true },
  ]) {
    const records = [{ ...store.records[0], ...change }];
    assert.throws(
      () => savePeriodReview({ ...store, records }, draft, undefined),
      /新增引用/,
    );
    const retained = savePeriodReview(
      { ...saved, records },
      { ...draft, text: "补写" },
      structuredClone(previous),
    );
    assert.deepEqual(
      retained.periodReviews["月:2026-11-01"].references,
      draft.references,
    );
  }
});
