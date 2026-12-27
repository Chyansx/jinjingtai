import test from "node:test";
import assert from "node:assert/strict";
import {
  buildWorkContext,
  historicalRecordIds,
  recordCorrections,
  recordRelationEdges,
} from "../src/model.ts";
import {
  commitRecordDraft,
  readingSequence,
  recordDirty,
  recordDraftText,
  pastedRecord,
} from "../src/record-reading.ts";

const original = {
  id: "r",
  project: "p",
  date: "2026-11-02",
  title: "修改前",
  kind: "未验证实现",
  manual: false,
  change: "暂未验证",
  summary: "旧摘要",
  next: "继续核对",
  evidence: "原始依据",
  sourceIds: ["内部来源"],
  sourceLinks: [{ id: "内部来源", cwd: "本地路径" }],
  attachments: [{ id: "机密", name: "私有附件", size: 1 }],
};
const draft = {
  mode: "edit",
  original,
  record: { ...original, title: "修改后" },
};
const store = { version: 1, records: [original], projects: [], notes: {} };
test("共享来源保留关联顺序和历史截止日，重复别名与自引不产生重复更正", () => {
  const a = { ...original, id: "a", sourceIds: ["shared", "shared", "a"] };
  const b = {
    ...original,
    id: "b",
    sourceIds: ["shared"],
    relations: [{ type: "supplements", target: "shared" }],
  };
  const later = {
    ...original,
    id: "later",
    date: "2026-11-05",
    relations: [
      { type: "negates", target: "shared" },
      { type: "supersedes", target: "a" },
    ],
    removed: true,
  };
  const old = {
    ...original,
    id: "merged",
    relations: [{ type: "negates", target: "a" }],
    supersededDraftBy: "later",
  };
  const s = { ...store, records: [a, b, later, old] };
  const context = buildWorkContext(s);
  assert.deepEqual(recordCorrections(s, a, context), [later]);
  assert.deepEqual(recordCorrections(s, b, context), [later]);
  assert.deepEqual([...historicalRecordIds(s, "2026-11-04")], []);
  assert.deepEqual([...historicalRecordIds(s, "2026-11-05")], ["a", "b"]);
  assert.deepEqual(
    recordRelationEdges(s, a, context).map((e) => [
      e.record.id,
      e.type,
      e.incoming,
    ]),
    [
      ["b", "supplements", true],
      ["later", "negates", true],
      ["later", "supersedes", true],
      ["merged", "negates", true],
    ],
  );
  assert.deepEqual(
    recordRelationEdges(s, b, context).map((e) => e.record.id),
    ["later"],
  );
  assert.deepEqual(
    recordRelationEdges(s, later, context).map((e) => e.record.id),
    ["a", "a"],
  );
});
test("连续阅读按当前可见范围跳过过期项，只有原始记录列表可读归并稿", () => {
  const records = [
    original,
    { ...original, id: "gone", removed: true },
    { ...original, id: "hidden", progressHidden: true },
    { ...original, id: "old", supersededDraftBy: "j" },
    { ...original, id: "other" },
  ];
  const ids = ["r", "missing", "gone", "hidden", "old", "r", "other"];
  const context = buildWorkContext({ ...store, records });
  const current = readingSequence(context.recordsById, ids);
  assert.deepEqual(current.sequence, ["r", "other"]);
  assert.equal(current.positions.get("other"), 1);
  assert.deepEqual(readingSequence(context.recordsById, ids, true).sequence, [
    "old",
  ]);
  assert.deepEqual(
    readingSequence(context.recordsById, ["hidden", "r", "old"], true).sequence,
    ["old"],
  );
});
test("编辑期间重读同一内容可保存，记录被改动、隐藏、归并或移除均不覆盖", () => {
  const reloaded = structuredClone(store);
  reloaded.records.push({ ...original, id: "later" });
  const updated = commitRecordDraft(reloaded, draft);
  assert.equal(updated.records[0].summary, original.summary);
  assert.equal(updated.records[0].title, "修改后");
  assert.equal(updated.records[1].id, "later");
  for (const conflict of [
    { title: "其他窗口" },
    { removed: true },
    { progressHidden: true },
    { supersededDraftBy: "j" },
  ])
    assert.equal(
      commitRecordDraft(
        { ...store, records: [{ ...original, ...conflict }] },
        draft,
      ),
      null,
    );
  assert.equal(commitRecordDraft({ ...store, records: [] }, draft), null);
  assert.equal(commitRecordDraft(store, { ...draft, mode: "add" }), null);
  assert.equal(
    commitRecordDraft(store, { ...draft, record: { ...original } }),
    store,
  );
  const change = { ...draft, record: { ...original, change: "实测未通过" } };
  assert.equal(recordDirty(change), true);
  assert.equal(commitRecordDraft(store, change).records[0].summary, undefined);
  assert.equal(
    recordDirty({ ...draft, record: { ...original, attachments: [] } }),
    true,
  );
  assert.equal(
    recordDirty({ ...draft, record: structuredClone(original) }),
    false,
  );
});
test("草稿恢复仅复制用户可编辑文字，不带目录、依据或附件", () => {
  assert.equal(
    recordDraftText(draft.record),
    "2026-11-02　未验证实现\n\n修改后\n\n变化与结果\n暂未验证\n\n下一步\n继续核对",
  );
});

test("多行粘贴沿用光标两侧文字，保留段落、缩进和选区外的标题，单行交给原生输入", () => {
  assert.deepEqual(
    pastedRecord("核对图例\r\n第一版\r\n\r\n  第二版", "西岸：", "。"),
    { inline: false, title: "西岸：核对图例", change: "第一版\n\n  第二版。" },
  );
  assert.deepEqual(pastedRecord("\n\n记录\n结果", "", ""), {
    inline: false,
    title: "记录",
    change: "结果",
  });
  assert.equal(pastedRecord("一行\r\n", "", "原文"), undefined);
  assert.equal(pastedRecord(" \n ", "", ""), undefined);
});
