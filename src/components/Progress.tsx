import type { KeyboardEvent } from "react";
import { ArrowRight, CaretRight } from "@phosphor-icons/react";
import {
  dailyRecordTitle,
  type WorkContext,
  type RecordItem,
  type Store,
  type WorkGroup,
} from "../model";
import { workProgress } from "../work-progress";
import { RecordDisclosure } from "./RecordDisclosure";

/** Move through the rendered rows, including open groups, without
 * changing the complete sequence used for continuous reading. */
export function moveRecordFocus(event: KeyboardEvent<HTMLElement>) {
  if (
    !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) ||
    event.altKey ||
    event.shiftKey ||
    event.metaKey ||
    event.ctrlKey ||
    event.defaultPrevented ||
    event.nativeEvent.isComposing
  )
    return;
  const row = event.currentTarget;
  const list =
    row.closest(
      ".progress-section,.review-section,.timeline,.calendar-summary-body,.draft-history",
    ) ?? row.closest(".record-list");
  if (!list) return;
  const rows = [
    ...list.querySelectorAll<HTMLElement>(".record-row,.calendar-work"),
  ].filter(
    (item) => item.getClientRects().length && !item.matches(":disabled"),
  );
  const index = rows.indexOf(row);
  if (index < 0) return;
  event.preventDefault();
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? rows.length - 1
        : index + (event.key === "ArrowDown" ? 1 : -1);
  rows[next]?.focus();
}

type RecordProps = {
  store: Store;
  context: WorkContext;
  record: RecordItem;
  withDate?: boolean;
  selectedId?: string;
  onOpen: (record: RecordItem) => void;
};
const formatDate = (date: string) =>
  new Date(date + "T12:00:00").toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
export function RecordRow({
  store,
  context,
  record: r,
  withDate = false,
  selectedId,
  onOpen,
}: RecordProps) {
  const historical = context.corrections.has(r);
  return (
    <button
      data-record-id={r.id}
      className={`record-row ${withDate ? "timed" : ""} ${selectedId === r.id ? "selected ink-selected" : ""}`}
      onClick={() => onOpen(r)}
      aria-pressed={selectedId === r.id}
      onKeyDown={moveRecordFocus}
    >
      {withDate && (
        <span className="timeline-date" title={formatDate(r.date)}>
          {Number(r.date.slice(5, 7))}月{Number(r.date.slice(-2))}日
        </span>
      )}
      <span className="row-copy">
        <strong>
          {dailyRecordTitle(
            r.title,
            store.projects.find((p) => p.id === r.project)?.name || "",
          )}
        </strong>
        {historical && <span className="muted">已有后续更正</span>}
        {(withDate || r.dailySummary || r.manual || r.humanEdited) && (
          <span className={!withDate ? "outcome-summary" : ""}>
            {r.summary || r.change || "手动补记"}
          </span>
        )}
      </span>
      <CaretRight size={20} />
    </button>
  );
}
export function WorkRow({
  store,
  context,
  group: g,
  summaryInDetails = false,
  calendar = false,
  selectedId,
  onOpen,
}: Omit<RecordProps, "record" | "withDate"> & {
  group: WorkGroup;
  summaryInDetails?: boolean;
  calendar?: boolean;
}) {
  const heading = calendar
    ? "calendar-work work-heading"
    : "record-row work-heading";
  const title =
    g.label ||
    dailyRecordTitle(
      g.title,
      store.projects.find((p) => p.id === g.records[0].project)?.name || "",
    );
  if (g.records.length === 1) {
    const r = g.records[0];
    return (
      <button
        data-record-id={r.id}
        className={`${heading} ${selectedId === r.id ? "selected ink-selected" : ""}`}
        onClick={() => onOpen(r)}
        aria-pressed={selectedId === r.id}
        onKeyDown={moveRecordFocus}
      >
        <span className="row-copy">
          <span className="work-title-line">
            <strong>{title}</strong>
          </span>
          {context.corrections.has(r) && (
            <span className="muted">已有后续更正</span>
          )}
          {!summaryInDetails && !!(g.summary || r.change) && (
            <span className="work-result">
              <span className="outcome-summary">{g.summary || r.change}</span>
            </span>
          )}
        </span>
        <CaretRight size={17} />
      </button>
    );
  }
  const progress = workProgress(store, g, context);
  return (
    <RecordDisclosure
      count={g.records.length}
      selectedIndex={
        selectedId ? g.records.findIndex((r) => r.id === selectedId) : -1
      }
      className={`work-group ${calendar ? "calendar-work-group" : ""} ${progress.historical ? "historical-work" : ""}`}
      summary={
        <summary className={heading} onKeyDown={moveRecordFocus}>
          <span className="row-copy">
            <span className="work-title-line">
              <strong>{title}</strong>
            </span>
            {progress.hasCorrections && (
              <span className="muted">
                {progress.historical ? "已有后续更正" : "部分记录已有更正"}
              </span>
            )}
            {!summaryInDetails && (
              <span className="work-result">
                <span className="outcome-summary">
                  {g.summary || "展开查看本次记录"}
                </span>
              </span>
            )}
          </span>
          <span className="work-disclosure">
            <span>{g.records.length} 条</span>
            <CaretRight size={17} />
          </span>
        </summary>
      }
    >
      {(shown) => (
        <div className="work-details">
          {summaryInDetails && (
            <p className="outcome-summary">
              {g.summary || "本次记录的内容见下方依据。"}
            </p>
          )}
          {progress.hasCorrections && (
            <section className="work-corrections">
              <h3>后续更正</h3>
              {!progress.corrections.length && (
                <span className="muted">更正记录暂不可用</span>
              )}
              {progress.corrections.map((r) => (
                <button
                  className="text-button"
                  key={r.id}
                  onClick={() => onOpen(r)}
                >
                  {formatDate(r.date)} · {r.title}
                  <ArrowRight size={13} />
                </button>
              ))}
            </section>
          )}
          <div className="work-records-head">记录与依据</div>
          <div className="record-list">
            {g.records.slice(0, shown).map((r) => (
              <RecordRow
                key={r.id}
                store={store}
                context={context}
                record={r}
                selectedId={selectedId}
                onOpen={onOpen}
              />
            ))}
          </div>
        </div>
      )}
    </RecordDisclosure>
  );
}
