import test from "node:test";
import assert from "node:assert/strict";
import { historyView, historyState } from "../src/organizer-history.ts";

test("整理历史按真实时间排序，保留旧任务、日期缺失、取消、失败和不同来源的未保存结果", () => {
  const date = "2026-10-05";
  const jobs = [
    { id: "legacy", state: "cancelled", date: "" },
    { id: "pending", state: "complete", date, saveBlocked: true },
    { id: "retry", state: "complete", date: "2026-10-06" },
    {
      id: "later",
      state: "complete",
      date,
      applied: true,
      startedAt: "2026-10-05T03:00:00Z",
      usage: { input_tokens: 25, output_tokens: 2 },
    },
    {
      id: "early",
      state: "failed",
      date,
      startedAt: "2026-10-05T09:00:00+08:00",
      usage: { input_tokens: 3, output_tokens: 1, cached_input_tokens: 2 },
    },
    { id: "now", state: "running", date: "2026-10-07" },
  ];
  const saved = structuredClone(jobs);
  const list = historyView(jobs, date, "all");
  assert.deepEqual(
    list.rows.map((j) => j.id),
    ["later", "early", "pending"],
  );
  assert.equal(list.measured, 2);
  assert.deepEqual(list.usage, {
    input_tokens: 28,
    output_tokens: 3,
    cached_input_tokens: 2,
  });
  assert.deepEqual(
    historyView(jobs, "", "pending").rows.map((j) => j.id),
    ["retry", "pending"],
  );
  assert.deepEqual(historyView(jobs, "", "all").rows.map(historyState), [
    "running",
    "pending",
    "saved",
    "failed",
    "pending",
    "cancelled",
  ]);
  const empty = historyView(jobs, "2026-04-03", "all");
  assert.deepEqual(empty.rows, []);
  assert.ok(empty.dates.includes("2026-04-03"));
  assert.deepEqual(jobs, saved);
});
