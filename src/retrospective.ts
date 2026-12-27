import {
  visibleRecords,
  workGroups,
  buildWorkContext,
  type Store,
  type RecordItem,
} from "./model.ts";
import { groupProjectRecords } from "./project-display.ts";
import { matchesWork, searchTokens } from "./text-match.ts";

export function retrospectiveDays(
  store: Store,
  start: string,
  end: string,
  project: string,
  month: string,
  query: string,
  context = buildWorkContext(store),
) {
  const records = visibleRecords(store).filter(
    (r) =>
      r.date >= start && r.date <= end && (!month || r.date.startsWith(month)),
  );
  const byDate = new Map<string, RecordItem[]>();
  for (const record of records) {
    const day = byDate.get(record.date) || [];
    day.push(record);
    byDate.set(record.date, day);
  }
  const days = [...byDate.keys()].sort().map((date) => {
    const projects = groupProjectRecords(store.projects, byDate.get(date)!)
      .map((p) => ({
        ...p,
        works: workGroups(store, p.records, context),
      }))
      .filter((p) => p.works.length);
    return { date, projects };
  });
  return filterRetrospectiveDays(days, project, month, query);
}

export function filterRetrospectiveDays(
  days: {
    date: string;
    projects: (ReturnType<typeof groupProjectRecords>[number] & {
      works: ReturnType<typeof workGroups>;
    })[];
  }[],
  project: string,
  month: string,
  query: string,
) {
  const tokens = searchTokens(query);
  if (!tokens.length && !month && !project) return days;
  return days
    .filter((day) => !month || day.date.startsWith(month))
    .flatMap((day) => {
      const projects = day.projects
        .filter((p) => !project || p.id === project)
        .map((p) => ({
          ...p,
          works: p.works.filter((g) => matchesWork(g, tokens, "titles")),
        }))
        .filter((p) => p.works.length);
      return projects.length ? [{ date: day.date, projects }] : [];
    });
}

/** Slice presentation only. Callers keep the full filtered reading sequence. */
export function sliceRetrospectiveDays(
  days: ReturnType<typeof retrospectiveDays>,
  limit: number,
) {
  let remaining = limit;
  const shown: typeof days = [];
  for (const day of days) {
    if (remaining <= 0) break;
    const projects: typeof day.projects = [];
    for (const project of day.projects) {
      if (remaining <= 0) break;
      const works = project.works.slice(0, remaining);
      remaining -= works.length;
      if (works.length) projects.push({ ...project, works });
    }
    if (projects.length) shown.push({ date: day.date, projects });
  }
  return shown;
}

export function lessonPreview(text: string): string {
  return text
    .trim()
    .split(/[\n。！？]/, 1)[0]
    .slice(0, 80);
}
