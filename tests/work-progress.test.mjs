import test from "node:test";
import assert from "node:assert/strict";
import { workProgress } from "../src/work-progress.ts";
import { buildWorkContext, historicalNextByProject } from "../src/model.ts";
const record = (id, extra = {}) => ({
  id,
  date: "2026-10-06",
  project: "p",
  title: id,
  change: "",
  next: "",
  kind: "已验证成果",
  confirmed: true,
  manual: false,
  sourceIds: [id],
  ...extra,
});
const store = (records) => ({ version: 1, projects: [], notes: {}, records });
const group = (records) => ({
  id: "g",
  title: "一件事",
  summary: "保留原有准确小结。",
  records,
});

test("不可读的更正保留否定作用，分组不泄露其标题，可读的多条更正按原序去重", () => {
  const old = record("old", { sourceIds: ["s"], next: "旧行动" });
  const correction = (id, extra = {}) =>
    record(id, {
      date: "2026-10-09",
      relations: [
        { type: "negates", target: "s" },
        { type: "supersedes", target: "old" },
      ],
      ...extra,
    });
  const s = store([
    old,
    correction("removed", { removed: true }),
    correction("hidden", { progressHidden: true }),
    correction("draft", { supersededDraftBy: "later" }),
  ]);
  const original = workProgress(s, group([old]), buildWorkContext(s));
  assert.equal(original.historical, true);
  assert.equal(original.hasCorrections, true);
  assert.deepEqual(original.corrections, []);
  assert.equal(historicalNextByProject(s, "2026-10-08").get("p"), "旧行动");
  assert.equal(historicalNextByProject(s, "2026-10-09").has("p"), false);
  s.records.push(
    correction("first", { next: "先复盘" }),
    correction("later", { next: "再核验" }),
  );
  const result = workProgress(s, group([old]), buildWorkContext(s));
  assert.deepEqual(result, workProgress(s, group([old])));
  assert.deepEqual(
    result.corrections.map((r) => r.id),
    ["first", "later"],
  );
  assert.equal(historicalNextByProject(s, "2026-10-09").get("p"), "再核验");
});

test("组内只有部分记录被更正时保留其余记录，可读更正按来源去重，补充不算更正", () => {
  const old = record("old", { sourceIds: ["alias"], next: "继续旧方案" });
  const proposal = record("proposal", { kind: "未采纳建议" });
  const active = record("active", { kind: "未验证实现", next: "复查实际结果" });
  const items = group([old, proposal, active]);
  const update = record("update", {
    date: "2026-10-07",
    confirmed: false,
    relations: [
      { type: "negates", target: "alias" },
      { type: "supersedes", target: "proposal" },
      { type: "supplements", target: "active" },
    ],
  });
  const state = store([...items.records, update]);
  const before = structuredClone(state);
  const result = workProgress(state, items, buildWorkContext(state));
  assert.equal(result.historical, false);
  assert.equal(result.hasCorrections, true);
  assert.deepEqual(result.corrections, [update]);
  assert.deepEqual(workProgress(state, group([active])), {
    hasCorrections: false,
    historical: false,
    corrections: [],
  });
  assert.equal(
    historicalNextByProject(state, "2026-10-07").get("p"),
    "复查实际结果",
  );
  assert.deepEqual(state, before);
});
