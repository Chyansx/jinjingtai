import { useMemo } from "react";
import { CaretRight } from "@phosphor-icons/react";
import { recentDayPreviews } from "../day-state";
import { projectLabelMap } from "../project-display";
import { DayLink } from "./DayLink";
import { moveRecordFocus } from "../record-navigation";
import type { WorkspaceContext } from "../useWorkspace";

export function RecentDays({
  store,
  workContext,
  recordDays,
  date,
  chooseDate,
  drawer,
  openRecord,
}: Pick<
  WorkspaceContext,
  | "store"
  | "workContext"
  | "recordDays"
  | "date"
  | "chooseDate"
  | "drawer"
  | "openRecord"
>) {
  const previews = useMemo(
    () => recentDayPreviews(store, workContext, recordDays, date),
    [store, workContext, recordDays, date],
  );
  const labels = useMemo(
    () => projectLabelMap(store.projects),
    [store.projects],
  );
  if (!previews.length) return null;
  const sequence = previews.flatMap(({ record }) =>
    record ? [record.id] : [],
  );
  return (
    <section className="recent-days" aria-labelledby="recent-heading">
      <h2 id="recent-heading">最近记录</h2>
      {previews.map(({ date: target, title, record }) => {
        const note = store.notes[target];
        const label = record
          ? labels.get(record.project) || "其他"
          : note?.lesson?.trim() || note?.tomorrow?.trim()
            ? "当日回顾"
            : "历史记录";
        const selected = !!record && drawer?.record.id === record.id;
        return (
          <div key={target} className="recent-day">
            <DayLink
              date={target}
              relativeTo={date}
              chooseDate={(day) => chooseDate(day, true)}
            />
            <button
              className={`record-row ${selected ? "selected ink-selected" : ""}`}
              data-record-id={record?.id}
              data-reading-link={`recent:${target}`}
              aria-pressed={record ? selected : undefined}
              title={(record ? "查看记录 · " : "查看当天 · ") + title}
              onKeyDown={moveRecordFocus}
              onClick={() =>
                record ? openRecord(record, sequence) : chooseDate(target, true)
              }
            >
              <strong>{title}</strong>
              <span title={label}>{label}</span>
              <CaretRight aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </section>
  );
}
