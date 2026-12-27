import test from "node:test";
import assert from "node:assert/strict";
import {
  anchoredOffset,
  readingLocation,
  workdayDelay,
} from "../src/reading-location.ts";
import { periodRange, workingDay } from "../src/model.ts";

test("损坏的嵌套阅读偏好逐项回退，保留同库可用的日期、分组与滚动位置", () => {
  const result = readingLocation(
    {
      page: "项目",
      workbenchView: "日历",
      date: "2026-02-30",
      calendarDate: "2026-02-28",
      period: "月",
      offset: -1e12,
      positions: { usable: 100.25, bad: -1, other: {} },
      projectReading: {
        a: {
          view: "事项主线",
          historyMonth: "2026-13",
          recentLimit: "20",
          monthLimit: 9,
          threads: { ok: { open: true, limit: 150 }, bad: null },
        },
        b: null,
      },
      reviewReading: {
        "周:2026-01-19": 400,
        "月:2026-01-01": -1,
        invalid: 700,
      },
    },
    "2026-01-31",
  );
  assert.equal(result.date, undefined);
  assert.equal(result.calendarDate, "2026-02-28");
  assert.equal(result.offset, 0);
  assert.equal(result.workbenchView, "日历");
  assert.deepEqual(result.positions, { usable: 100.25 });
  assert.deepEqual(result.projectReading.a, {
    view: "事项主线",
    historyMonth: "",
    recentLimit: 20,
    monthLimit: 9,
    threads: {
      ok: { open: true, limit: 150 },
      bad: { open: false, limit: 50 },
    },
  });
  assert.equal(result.projectReading.b.monthLimit, 3);
  assert.deepEqual(result.reviewReading, {
    "周:2026-01-19": 400,
    "月:2026-01-01": 200,
  });
  assert.equal(
    readingLocation({ calendarDate: "2026-03-01" }, "2026-01-31").calendarDate,
    undefined,
  );
});

test("重开仅让上次的当日跟进新工作日，月历另选的历史和未来日期不移动", () => {
  const workday = "2026-12-31";
  const today = "2027-01-03";
  const past = "2026-12-28";
  const plan = "2027-01-18";
  const restored = readingLocation(
    { date: workday, calendarDate: plan, workday },
    today,
  );
  assert.equal(restored.date, today);
  assert.equal(restored.calendarDate, plan);
  const separate = readingLocation(
    { date: past, calendarDate: workday, workday },
    today,
  );
  assert.equal(separate.date, past);
  assert.equal(separate.calendarDate, today);
  assert.equal(readingLocation({ date: workday }, today).date, workday);
  assert.equal(
    readingLocation({ date: "2026-02-30", workday: "2026-02-30" }, today).date,
    undefined,
  );
});

test("跨年重开按已选历史周期恢复，默认本期随工作日更新，旧偏好和损坏日期单独回退", () => {
  const today = "2027-02-01";
  for (const period of ["周", "月", "年"]) {
    const [reviewStart] = periodRange(period, -1, "2025-12-31");
    const key = period + ":" + reviewStart;
    const restored = readingLocation(
      {
        page: "回望",
        period,
        offset: -1,
        reviewStart,
        positions: { ["回望:" + key]: 803 },
        reviewReading: { [key]: 600 },
      },
      today,
    );
    const [start] = periodRange(restored.period, restored.offset, today);
    assert.equal(start, reviewStart);
    assert.equal(restored.reviewReading[period + ":" + start], 600);
    assert.equal(restored.positions["回望:" + period + ":" + start], 803);
    assert.equal(readingLocation({ period, offset: 0 }, today).offset, 0);
    for (const invalid of [undefined, "2026-02-30", "2026-01-02", "2028-02-01"])
      assert.equal(
        readingLocation({ period, offset: -2, reviewStart: invalid }, today)
          .offset,
        -2,
      );
  }
});

test("上海凌晨四点跨周、月、年时，编辑中的周期和引用范围不漂移", () => {
  const before = Date.parse("2023-12-31T19:59:59.850Z");
  const after = before + workdayDelay(before);
  assert.equal(workdayDelay(before), 150);
  assert.equal(workdayDelay(after), 86400000);
  assert.equal(workingDay(before), "2023-12-31");
  assert.equal(workingDay(after), "2024-01-01");
  for (const period of ["周", "月", "年"]) {
    for (const offset of [0, -2]) {
      const selection = { anchor: workingDay(before), offset };
      for (const day of [workingDay(after), "2024-03-01"]) {
        assert.deepEqual(
          periodRange(period, anchoredOffset(period, selection, day), day),
          periodRange(period, offset, selection.anchor),
        );
      }
    }
  }
});
