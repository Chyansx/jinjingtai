import {
  isReadableRecord,
  newestRecord,
  visibleRecords,
  workGroups,
  workingDay,
  type RecordItem,
  type Store,
  type WorkContext,
} from "./model.ts";

export type CaptureItem = {
  id: string;
  kind?: string;
  title?: string;
  relevance?: string;
  hidden?: boolean;
};
export type CaptureStage = {
  id: string;
  at?: string;
  date: string;
  outcome: string;
  routine?: boolean;
  binding: string;
  session?: string;
  turn?: string;
  items?: CaptureItem[];
};
export type CaptureTurn = {
  at: string;
  state: string;
  session?: string;
  turn?: string;
};
export function turnNeedsCheck({ state }: CaptureTurn): boolean {
  return ["missing", "interrupted", "pending", "unfinished"].includes(state);
}
export type DayCapture = {
  config?: { enabled?: boolean; connectionError?: unknown };
  sourceHealth?: { available?: boolean };
  stages?: CaptureStage[];
  turns?: CaptureTurn[];
  jobs?: { date: string; applied?: boolean; state?: string }[];
};

/** Reminder presentation only; never consumes sources or changes saved records. */
export function dayWasOrganized(
  capture: DayCapture | null | undefined,
  date: string,
): boolean {
  return !!capture?.jobs?.some((job) => job.date === date && job.applied);
}
export type DayState = {
  state: "empty" | "collected" | "saved" | "issues" | "unavailable";
  materialCount: number;
  savedWorkCount: number;
  noChangeTurns: number;
  issueCount: number;
};

/** A real calendar date; optional latest prevents restoring a future workday. */
export function isValidDay(value: unknown, latest?: string): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith("0000")
  )
    return false;
  const time = Date.parse(value + "T00:00:00.000Z");
  return (
    Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === value &&
    (!latest || value <= latest)
  );
}

function sourceKey(
  source: { session?: string; turn?: string },
  fallback: string,
): string {
  return source.session && source.turn
    ? JSON.stringify([source.session, source.turn])
    : fallback;
}

function progressItem(item: CaptureItem): boolean {
  // hidden is the effective visibility projection, after explicit user overrides.
  // Older status projections use the immutable classification as a fallback.
  if (typeof item.hidden === "boolean") return !item.hidden;
  return (
    item.relevance !== "routine" &&
    !item.title?.startsWith("[日常操作]") &&
    item.kind !== "proposal"
  );
}

type CaptureCounts = Pick<
  DayState,
  "materialCount" | "issueCount" | "noChangeTurns"
> & {
  organized: boolean;
  failed: boolean;
  unsaved: boolean;
};
export type CaptureDays = ReadonlyMap<string, CaptureCounts>;

/** One pass over the snapshot for the calendar, current day and backlog. */
export function captureByDay(
  store: Store,
  capture: DayCapture | null | undefined,
): CaptureDays {
  const days = new Map<string, CaptureCounts>();
  if (!capture) return days;
  // All prior records consume their original sources, including removed, hidden,
  // and archived drafts. A display projection must not revive those materials.
  const used = new Set(store.records.flatMap((r) => r.sourceIds || []));
  const buckets = new Map<
    string,
    {
      materials: Set<string>;
      issues: Set<string>;
      noChange: Set<string>;
    }
  >();
  const bucket = (date: string) => {
    let group = buckets.get(date);
    if (!group) {
      group = { materials: new Set(), issues: new Set(), noChange: new Set() };
      buckets.set(date, group);
    }
    return group;
  };
  for (const [index, turn] of (capture.turns || []).entries()) {
    const issue = turnNeedsCheck(turn);
    if (!issue && turn.state !== "no_change") continue;
    const time = Date.parse(turn.at);
    if (!Number.isFinite(time)) continue;
    const { issues, noChange } = bucket(workingDay(time));
    const key = sourceKey(turn, "turn:" + index);
    (issue ? issues : noChange).add(key);
  }
  for (const stage of capture.stages || []) {
    const { issues, materials } = bucket(stage.date);
    if (stage.binding === "pending")
      issues.add(sourceKey(stage, "stage:" + stage.id));
    if (
      stage.binding !== "bound" ||
      stage.outcome !== "change" ||
      stage.routine
    )
      continue;
    for (const item of stage.items || []) {
      if (item.id && progressItem(item) && !used.has(item.id))
        materials.add(item.id);
    }
  }
  for (const { date } of capture.jobs || []) bucket(date);
  for (const [date, { materials, issues, noChange }] of buckets) {
    days.set(date, {
      materialCount: materials.size,
      issueCount: issues.size,
      noChangeTurns: noChange.size,
      organized: false,
      failed: false,
      unsaved: false,
    });
  }
  // Any applied job marks the day. Only the last job supplies the current warning.
  for (const job of capture.jobs || []) {
    const day = days.get(job.date)!;
    day.organized ||= !!job.applied;
    day.failed = job.state === "failed" && !job.applied;
    day.unsaved = job.state === "complete" && !job.applied;
  }
  return days;
}

