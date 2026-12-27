import {
  currentProjectRecords,
  displacedBy,
  isReadableRecord,
  newestRecord,
  readableById,
  visibleRecords,
} from "./model.ts";
import type {
  Project,
  RecordItem,
  RecordReference,
  Store,
  WorkThread,
  WorkContext,
} from "./model.ts";

/** Remember insertion identity separately from when the work happened. */
export function projectRecentRecords(
  store: Store,
  project: Project,
  context?: WorkContext,
): RecordItem[] {
  const baseline = project.overviewRecordIds
    ? new Set(project.overviewRecordIds)
    : undefined;
  const positions =
    context?.positions ?? new Map(store.records.map((r, i) => [r, i]));
  return currentProjectRecords(store, project.id, undefined, context)
    .filter((record) =>
      baseline
        ? !baseline.has(record.id)
        : !project.overviewEditedAt ||
          String(record.sourceAt || record.createdAt || record.date) >
            project.overviewEditedAt,
    )
    .sort((a, b) => newestRecord(store, a, b, positions));
}

/** Compact change detector for the saved source; edit flags are not versions. */
export function continuationSourceSignature(record: RecordItem): string {
  const content = JSON.stringify([
    record.title,
    record.change,
    record.summary || "",
    record.next,
    record.kind,
    record.date,
    record.project,
    record.evidence || "",
    (record.relations || [])
      .map(({ type, target }) => JSON.stringify([type, target]))
      .sort(),
  ]);
  const hashes = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
  for (let i = 0; i < content.length; i++)
    for (let lane = 0; lane < hashes.length; lane++)
      hashes[lane] = Math.imul(
        hashes[lane] ^ content.charCodeAt(i),
        0x01000193,
      );
  return (
    "v1:" +
    hashes.map((hash) => (hash >>> 0).toString(16).padStart(8, "0")).join("")
  );
}

export function recordReference(record: RecordItem): RecordReference {
  return { recordId: record.id, title: record.title, date: record.date };
}
export function referenceState(
  store: Store,
  ref: Pick<RecordReference, "recordId">,
  context?: WorkContext,
): "available" | "missing" | "hidden" | "historical" {
  const record = context
    ? context.recordsById.get(ref.recordId)
    : store.records.find((r) => r.id === ref.recordId);
  if (!record || record.removed) return "missing";
  if (record.progressHidden || record.supersededDraftBy) return "hidden";
  return (
    context
      ? context.correctionLists.has(record.id)
      : displacedBy(store, record)
  )
    ? "historical"
    : "available";
}
export function continuationWarning(
  store: Store,
  project: string,
  context?: WorkContext,
): string {
  const continuation = store.continuations?.[project];
  if (!continuation?.recordId) return "";
  const state = referenceState(
    store,
    { recordId: continuation.recordId },
    context,
  );
  if (state === "missing")
    return "来源记录已移除或不可用，已保存的下一步仍保留。";
  if (state === "hidden") return "来源记录已隐藏或已归并，请核对项目下一步。";
  if (state === "historical")
    return "来源记录已被否定或取代，请核对项目下一步。";
  const record =
    context?.recordsById.get(continuation.recordId) ??
    store.records.find((r) => r.id === continuation.recordId)!;
  return record.project !== project ||
    (continuation.sourceSignature !== undefined
      ? continuationSourceSignature(record) !== continuation.sourceSignature
      : record.next !== continuation.sourceNext)
    ? "来源记录已修改，请核对项目下一步；已保存文字保持不变。"
    : "";
}
export function continuationCandidates(
  store: Store,
  project: string,
  context: WorkContext,
): RecordItem[] {
  return currentProjectRecords(store, project, undefined, context)
    .filter((r) => r.next.trim())
    .sort((a, b) => newestRecord(store, a, b, context.positions));
}
export function threadForRecord(
  store: Store,
  id: string,
): WorkThread | undefined {
  return Object.values(store.threads || {}).find((t) =>
    t.recordIds.includes(id),
  );
}
/** A closed group needs only its date range and count. Keep unreadable
 * members as positions in the open list so they can still be unlinked. */
export function threadReading(
  store: Store,
  thread: WorkThread,
  context: WorkContext,
  isOpen: boolean,
) {
  let first = "",
    last = "",
    unavailable = 0;
  const members: { id: string; record: RecordItem | undefined }[] = [];
  for (const id of thread.recordIds) {
    const record = readableById(context, id, thread.project);
    if (record) {
      if (!first || first > record.date) first = record.date;
      if (last < record.date) last = record.date;
    } else unavailable++;
    if (isOpen) members.push({ id, record });
  }
  members.sort((a, b) =>
    a.record && b.record
      ? -newestRecord(store, a.record, b.record, context.positions)
      : Number(!!b.record) - Number(!!a.record),
  );
  const sequence = members.filter((item) => item.record).map((item) => item.id);
  return { thread, first, last, unavailable, members, sequence, isOpen };
}
export function rankThreadRecords(
  store: Store,
  project: string,
  recordIds: string[],
  includeHistorical = false,
  context?: WorkContext,
) {
  const selected = new Set(recordIds);
  const identities = new Set<string>();
  const targets = new Set<string>();
  const positions =
    context?.positions ?? new Map(store.records.map((r, i) => [r, i]));
  for (const r of store.records)
    if (selected.has(r.id) && r.project === project && isReadableRecord(r)) {
      identities.add(r.id);
      for (const id of r.sourceIds || []) identities.add(id);
      for (const link of r.relations || []) targets.add(link.target);
    }
  const records = includeHistorical
    ? visibleRecords(store).filter(
        (r) => r.project === project && r.kind !== "未采纳建议",
      )
    : currentProjectRecords(store, project, undefined, context);
  const relatedIds = new Set(
    records
      .filter(
        (r) =>
          targets.has(r.id) ||
          r.sourceIds?.some((id) => targets.has(id)) ||
          r.relations?.some((link) => identities.has(link.target)),
      )
      .map((r) => r.id),
  );
  records.sort(
    (a, b) =>
      Number(relatedIds.has(b.id)) - Number(relatedIds.has(a.id)) ||
      newestRecord(store, a, b, positions),
  );
  return { records, relatedIds };
}
