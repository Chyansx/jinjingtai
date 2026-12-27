import {
  isReadableRecord,
  type PeriodReview,
  type RecordItem,
  type Store,
  type WorkContext,
} from "./model.ts";

type Range = Pick<PeriodReview, "period" | "start" | "end">;

// Never copy project IDs, directory disambiguators, source links or evidence.
// Stable local ordinals keep same-name projects distinct in the exported text.
function copyLabels(store: Store) {
  const total = new Map<string, number>();
  const ordinal = new Map<string, number>();
  for (const p of store.projects)
    total.set(p.name, (total.get(p.name) || 0) + 1);
  return new Map(
    store.projects.map((p) => {
      const number = (ordinal.get(p.name) || 0) + 1;
      ordinal.set(p.name, number);
      const name = p.id === "unassigned" ? "其他" : p.name;
      return [p.id, total.get(p.name) === 1 ? name : `${name}（${number}）`];
    }),
  );
}

function copyEntries(
  store: Store,
  context: WorkContext,
  ids: readonly string[],
  mode: "reference" | "record",
  range: Pick<Range, "start" | "end">,
) {
  const labels = copyLabels(store);
  const lines: string[] = [];
  let unavailable = 0,
    negated = 0,
    replaced = 0,
    previousDate = "",
    previousProject = "";
  for (const id of new Set(ids)) {
    const record = context.recordsById.get(id);
    if (
      !record ||
      !isReadableRecord(record) ||
      (mode === "record" &&
        (record.date < range.start || record.date > range.end))
    ) {
      unavailable++;
      continue;
    }
    const changes = context.correctionLists.get(id);
    if (changes?.length) {
      if (changes.some((author) => negates(author, record))) negated++;
      else replaced++;
      continue;
    }
    const label = labels.get(record.project) || "其他";
    const title = `【${record.kind}】${record.title.trim()}`;
    if (mode === "reference") {
      lines.push(`• ${record.date}　${label}　${title}`);
      continue;
    }
    if (record.date !== previousDate || record.project !== previousProject) {
      if (lines.length) lines.push("");
      lines.push(`${record.date}　${label}`);
      previousDate = record.date;
      previousProject = record.project;
    }
    lines.push("• " + title);
    const change = record.change.trim();
    if (change && change !== record.title.trim()) lines.push(change);
  }
  const skipped = [
    negated && `${negated} 条已被否定`,
    replaced && `${replaced} 条已被替代`,
    unavailable && `${unavailable} 条不可用`,
  ]
    .filter(Boolean)
    .join("，");
  if (skipped) lines.push("", `${skipped}，已略去相应内容。`);
  return lines.join("\n").trim();
}

function negates(author: RecordItem, record: RecordItem) {
  return author.relations?.some(
    (link) =>
      link.type === "negates" &&
      (link.target === record.id || record.sourceIds?.includes(link.target)),
  );
}

export function reviewText(
  store: Store,
  context: WorkContext,
  review: PeriodReview,
) {
  const citations = copyEntries(
    store,
    context,
    review.references.map((ref) => ref.recordId),
    "reference",
    review,
  );
  return [
    `${review.period}回望　${review.start} 至 ${review.end}`,
    review.text.trim(),
    citations && "引用记录\n" + citations,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function dayRecordsText(
  store: Store,
  context: WorkContext,
  sequence: readonly string[],
  date: string,
) {
  return copyEntries(store, context, sequence, "record", {
    start: date,
    end: date,
  });
}

export function periodRecordsText(
  store: Store,
  context: WorkContext,
  sequence: readonly string[],
  range: Range,
  filtered: boolean,
) {
  const entries = copyEntries(store, context, sequence, "record", range);
  return `${filtered ? "筛选记录" : "本期记录"}　${range.start} 至 ${range.end}\n\n${entries}`;
}
