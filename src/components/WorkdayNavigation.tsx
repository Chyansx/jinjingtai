import {
  CaretLeft,
  CaretRight,
  ArrowLineLeft,
  ArrowLineRight,
} from "@phosphor-icons/react";
import { adjacentDays, isValidDay } from "../day-state";
import { planningLimit, shiftDate, shiftMonth } from "../model";
import { formatDate } from "../workspace-runtime";
import type { WorkspaceContext } from "../useWorkspace";
import { IconButton } from "./Controls";
import { DateJump } from "./DateJump";

export function WorkdayNavigation({
  page,
  date,
  calendarDate,
  today,
  go,
  safely,
  setCalendarDate,
  chooseDate,
  recordDays,
  libraryFailure,
}: Pick<
  WorkspaceContext,
  | "page"
  | "date"
  | "calendarDate"
  | "today"
  | "go"
  | "safely"
  | "setCalendarDate"
  | "chooseDate"
  | "recordDays"
  | "libraryFailure"
>) {
  const calendar = page === "日历";
  const selected = calendar ? calendarDate : date;
  const maximum = calendar ? planningLimit(today) : today;
  const { previous, next } = adjacentDays(recordDays, selected);
  const canAdvance = calendar
    ? selected.slice(0, 7) < maximum.slice(0, 7)
    : selected < maximum;
  function advance(delta: number) {
    const target = calendar
      ? shiftMonth(selected, delta)
      : shiftDate(selected, delta);
    jump(target > maximum ? maximum : target);
  }
  function jump(target: string | null) {
    if (!isValidDay(target, maximum) || target === selected) return;
    if (calendar) safely(() => setCalendarDate(target));
    else chooseDate(target);
  }
  const weekday =
    "星期" + "日一二三四五六"[new Date(selected + "T12:00:00").getDay()];
  const nearby = (day: string) =>
    day.slice(0, 4) === selected.slice(0, 4)
      ? `${Number(day.slice(5, 7))}月${Number(day.slice(-2))}日`
      : formatDate(day);
  return (
    <header
      className={`workday-toolbar ${calendar ? "" : "today-header"}`}
      aria-label={
        calendar ? "日历" : selected === today ? "今日记录" : "本日记录"
      }
    >
      <h1>
        <DateJump
          label="跳转日期"
          caption={
            <>
              <span className="date-year">{selected.slice(0, 4)}年</span>
              {Number(selected.slice(5, 7))}月
              {!calendar && (
                <>
                  {Number(selected.slice(-2))}日
                  <span className="weekday">{weekday}</span>
                </>
              )}
            </>
          }
          value={selected}
          maximum={maximum}
          jump={jump}
        />
      </h1>
      <div className="date-controls" role="group" aria-label="按日期浏览">
        <IconButton
          label={calendar ? "上一月" : "上一日"}
          onClick={() => advance(-1)}
        >
          <CaretLeft />
        </IconButton>
        <IconButton
          label={calendar ? "下一月" : "下一日"}
          disabled={!canAdvance}
          onClick={() => advance(1)}
        >
          <CaretRight />
        </IconButton>
      </div>
      {selected !== today && (
        <button
          className="text-button return-today"
          onClick={() => jump(today)}
        >
          回到今天
        </button>
      )}
      {!libraryFailure && (previous || next) && (
        <div
          className="record-day-links"
          role="group"
          aria-label="跳过空白日期"
        >
          <button
            className="text-button"
            aria-label="上个记录日"
            disabled={!previous}
            title={
              previous
                ? "上个记录日 · " + formatDate(previous)
                : "没有更早的记录"
            }
            onClick={() => jump(previous)}
          >
            <ArrowLineLeft aria-hidden="true" />
            <span>{selected === today ? "上次记录" : "上个记录日"}</span>
            {previous && selected === today && (
              <time dateTime={previous}>{nearby(previous)}</time>
            )}
          </button>
          <button
            className="text-button"
            aria-label="下个记录日"
            disabled={!next}
            title={next ? "下个记录日 · " + formatDate(next) : "没有更晚的记录"}
            onClick={() => jump(next)}
          >
            <span>下个记录日</span>
            <ArrowLineRight aria-hidden="true" />
          </button>
        </div>
      )}
      <div
        className="workbench-switch segmented"
        role="group"
        aria-label="工作台视图"
      >
        {(["今日", "日历"] as const).map((view) => (
          <button
            key={view}
            aria-pressed={page === view && (view === "日历" || date === today)}
            onClick={() => go(view, view === "今日")}
          >
            {view}
          </button>
        ))}
      </div>
    </header>
  );
}
