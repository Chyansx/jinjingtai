import {
  isReadableRecord,
  saveRecord,
  type Store,
  type RecordItem,
} from "./model.ts";
import type { Drawer } from "./workspace-runtime";

export type RecordStart =
  | { inline: true; title: string }
  | { inline: false; title: string; change: string };

/** Split before a single-line input can strip the pasted line breaks.
 * Native insertion still handles a single copied line ending in CRLF. */
export function pastedRecord(
  text: string,
  before: string,
  after: string,
): Extract<RecordStart, { inline: false }> | undefined {
  if (!/[\r\n]/.test(text.trim())) return;
  const lines = (before + text.replace(/\r\n?/g, "\n") + after).split("\n");
  const first = lines.findIndex((line) => line.trim());
  if (first < 0) return;
  const change = lines.slice(first + 1).join("\n");
  if (!change.trim()) return;
  return { inline: false, title: lines[first], change };
}

// A list of pre-merge originals can only be entered from the explicit history
// control. A background merge must not turn a normal list into that history.
export function availableToRead(
  record: RecordItem | undefined,
  originals = false,
): record is RecordItem {
  if (!record) return false;
  return originals
    ? !!record.supersededDraftBy && !record.removed && !record.progressHidden
    : isReadableRecord(record);
}

export function readingSequence(
  records: ReadonlyMap<string, RecordItem>,
  ids: readonly string[],
  originals = false,
) {
  const positions = new Map<string, number>();
  const sequence: string[] = [];
  for (const id of ids) {
    if (positions.has(id) || !availableToRead(records.get(id), originals))
      continue;
    positions.set(id, sequence.length);
    sequence.push(id);
  }
  return { sequence, positions };
}

export function recordDirty(drawer: Drawer | null): boolean {
  if (!drawer || drawer.mode === "view") return false;
  const { record, original } = drawer;
  return (
    record.title !== original.title ||
    record.date !== original.date ||
    record.kind !== original.kind ||
    record.change !== original.change ||
    record.next !== original.next ||
    record.project !== original.project ||
    (record.attachments !== original.attachments &&
      JSON.stringify(record.attachments ?? []) !==
        JSON.stringify(original.attachments ?? []))
  );
}

export function commitRecordDraft(
  store: Store,
  draft: Exclude<Drawer, { mode: "view" }>,
) {
  const { record, original } = draft;
  const latest = store.records.find((r) => r.id === record.id);
  if (
    draft.mode === "add"
      ? !!latest
      : !availableToRead(latest) ||
        (latest !== original &&
          JSON.stringify(latest) !== JSON.stringify(original))
  )
    return null;
  if (draft.mode === "edit" && !recordDirty(draft)) return store;
  return saveRecord(store, {
    ...record,
    title: record.title.trim(),
    ...(record.change !== original.change ? { summary: undefined } : {}),
  });
}

export function recordDraftText(record: RecordItem) {
  return [
    [record.date, record.kind].filter(Boolean).join("　"),
    record.title,
    record.change && "变化与结果\n" + record.change,
    record.next && "下一步\n" + record.next,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Only a full-library search returns to the search dialog. Project filters
 * keep their own list, and originals are readable only from draft history. */
export type ReadingSource =
  | { kind: "search"; text: string; evidence?: boolean }
  | { kind: "project"; text: string }
  | { kind: "originals" };

export type RecordReadingContext = {
  recordId: string;
  library: string;
  sequence: string[];
  source?: ReadingSource;
  expanded: boolean;
};

/** Return navigation resolves the latest record, never a captured store. */
export function restoreRecordReading(
  store: Store,
  library: string,
  context: RecordReadingContext | null,
) {
  if (!context || context.library !== library) return null;
  const record = store.records.find((r) => r.id === context.recordId);
  if (!availableToRead(record)) return null;
  return {
    record,
    sequence: context.sequence.includes(record.id)
      ? context.sequence
      : [record.id],
    source: context.source,
    expanded: context.expanded,
  };
}
