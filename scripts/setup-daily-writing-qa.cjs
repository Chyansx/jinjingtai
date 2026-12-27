const path = require("node:path");
const { randomUUID } = require("node:crypto");
const home = path.resolve(
  __dirname,
  "../qa",
  "renderer-boundaries-" + randomUUID(),
);
process.env.JINJINGTAI_HOME = home;
process.env.CODEX_HOME = path.join(home, "codex-unavailable");
const S = require("../integration/store.cjs");
const library = path.join(home, "library");
S.atomic(path.join(home, "connection.json"), {
  version: 1,
  enabled: false,
  disconnected: true,
  library,
  roots: [],
  codexHome: process.env.CODEX_HOME,
});
const today = S.day();
const daysAgo = (days) => {
  const date = new Date(today + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
};
const project = (id, name, subject = "", status = "", next = "") => ({
  id,
  name,
  subject,
  status,
  next,
});
const projects = [
  project("unassigned", "未归项目"),
  project(
    "river",
    "清溪河岸图志",
    "城市观察",
    "已走访西岸三个渡口，核对了沿途的地名和老照片。",
    "去档案馆查两处旧地名。",
  ),
  { ...project("interview", "独立书店访谈"), archived: true },
  project("book", "手作笔记", "工作室"),
  project("reading", "阅读与摘记"),
];
const record = (id, project, ago, title, change, next = "") => ({
  id,
  project,
  date: daysAgo(ago),
  title,
  change,
  next,
  kind: "进展",
  manual: true,
  confirmed: true,
  createdAt: daysAgo(ago) + "T08:30:00Z",
});
const records = [
  record(
    "bridge",
    "river",
    5,
    "走访旧码头，确认石阶位置",
    "老码头尚留四级石阶，朝向与旧照片一致。",
  ),
  record(
    "essay",
    "reading",
    3,
    "摘录《城记》里的口述访谈",
    "把有关街巷名称的段落单独摘出。",
  ),
  record("print", "book", 2, "筛选装帧样纸", "保留了两种细纹纸。"),
  record(
    "names",
    "river",
    1,
    "补全南岸沿线的三处旧地名",
    "把旧地图上的渡口和现在的桥头一一对应。",
  ),
];
const notes = {
  [daysAgo(1)]: {
    lesson: "拍照时多退两步，才能看清渡口与街巷的关系。",
    tomorrow: "补录石阶的方位。",
  },
};
S.savePersonal(
  { version: 1, projects, records, notes },
  0,
  S.personal().libraryId,
);
console.log(JSON.stringify({ home, library }));
