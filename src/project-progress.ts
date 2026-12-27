import {
  buildWorkContext,
  visibleRecords,
  workGroups,
  type Store,
  type WorkGroup,
} from "./model.ts";
import type { ProjectReading } from "./reading-location.ts";
import { matchesWork, searchTokens } from "./text-match.ts";

export type OverviewDraft = {
  projectId: string;
  original: string;
  status: string;
};

export function saveProjectOverview(
  store: Store,
  draft: OverviewDraft,
): Store | null {
  const project = store.projects.find((p) => p.id === draft.projectId);
  if (!project || project.status !== draft.original) return null;
  const next = {
    ...project,
    status: draft.status,
    overviewEditedAt: new Date().toISOString(),
    overviewRecordIds: store.records
      .filter((r) => r.project === project.id)
      .map((r) => r.id),
  };
  return {
    ...store,
    projects: store.projects.map((p) => (p === project ? next : p)),
  };
}

export function projectTimeline(
  store: Store,
  projectId: string,
  context = buildWorkContext(store),
) {
  const groups = workGroups(
    store,
    visibleRecords(store).filter((r) => r.project === projectId),
    context,
  ).sort((a, b) => b.records[0].date.localeCompare(a.records[0].date));
  const days = new Map<string, WorkGroup[]>();
  for (const group of groups) {
    const date = group.records[0].date;
    const day = days.get(date);
    if (day) day.push(group);
    else days.set(date, [group]);
  }
  return [...days].map(([date, groups]) => ({ date, groups }));
}

export const projectBatch = 200;
type Timeline = ReturnType<typeof projectTimeline>;
/** Month selection narrows reading. The presentation limits never do. */
export function projectHistory(
  timeline: Timeline,
  reading: ProjectReading,
  query: string,
) {
  const months = [...new Set(timeline.map((day) => day.date.slice(0, 7)))];
  const month = months.includes(reading.historyMonth)
    ? reading.historyMonth
    : "";
  const tokens = searchTokens(query);
  const restricted = !!(tokens.length || month);
  const monthSet = new Set(months.slice(0, reading.monthLimit));
  const days: Timeline = [];
  const sequence: string[] = [];
  const limit = reading.workLimit || projectBatch;
  let count = 0,
    shown = 0,
    available = 0;
  for (const day of timeline) {
    if (month && !day.date.startsWith(month)) continue;
    const within = restricted || monthSet.has(day.date.slice(0, 7));
    const groups: WorkGroup[] = [];
    for (const group of day.groups) {
      if (!matchesWork(group, tokens, "text")) continue;
      count++;
      for (const record of group.records) sequence.push(record.id);
      if (!within) continue;
      available++;
      if (shown >= limit) continue;
      groups.push(group);
      shown++;
    }
    if (groups.length) days.push({ date: day.date, groups });
  }
  return {
    days,
    months,
    month,
    sequence,
    count,
    shown,
    hasMore: available > shown,
    hasEarlier: !restricted && months.length > reading.monthLimit,
  };
}
