import test from "node:test";
import assert from "node:assert/strict";
import {
  buildWorkContext,
  displacedBy,
  visibleRecords,
  workGroups,
} from "../src/model.ts";
import {
  retrospectiveDays,
  filterRetrospectiveDays,
  sliceRetrospectiveDays,
} from "../src/retrospective.ts";
import {
  dayRecordsText,
  periodRecordsText,
  reviewText,
} from "../src/review-text.ts";

const record = (id, extra = {}) => ({
  id,
  project: "p",
  date: "2026-10-13",
  title: id,
  change: id,
  next: "",
  kind: "发现",
  manual: true,
  ...extra,
});
const store = (records) => ({
  version: 1,
  projects: [{ id: "p", name: "合成项目", subject: "", status: "", next: "" }],
  records,
  notes: {},
});

test("prepared grouping preserves corrections, self/source identity, removed authors, and invalidated summaries", () => {
  const state = store([
    record("a", {
      manual: false,
      sourceIds: ["source-a"],
      work: { title: "一项工作", summary: "旧摘要", sources: ["source-a"] },
    }),
    record("b", {
      removed: true,
      relations: [{ type: "negates", target: "source-a" }],
    }),
    record("c", {
      progressHidden: true,
      relations: [{ type: "supersedes", target: "a" }],
    }),
    record("self", {
      sourceIds: ["source-self"],
      relations: [{ type: "negates", target: "source-self" }],
    }),
    record("draft", {
      supersededDraftBy: "a",
      relations: [{ type: "negates", target: "self" }],
    }),
    record("supplement", {
      relations: [{ type: "supplements", target: "self" }],
    }),
  ]);
  const snapshot = JSON.stringify(state);
  const prepared = buildWorkContext(state);
  for (const r of state.records)
    assert.equal(prepared.corrections.get(r), displacedBy(state, r));
  assert.deepEqual(
    workGroups(state, visibleRecords(state), prepared),
    workGroups(state, visibleRecords(state)),
  );
  assert.equal(JSON.stringify(state), snapshot);
  state.records.push(
    record("removed-member", {
      removed: true,
      manual: false,
      work: { title: "一项工作", summary: "旧摘要" },
    }),
  );
  const refreshed = buildWorkContext(state);
  assert.deepEqual(
    workGroups(state, visibleRecords(state), refreshed),
    workGroups(state, visibleRecords(state)),
  );
});

test("pagination never truncates filtering, source groups, full reading sequence or original data", () => {
  const state = store(
    Array.from({ length: 450 }, (_, i) =>
      record("r" + i, { date: i < 240 ? "2026-10-12" : "2026-10-13" }),
    ),
  );
  const before = JSON.stringify(state);
  const days = retrospectiveDays(state, "2026-10-01", "2026-10-31", "", "", "");
  const ids = (days) =>
    days.flatMap((d) =>
      d.projects.flatMap((p) =>
        p.works.flatMap((w) => w.records.map((r) => r.id)),
      ),
    );
  assert.equal(ids(sliceRetrospectiveDays(days, 200)).length, 200);
  assert.equal(ids(sliceRetrospectiveDays(days, 400)).length, 400);
  assert.equal(ids(days).length, 450);
  const range = { period: "月", start: "2026-10-01", end: "2026-10-31" };
  const context = buildWorkContext(state);
  const whole = periodRecordsText(state, context, ids(days), range, false);
  assert.equal(whole.split("• ").length - 1, 450);
  assert.match(whole, /r449/);
  const found = filterRetrospectiveDays(days, "", "", "r449");
  const filtered = periodRecordsText(state, context, ids(found), range, true);
  assert.match(filtered, /筛选记录[\s\S]*r449/);
  assert.doesNotMatch(filtered, /r448/);
  assert.deepEqual(ids(found), ["r449"]);
  assert.deepEqual(ids(filterRetrospectiveDays(days, "p", "2026-10", "r449")), [
    "r449",
  ]);
  assert.equal(JSON.stringify(state), before);
});

test("回望复制只取可读的现行记录，核对来源否定、替代、日期移动和同名项目，不带出私有信息", () => {
  const state = store([
    record("v", {
      title: "核对导入",
      kind: "未验证实现",
      evidence: "证据原文",
      attachments: [{ name: "附件文件" }],
      change: "仅实现导入",
      next: "旧下一步",
    }),
    record("suggestion", {
      project: "q",
      title: "待选建议",
      kind: "未采纳建议",
    }),
    record("old", { title: "旧结论", sourceIds: ["alias"] }),
    record("prior", { title: "过期判断" }),
    record("obsolete", { supersededDraftBy: "v" }),
    record("hidden", {
      progressHidden: true,
      relations: [{ type: "negates", target: "alias" }],
    }),
    record("removed", {
      removed: true,
      relations: [{ type: "supersedes", target: "prior" }],
    }),
    record("moved", { date: "2026-12-10", title: "调整日期后的新标题" }),
  ]);
  state.projects[0].workspace = "PRIVATE_DIRECTORY";
  state.projects.push({
    ...state.projects[0],
    id: "q",
    workspace: "PRIVATE_FOLDER",
  });
  const context = buildWorkContext(state);
  const review = {
    period: "月",
    start: "2026-10-01",
    end: "2026-10-31",
    text: "本月手写正文",
    references: state.records.map((r) => ({
      recordId: r.id,
      title: "原始摘取标题",
      date: "2026-10-11",
    })),
  };
  const before = JSON.stringify(state);
  const citations = reviewText(state, context, review);
  const text = periodRecordsText(
    state,
    context,
    state.records.map((r) => r.id),
    review,
    false,
  );
  const day = dayRecordsText(
    state,
    context,
    state.records.map((r) => r.id),
    "2026-10-13",
  );
  assert.doesNotMatch(day, /新标题|手写正文/);
  assert.equal(
    dayRecordsText(state, context, ["v"], "2026-10-13"),
    "2026-10-13　合成项目（1）\n• 【未验证实现】核对导入\n仅实现导入",
  );
  for (const result of [text, citations, day]) {
    assert.doesNotMatch(
      result,
      /PRIVATE|原始摘取|旧结论|过期判断|obsolete|hidden|removed|旧下一步|证据原文|附件文件/,
    );
    assert.match(result, /【未验证实现】核对导入/);
    assert.match(result, /【未采纳建议】待选建议/);
    assert.match(result, /合成项目（1）/);
    assert.match(result, /合成项目（2）/);
    assert.match(result, /1 条已被否定，1 条已被替代/);
  }
  assert.match(citations, /本月手写正文[\s\S]*2026-12-10.*调整日期后的新标题/);
  assert.doesNotMatch(citations, /仅实现导入/);
  assert.doesNotMatch(text, /本月手写正文|新标题/);
  assert.match(text, /仅实现导入/);
  assert.equal(JSON.stringify(state), before);
});
