import test from "node:test";
import assert from "node:assert/strict";
import {
  saveProjectOverview,
  projectHistory,
  projectTimeline,
} from "../src/project-progress.ts";
import {
  projectDisplayOrder,
  groupProjectRecords,
  matchingProjects,
} from "../src/project-display.ts";

const project = (id, extra = {}) => ({
  id,
  name: id,
  subject: "",
  status: "",
  next: "",
  ...extra,
});
const record = (id, extra = {}) => ({
  id,
  project: "p",
  date: "2026-10-13",
  title: id,
  change: "调整界面，尚未验证",
  next: "进行界面验证",
  kind: "未验证实现",
  confirmed: true,
  manual: false,
  sourceIds: [id + ":0"],
  ...extra,
});
const state = (records, projects = [project("p")]) => ({
  version: 1,
  projects,
  records,
  notes: {},
});

test("说明保存只更新原项目及其记录基线，保留下一步与同期新增内容，过期输入不覆盖新说明", () => {
  const draft = { projectId: "p", original: "", status: "交付前核实" };
  const store = state(
    [
      record("first"),
      record("late", { date: "2026-06-01" }),
      record("x", { project: "other" }),
    ],
    [project("p", { next: "原有下一步" }), project("other")],
  );
  const next = saveProjectOverview(store, draft);
  assert.equal(next.projects[0].next, "原有下一步");
  assert.equal(next.projects[0].status, draft.status);
  assert.deepEqual(next.projects[0].overviewRecordIds, ["first", "late"]);
  assert.equal(next.projects[1], store.projects[1]);
  assert.equal(store.projects[0].status, "");
  assert.equal(saveProjectOverview(next, draft), null);
  assert.equal(saveProjectOverview(state([], []), draft), null);
});

test("项目筛选覆盖未加载月份，跨页阅读保留整组，证据和失效材料不进入匹配", () => {
  const list = Array.from({ length: 215 }, (_, n) =>
    record("r-" + n, { evidence: "私密内容" }),
  );
  const work = { title: "旧月交付", summary: "旧月摘要" };
  list.push(
    record("old-a", { date: "2026-01-19", change: "旧月核对文本", work }),
    record("old-b", { date: "2026-01-19", work }),
    record("hidden", { progressHidden: true, title: "私密内容" }),
  );
  const days = projectTimeline(state(list), "p");
  const reading = { monthLimit: 1, historyMonth: "2025-02" };
  const all = projectHistory(days, reading, "");
  assert.equal(all.month, "");
  assert.equal(all.shown, 200);
  assert.equal(all.sequence.length, 217);
  assert.equal(all.count, 216);
  assert.equal(all.hasEarlier, true);
  const search = projectHistory(days, reading, "旧月 核对");
  assert.deepEqual(search.sequence.sort(), ["old-a", "old-b"]);
  assert.equal(search.shown, 1);
  assert.equal(projectHistory(days, reading, "私密内容").count, 0);
  assert.equal(
    projectHistory(days, { ...reading, historyMonth: "2026-10" }, "旧月").count,
    0,
  );
  assert.equal(
    projectHistory(days, { ...reading, workLimit: 400 }, "").shown,
    215,
  );
});

test("项目历程按日期归并，保留历史更正且不显示移除、隐藏、旧稿或其他项目", () => {
  const store = state([
    record("older", { date: "2026-10-12" }),
    record("today-a", { work: { title: "一次界面调整", summary: "调整布局" } }),
    record("today-b", {
      work: { title: "一次界面调整", summary: "调整布局" },
      relations: [{ type: "negates", target: "older:0" }],
    }),
    record("removed", { removed: true }),
    record("hidden", { progressHidden: true }),
    record("old-draft", { supersededDraftBy: "job" }),
    record("elsewhere", { project: "other" }),
  ]);
  const before = structuredClone(store);
  const timeline = projectTimeline(store, "p");
  assert.deepEqual(
    timeline.map((day) => day.date),
    ["2026-10-13", "2026-10-12"],
  );
  assert.equal(timeline[0].groups.length, 1);
  assert.deepEqual(timeline[0].groups[0].records.map((r) => r.id).sort(), [
    "today-a",
    "today-b",
  ]);
  assert.deepEqual(
    timeline[1].groups[0].records.map((r) => r.id),
    ["older"],
  );
  assert.deepEqual(projectTimeline(store, "absent"), []);
  assert.deepEqual(store, before);
});

test("项目页与首页都将归档项目稳定收于普通项目之后，其他始终最后", () => {
  const projects = [
    project("unassigned"),
    project("archive-b", { archived: true }),
    project("active-b"),
    project("archive-a", { archived: true }),
    project("active-a"),
  ];
  const before = structuredClone(projects);
  const expected = [
    "active-b",
    "active-a",
    "archive-b",
    "archive-a",
    "unassigned",
  ];
  assert.deepEqual(
    projectDisplayOrder(projects).map((p) => p.id),
    expected,
  );
  assert.deepEqual(
    groupProjectRecords(
      projects,
      projects.map((p) => record(p.id, { project: p.id })).reverse(),
    ).map((g) => g.id),
    expected,
  );
  assert.deepEqual(projects, before);
});

test("项目选择按名称、主题与旧目录交叉匹配，保留同名项目身份和归档顺序", () => {
  const projects = [
    project("old", {
      name: "图志",
      subject: "北岸",
      archived: true,
      workspace: "D:\\绘图\\印样",
    }),
    project("south", {
      name: "图志",
      subject: "南岸",
      workspace: "D:\\studio",
    }),
    project("new", {
      name: "图志",
      subject: "北岸",
      workspace: "F:\\新址",
      workspaceAliases: ["E:\\Studio\\印样"],
    }),
  ];
  const ids = (query) => matchingProjects(projects, query).map((p) => p.id);
  assert.deepEqual(ids("图志　北岸 sTudio"), ["new"]);
  assert.deepEqual(ids("印样 图志"), ["new", "old"]);
  assert.deepEqual(ids("南岸 新址"), []);
});
