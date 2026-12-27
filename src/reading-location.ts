import { isValidDay } from "./day-state.ts";
import { periodRange, planningLimit } from "./model.ts";
import { reviewOffset, type ReviewPeriod } from "./review-navigation.ts";
import type { Page } from "./workspace-runtime";

export type ProjectReading = {
  historyMonth: string;
  monthLimit: number;
  recentLimit: number;
  workLimit?: number;
  view?: "事项主线" | "全部历程";
  threads?: Record<string, { open: boolean; limit: number }>;
};
export const defaultProjectReading: ProjectReading = {
  historyMonth: "",
  monthLimit: 3,
  recentLimit: 20,
};

function dictionary(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function count(value: unknown, minimum: number) {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= minimum
    ? value
    : minimum;
}

/** Only a date known to have been the current workday follows the clock.
 * Older preferences have no anchor, so keep their explicit selection. */
export function restoredDay(
  date: unknown,
  workday: unknown,
  today: string,
  maximum = today,
) {
  if (!isValidDay(date, maximum)) return undefined;
  return date === workday && date < today ? today : date;
}

function projectReading(value: unknown): ProjectReading {
  const row = dictionary(value);
  const workLimit = count(row.workLimit, 200);
  const threads = Object.entries(dictionary(row.threads)).map(([id, raw]) => {
    const thread = dictionary(raw);
    return [id, { open: thread.open === true, limit: count(thread.limit, 50) }];
  });
  return {
    historyMonth:
      typeof row.historyMonth === "string" &&
      isValidDay(row.historyMonth + "-01")
        ? row.historyMonth
        : "",
    monthLimit: count(row.monthLimit, defaultProjectReading.monthLimit),
    recentLimit: count(row.recentLimit, defaultProjectReading.recentLimit),
    ...(workLimit > 200 ? { workLimit } : {}),
    view: row.view === "事项主线" ? row.view : "全部历程",
    threads: Object.fromEntries(threads),
  };
}

/** Preferences are optional hints. Never trust them as authoritative dates,
 * page sizes, project data, or a second copy of the user's text. */
export function readingLocation(raw: unknown, today: string) {
  const value = dictionary(raw);
  const pages: Page[] = ["今日", "日历", "项目", "回望", "设置"];
  const page = pages.find((item) => item === value.page) ?? "今日";
  const period: ReviewPeriod =
    value.period === "年" || value.period === "月" ? value.period : "周";
  // Earlier versions only persisted an offset. From now on keep a chosen
  // historical interval fixed across reopens, while “本周 / 月 / 年” follows today.
  const historicalStart = value.reviewStart;
  const offset =
    isValidDay(historicalStart, today) &&
    periodRange(period, 0, historicalStart)[0] === historicalStart
      ? reviewOffset(period, historicalStart, today)
      : typeof value.offset === "number" &&
          Number.isSafeInteger(value.offset) &&
          value.offset <= 0 &&
          isValidDay(periodRange(period, value.offset, today)[0])
        ? value.offset
        : 0;
  const project: Record<string, ProjectReading> = Object.fromEntries(
    Object.entries(dictionary(value.projectReading)).map(([id, item]) => [
      id,
      projectReading(item),
    ]),
  );
  const review = Object.entries(dictionary(value.reviewReading)).filter(
    ([key]) => /^[周月年]:/.test(key) && isValidDay(key.slice(2)),
  );
  const positions = Object.entries(dictionary(value.positions)).filter(
    ([, top]) => typeof top === "number" && Number.isFinite(top) && top >= 0,
  );
  return {
    page,
    readerWidth:
      typeof value.readerWidth === "number" &&
      Number.isInteger(value.readerWidth) &&
      value.readerWidth >= 400 &&
      value.readerWidth <= 900
        ? value.readerWidth
        : undefined,
    workbenchView:
      page === "日历" || (page !== "今日" && value.workbenchView === "日历")
        ? ("日历" as const)
        : ("今日" as const),
    date: restoredDay(value.date, value.workday, today),
    calendarDate: restoredDay(
      value.calendarDate,
      value.workday,
      today,
      planningLimit(today),
    ),
    projectReading: project,
    period,
    offset,
    reviewReading: Object.fromEntries(
      review.map(([key, size]) => [key, count(size, 200)]),
    ) as Record<string, number>,
    positions: Object.fromEntries(positions) as Record<string, number>,
  };
}

/** Keep a review on the chosen calendar interval when a workday changes
 * during editing. Its component and draft are keyed by the interval start. */
export function anchoredOffset(
  period: ReviewPeriod,
  selection: { anchor: string; offset: number },
  today: string,
) {
  return selection.anchor === today
    ? selection.offset
    : Math.min(
        0,
        selection.offset + reviewOffset(period, selection.anchor, today),
      );
}

export function workdayDelay(now: number) {
  const day = 86400000;
  // 04:00 Asia/Shanghai is 20:00 UTC on the previous calendar day.
  return day - ((now + 4 * 3600000) % day);
}
