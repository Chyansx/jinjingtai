import { periodRange, visibleRecords, type Store } from "./model.ts";
import { assignThreadRecord } from "./thread-commands.ts";
import {
  type ContinuationValue,
  saveContinuation,
  savePeriodReview,
} from "./personal-commands.ts";
import { PersonalValidationError } from "./personal-errors.ts";
import type { ReviewPeriod } from "./review-navigation.ts";

export type RecordUsage =
  | {
      kind: "continuation";
      text: string;
      sourceSignature: string;
      original: ContinuationValue;
    }
  | {
      kind: "thread";
      threadId: string;
      moveFrom?: string;
      allowHistorical: boolean;
    }
  | { kind: "review"; period: ReviewPeriod };

/** One updater, based on the latest authority, for all context actions. */
export function applyRecordUsage(
  store: Store,
  recordId: string,
  input: RecordUsage,
): Store {
  const record = visibleRecords(store).find((r) => r.id === recordId);
  if (!record) throw new PersonalValidationError("记录已不可用，请重新选择。");
  if (!store.projects.some((p) => p.id === record.project))
    throw new PersonalValidationError("请先为记录设置有效项目。");
  if (input.kind === "continuation") {
    return saveContinuation(
      store,
      record.project,
      {
        mode: "extract",
        recordId,
        text: input.text,
        sourceSignature: input.sourceSignature,
      },
      input.original,
    );
  }
  if (input.kind === "thread") {
    return assignThreadRecord(store, input.threadId, {
      id: recordId,
      moveFrom: input.moveFrom,
      allowHistorical: input.allowHistorical,
    });
  }
  const [start, end] = periodRange(input.period, 0, record.date);
  const key = input.period + ":" + start;
  const saved = store.periodReviews?.[key];
  const references = saved?.references || [];
  return savePeriodReview(
    store,
    {
      period: input.period,
      start,
      end,
      text: saved?.text || "",
      references: references.some((ref) => ref.recordId === recordId)
        ? references
        : [...references, { recordId, title: record.title, date: record.date }],
    },
    saved,
  );
}
