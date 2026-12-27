import { useMemo } from "react";
import { localDate, shiftDate, shiftMonth, visibleRecords } from "../model";
import type { WorkspaceContext } from "../useWorkspace";
import { formatDate } from "../workspace-runtime";

export function CalendarMonth({
  month,
  calendarDate,
  today,
  store,
  captureDays,
  captureError,
  chooseDate,
  selectDay,
  limit,
}: Pick<
  WorkspaceContext,
  | "month"
  | "calendarDate"
  | "today"
  | "store"
  | "captureDays"
  | "captureError"
  | "chooseDate"
> & {
  selectDay: (date: string, focus?: boolean) => void;
  limit: string;
}) {
  const first = new Date(month + "-01T12:00:00");
  const pad = (first.getDay() + 6) % 7;
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const gridStart = shiftDate(localDate(first), -pad);
  const recordDates = useMemo(
    () => new Set(visibleRecords(store).map((r) => r.date)),
    [store],
  );
  return (
    <section className="calendar-month" aria-label="选择日期">
      <div className="calendar-grid" role="group" aria-label={`${month}月历`}>
        {"一二三四五六日".split("").map((w) => (
          <span className="weekday" key={w}>
            {w}
          </span>
        ))}
        {Array.from({ length: Math.ceil((pad + days) / 7) * 7 }, (_, i) => {
          const day = shiftDate(gridStart, i);
          const hasRecords = recordDates.has(day);
          const collectedDay = captureDays.get(day);
          const collected =
            !captureError &&
            day <= today &&
            !!collectedDay?.materialCount &&
            !collectedDay.organized;
          const planned = !!store.plans?.[day];
          const noted = !!(
            store.notes[day]?.lesson?.trim() ||
            store.notes[day]?.tomorrow?.trim()
          );
          return (
            <button
              key={day}
              data-calendar-date={day}
              aria-label={`${formatDate(day)}${hasRecords ? "，有记录" : ""}${noted ? "，有每日心得" : ""}${collected ? "，有内容可整理" : ""}${planned ? "，有规划" : ""}${day === today ? "，今天" : ""}`}
              aria-current={day === today ? "date" : undefined}
              aria-pressed={calendarDate === day}
              tabIndex={calendarDate === day ? 0 : -1}
              disabled={day > limit}
              className={`calendar-day ${day > today ? "future" : ""} ${day.slice(0, 7) !== month ? "outside" : ""} ${calendarDate === day ? "chosen" : ""} ${day === today ? "is-today" : ""}`}
              onKeyDown={(e) => {
                if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
                const step: Record<string, number> = {
                  ArrowLeft: -1,
                  ArrowRight: 1,
                  ArrowUp: -7,
                  ArrowDown: 7,
                  Home: -(i % 7),
                  End: 6 - (i % 7),
                };
                let next: string;
                if (e.key === "PageUp" || e.key === "PageDown") {
                  next = shiftMonth(day, e.key === "PageUp" ? -1 : 1);
                  if (next > limit) next = limit;
                } else if (Object.hasOwn(step, e.key)) {
                  next = shiftDate(day, step[e.key]);
                  if (e.key === "End" && next > limit) next = limit;
                } else return;
                e.preventDefault();
                if (next <= limit && day !== next) selectDay(next, true);
              }}
              title={
                day <= today
                  ? formatDate(day) + " · 双击查看全天"
                  : formatDate(day)
              }
              onClick={() => {
                if (calendarDate !== day) selectDay(day);
              }}
              onDoubleClick={() => {
                if (day <= today) chooseDate(day);
              }}
            >
              <span>{Number(day.slice(-2))}</span>
              <span className="calendar-day-marks" aria-hidden="true">
                {(hasRecords || noted) && <span className="record-dot" />}
                {collected && <span className="material-dot" />}
                {planned && <span className="plan-dot" />}
              </span>
            </button>
          );
        })}
      </div>
      <div className="calendar-legend" aria-label="日历标记说明">
        <span>
          <i className="legend-record" />
          有记录或回顾
        </span>
        <span>
          <i className="legend-material" />
          可整理
        </span>
        <span>
          <i className="legend-plan" />
          有规划
        </span>
      </div>
    </section>
  );
}
