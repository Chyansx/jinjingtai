import test from "node:test";
import assert from "node:assert/strict";
import {
  searchTokens,
  matchesWork,
  matchesRecord,
  matchesFields,
  matchSpans,
} from "../src/text-match.ts";
import { buildSearchIndex, searchDocuments } from "../src/search-index.ts";

test("标题筛选、项目内检索和选择引用复用字面多词，仍区分正文、依据和不同子记录", () => {
  const records = [
    {
      title: "记录 Word [V2]",
      summary: "回放",
      change: "改动",
      next: "核对",
      evidence: "私有依据",
    },
    { title: "导出", change: "PDF", next: "再试" },
  ];
  const group = { title: "期末作业", records };
  const query = searchTokens(" [v2]　期末\nWord WORD ");
  assert.deepEqual(query, ["[v2]", "期末", "word"]);
  assert.equal(matchesWork(group, query, "titles"), true);
  assert.equal(
    matchesWork(group, searchTokens("期末 Word 核对"), "titles"),
    false,
  );
  assert.equal(
    matchesWork(group, searchTokens("期末 Word 核对"), "text"),
    true,
  );
  assert.equal(matchesWork(group, searchTokens("Word PDF"), "text"), false);
  assert.equal(matchesRecord(records[0], searchTokens("回放 核对 改动")), true);
  assert.equal(matchesRecord(records[0], searchTokens("私有依据")), false);
  assert.equal(
    matchesFields(searchTokens("回放"), [records[0].title, records[0].next]),
    false,
  );
  assert.equal(
    matchesFields(searchTokens("C:\\附件 (二)"), [
      undefined,
      "c:\\附件\\第三章(二)",
    ]),
    true,
  );
});

test("大小写转换扩长、重叠词与表情位于片段边界时，高亮和摘录仍指向完整原文", () => {
  const text =
    "İ".repeat(40) + "📝" + "前".repeat(24) + "Codex" + "后".repeat(44) + "📔";
  const tokens = searchTokens("CODE dex");
  const hits = matchSpans(text, tokens, "highlight");
  assert.deepEqual(
    hits.map(({ start, end }) => text.slice(start, end)),
    ["Codex"],
  );
  const store = {
    notes: { "2026-12-11": { lesson: text, tomorrow: "" } },
    records: [],
    projects: [],
  };
  const [result] = searchDocuments(buildSearchIndex(store), {
    text: "code dex",
  });
  assert.equal(result.snippet.isWellFormed(), true);
  assert.match(result.snippet, /📝前{24}Codex后{44}📔/u);
  const repeated = "开发记录，开发工具，工作记录";
  const marks = matchSpans(repeated, searchTokens("开发 记录"), "highlight");
  assert.deepEqual(
    marks.map(({ start, end }) => repeated.slice(start, end)),
    ["开发记录", "开发", "记录"],
  );
});