/** Local display only: never derives a completion rate or sends personal text to AI. */
export function dayState(
  store: Store,
  capture: DayCapture | null | undefined,
  date: string,
  days = captureByDay(store, capture),
  savedWorkCount = workGroups(store, visibleRecords(store, date)).length,
): DayState {
  const counts = capture ? days.get(date) : undefined;
  const { materialCount = 0, issueCount = 0, noChangeTurns = 0 } = counts || {};
  const unavailable =
    !capture ||
    capture.sourceHealth?.available === false ||
    !!capture.config?.connectionError ||
    capture.config?.enabled === false;
  const state: DayState["state"] = unavailable
    ? "unavailable"
    : issueCount
      ? "issues"
      : materialCount
        ? "collected"
        : savedWorkCount
          ? "saved"
          : "empty";
  return {
    state,
    materialCount,
    savedWorkCount,
    noChangeTurns,
    issueCount,
  };
}

/** Only readable records and written reflections make a day navigable. */
export function savedDays(store: Store, today: string): string[] {
  if (!isValidDay(today)) return [];
  const dates = new Set(
    visibleRecords(store)
      .map((r) => r.date)
      .filter((date) => isValidDay(date, today)),
  );
  for (const [date, note] of Object.entries(store.notes)) {
    if (
      isValidDay(date, today) &&
      (note.lesson?.trim() || note.tomorrow?.trim())
    )
      dates.add(date);
  }
  return [...dates].sort();
}

/** Only show an active entry as the day's preview. Older judgements
 * remain reachable through their date, never through an unmarked title. */
export function recentDayPreviews(
  store: Store,
  context: WorkContext,
  days: readonly string[],
  selected: string,
) {
  const previews = new Map<string, RecordItem | undefined>();
  for (let i = days.length - 1; i >= 0 && previews.size < 3; i--) {
    if (days[i] !== selected) previews.set(days[i], undefined);
  }
  if (!previews.size) return [];
  for (const r of store.records) {
    if (
      !previews.has(r.date) ||
      !isReadableRecord(r) ||
      context.corrections.has(r) ||
      r.kind === "未采纳建议"
    )
      continue;
    const previous = previews.get(r.date);
    if (!previous || newestRecord(store, r, previous, context.positions) < 0)
      previews.set(r.date, r);
  }
  return Array.from(previews, ([date, record]) => {
    const note = store.notes[date];
    return {
      date,
      record,
      title:
        record?.title.trim() ||
        note?.lesson?.trim() ||
        note?.tomorrow?.trim() ||
        "查看当日历史记录",
    };
  });
}

export function adjacentDays(dates: readonly string[], selected: string) {
  let start = 0;
  let end = dates.length;
  while (start < end) {
    const middle = Math.floor((start + end) / 2);
    if (dates[middle] < selected) start = middle + 1;
    else end = middle;
  }
  return {
    previous: dates[start - 1] ?? null,
    next: dates[dates[start] === selected ? start + 1 : start] ?? null,
  };
}
