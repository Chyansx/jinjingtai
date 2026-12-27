import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSearchIndex,
  prepareSearch,
  hasSearchCriteria,
  searchDocuments,
  searchPage,
} from "../src/search-index.ts";

test("全文搜索只返回当前页片段，混合命中的阅读顺序跨页，改动后按记录重新定位", () => {
  const records = Array.from({ length: 105 }, (_, i) => ({
    id: String(i),
    title: "进境台 " + String(i).padStart(3, "0"),
    project: "p",
    date: "2026-12-20",
    change: "保留 CodeX 文字",
    next: "",
    kind: "发现",
    evidence: "仅依据可见",
  }));
  const store = {
    records,
    projects: [],
    notes: { "2026-12-21": { lesson: "进境台 Codex", tomorrow: "" } },
  };
  const query = { text: "CODEx   进境台 codex" };
  const index = buildSearchIndex(store);
  const all = searchDocuments(index, query);
  const readPage = prepareSearch(index, query);
  const pages = [0, 1, 2].map((i) => readPage(i));
  assert.deepEqual(
    pages.map((p) => p.results.length),
    [50, 50, 6],
  );
  assert.deepEqual(
    pages.flatMap((p) => p.results),
    all,
  );
  assert.deepEqual(
    pages[0].recordIds,
    records.map((r) => r.id),
  );
  assert.equal(pages[1].total, 106);
  assert.deepEqual(pages[1].results[0].matchedFields, ["标题", "变化"]);
  assert.doesNotMatch(JSON.stringify(pages[0]), /仅依据可见/);
  assert.equal(searchPage(index, { text: "依据" }, 0).total, 0);
  assert.equal(
    searchPage(index, { text: "进境台 依据", evidence: true }, 0).total,
    105,
  );
  const anchor = pages[1].results[0].id;
  records[0].removed = true;
  const changed = buildSearchIndex(store);
  const restored = searchPage(changed, query, 1, "record:" + anchor);
  assert.equal(restored.page, 0);
  assert.equal(restored.results.at(-1).id, anchor);
  assert.equal(restored.recordIds.includes("0"), false);
  assert.equal(searchPage(changed, query, 8, "record:0").page, 2);
  assert.deepEqual(searchPage(changed, { text: "  " }, 1), {
    results: [],
    total: 0,
    page: 0,
    recordIds: [],
  });
});

test("只选范围也能检索，历史和依据选项本身不扩大结果，片段与标题不重复", () => {
  const base = {
    project: "p",
    date: "2026-11-02",
    kind: "进展",
    title: "渡口",
    next: "",
  };
  const index = buildSearchIndex({
    projects: [{ id: "p", name: "沿岸", status: "走访渡口", next: "" }],
    records: [
      { ...base, id: "old", change: "去年的位置", evidence: "私有依据" },
      {
        ...base,
        id: "now",
        change: "新图" + "字".repeat(81) + "🌿" + "末尾",
        relations: [{ type: "supersedes", target: "old" }],
      },
      { ...base, id: "hidden", change: "不可见", progressHidden: true },
    ],
    notes: { "2026-11-02": { lesson: "", tomorrow: "" } },
    plans: { "2026-11-03": "整理图稿" },
  });
  const ids = (filters) =>
    searchPage(index, { text: " ", ...filters }, 0).results.map((r) => r.id);
  assert.equal(
    hasSearchCriteria({
      text: "",
      evidence: true,
      historical: true,
      type: "all",
    }),
    false,
  );
  assert.deepEqual(ids({ evidence: true, historical: true }), []);
  assert.deepEqual(ids({ project: "p" }), ["now", "p"]);
  assert.deepEqual(ids({ type: "plan" }), ["2026-11-03"]);
  assert.deepEqual(ids({ start: "2026-11-02", end: "2026-11-02" }), ["now"]);
  const results = searchDocuments(index, {
    text: "",
    type: "record",
    evidence: true,
    historical: true,
  });
  assert.deepEqual(
    results.map((r) => r.historical),
    [true, false],
  );
  assert.doesNotMatch(JSON.stringify(results), /私有依据|末尾|不可见/);
  assert.match(results[1].snippet, /🌿…$/u);
  const [named] = searchDocuments(index, { text: "渡口 新图" });
  assert.deepEqual(named.matchedFields, ["标题", "变化"]);
  assert.doesNotMatch(named.snippet, /渡口/);
  assert.match(named.snippet, /变化：新图/);
});

test("规划按目标日参与筛选，日期不明的项目说明只在不限日期时命中", () => {
  const index = buildSearchIndex({
    records: [],
    notes: {},
    plans: {
      "2026-12-30": "核对 文档",
      "2027-01-02": "核对 归档",
      "2027-01-03": "   ",
    },
    projects: [{ id: "p", name: "核对", subject: "", status: "资料" }],
  });
  assert.deepEqual(
    searchDocuments(index, { text: "核对" }).map((x) => x.id),
    ["2027-01-02", "2026-12-30", "p"],
  );
  const before = searchDocuments(index, { text: "核对", end: "2026-12-31" });
  assert.deepEqual(
    before.map((x) => x.date),
    ["2026-12-30"],
  );
  assert.deepEqual(before[0].matchedFields, ["手写规划"]);
  const after = searchDocuments(index, {
    text: "核对 归档",
    type: "plan",
    start: "2027-01-01",
  });
  assert.deepEqual(
    after.map((x) => x.id),
    ["2027-01-02"],
  );
  assert.deepEqual(
    searchPage(index, { text: "核对", type: "plan" }, 0).recordIds,
    [],
  );
});
