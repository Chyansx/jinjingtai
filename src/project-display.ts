import {
  newestRecord,
  workGroups,
  type WorkContext,
  isReadableRecord,
  type Project,
  type RecordItem,
  type Store,
} from "./model.ts";
import { matchesFields, searchTokens } from "./text-match.ts";

export function preferredProject(store: Store, previous?: string): string {
  if (previous && store.projects.some((p) => p.id === previous))
    return previous;
  const ordinary = store.projects.filter(
    (p) => p.id !== "unassigned" && !p.archived,
  );
  const ids = new Set(ordinary.map((p) => p.id));
  const positions = new Map(store.records.map((r, i) => [r, i]));
  let recent: RecordItem | undefined;
  for (const record of store.records) {
    if (
      ids.has(record.project) &&
      isReadableRecord(record) &&
      (!recent || newestRecord(store, record, recent, positions) < 0)
    )
      recent = record;
  }
  return (
    recent?.project ||
    ordinary[0]?.id ||
    projectDisplayOrder(store.projects)[0]?.id ||
    "unassigned"
  );
}

type NamedProject = {
  id: string;
  name: string;
  workspace?: string;
  subject?: string;
  archived?: boolean;
};

export function projectDisplayOrder<T extends NamedProject>(
  projects: readonly T[],
): T[] {
  return [
    ...projects.filter((p) => p.id !== "unassigned" && !p.archived),
    ...projects.filter((p) => p.id !== "unassigned" && p.archived),
    ...projects.filter((p) => p.id === "unassigned"),
  ];
}

/** All project selectors use the same directory aliases and ordering. */
export function matchingProjects(projects: readonly Project[], query: string) {
  const terms = searchTokens(query);
  const ordered = projectDisplayOrder(projects);
  if (!terms.length) return ordered;
  return ordered.filter((p) =>
    matchesFields(terms, [
      p.name,
      p.subject,
      p.workspace,
      ...(p.workspaceAliases || []),
    ]),
  );
}

export function groupProjectRecords(
  projects: readonly Project[],
  records: readonly RecordItem[],
) {
  const ordered = projectDisplayOrder(projects);
  const known = new Set(projects.map((p) => p.id));
  const byProject = new Map<string, RecordItem[]>();
  for (const record of records) {
    // 未归属和孤立项目仅在展示时兜底，保留记录的原始项目身份。
    const id = known.has(record.project) ? record.project : "unassigned";
    const group = byProject.get(id);
    if (group) group.push(record);
    else byProject.set(id, [record]);
  }
  if (!known.has("unassigned") && byProject.has("unassigned")) {
    ordered.push({
      id: "unassigned",
      name: "其他",
      subject: "",
      status: "",
      next: "",
    });
  }
  return ordered.flatMap((p) => {
    const items = byProject.get(p.id);
    return items
      ? [
          {
            ...p,
            name: p.id === "unassigned" ? "其他" : p.name,
            records: items,
          },
        ]
      : [];
  });
}

/** The day page and the calendar share project order, orphan handling,
 * duplicate-name labels and the original reading sequence. */
export function dayReading(
  store: Store,
  records: readonly RecordItem[],
  context: WorkContext,
) {
  const labels = projectLabelMap(store.projects);
  const groups = groupProjectRecords(store.projects, records).map((group) => {
    const works = workGroups(store, group.records, context);
    return {
      id: group.id,
      name:
        group.id === "unassigned"
          ? group.name
          : labels.get(group.id) || group.name,
      works,
    };
  });
  const sequence: string[] = [];
  let workCount = 0;
  for (const group of groups) {
    workCount += group.works.length;
    for (const work of group.works)
      for (const record of work.records) sequence.push(record.id);
  }
  return { groups, sequence, workCount };
}

const projectDetail = (project: NamedProject) =>
  project.workspace || project.subject || project.id;
export function projectDisambiguator(
  project: NamedProject,
  projects: NamedProject[],
) {
  return projects.some((p) => p.id !== project.id && p.name === project.name)
    ? projectDetail(project)
    : "";
}

export function projectLabel(project: NamedProject, projects: NamedProject[]) {
  const detail = projectDisambiguator(project, projects);
  return detail ? `${project.name} · ${detail}` : project.name;
}

export function projectDetails(projects: readonly NamedProject[]) {
  const counts = new Map<string, number>();
  for (const p of projects) counts.set(p.name, (counts.get(p.name) || 0) + 1);
  return new Map(
    projects.map((p) => [
      p.id,
      counts.get(p.name) === 1 ? "" : projectDetail(p),
    ]),
  );
}

export function projectLabelMap(projects: readonly NamedProject[]) {
  const details = projectDetails(projects);
  return new Map(
    projects.map((p) => [
      p.id,
      details.get(p.id) ? `${p.name} · ${details.get(p.id)}` : p.name,
    ]),
  );
}
