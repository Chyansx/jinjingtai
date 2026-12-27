import {
  ArrowRight,
  CaretLeft,
  CaretRight,
  FolderSimple,
  Plus,
} from "@phosphor-icons/react";
import { Action, IconButton } from "../components/Controls";
import { DayOrganizationInfo } from "../components/DayOrganizationInfo";
import { LibraryNotice } from "../components/LibraryNotice";
import { dayState, dayWasOrganized } from "../day-state";
import { planningLimit, shiftDate, visibleRecords } from "../model";
import { dayReading } from "../project-display";
import { CalendarMonth } from "../components/CalendarMonth";
import type { WorkspaceContext } from "../useWorkspace";
import { DayWorkList } from "../components/DayWorkList";
import { connected, formatDate } from "../workspace-runtime";
import { useEffect, useMemo, useRef } from "react";
export function CalendarPage({
  addRecord,
  calendarDate,
  capture,
  captureError,
  captureDays,
  workContext,
  chooseDate,
  editPlan,
  inspectDay,
  libraryFailure,
  month,
  planEdit,
  prepareDayFor,
  refreshSettings,
  safely,
  savePlan,
  setCalendarDate,
  setPlanEdit,
  store,
  today,
  openRecord,
  drawer,
  closeDrawer,
  readingDay,
  date,
  positions,
  rememberScroll,
  currentLibraryId,
}: Pick<
  WorkspaceContext,
  | "addRecord"
  | "calendarDate"
  | "capture"
  | "captureError"
  | "captureDays"
  | "workContext"
  | "chooseDate"
  | "editPlan"
  | "inspectDay"
  | "libraryFailure"
  | "month"
  | "planEdit"
  | "prepareDayFor"
  | "refreshSettings"
  | "safely"
  | "savePlan"
  | "setCalendarDate"
  | "setPlanEdit"
  | "store"
  | "today"
  | "openRecord"
  | "drawer"
  | "closeDrawer"
  | "readingDay"
  | "date"
  | "positions"
  | "rememberScroll"
  | "currentLibraryId"
>): React.ReactElement | null {
  const dayBody = useRef<HTMLDivElement>(null);
  const dayScrollKey = `${currentLibraryId}:calendar:${calendarDate}`;
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (dayBody.current)
        dayBody.current.scrollTop = positions.current[dayScrollKey] || 0;
    });
    return () => cancelAnimationFrame(frame);
  }, [dayScrollKey, positions]);
  const limit = planningLimit(today),
    future = calendarDate > today;
  const {
    groups: selectedGroups,
    sequence,
    workCount,
  } = useMemo(
    () =>
      date === calendarDate
        ? readingDay
        : dayReading(store, visibleRecords(store, calendarDate), workContext),
    [store, calendarDate, workContext, readingDay, date],
  );
  const selectedState = dayState(
    store,
    captureError ? null : capture,
    calendarDate,
    captureDays,
    workCount,
  );
  const selectedOrganized = dayWasOrganized(capture, calendarDate);
  const selectedNote = store.notes[calendarDate];
  const hasReview = !!(
    selectedNote?.lesson?.trim() || selectedNote?.tomorrow?.trim()
  );
  function selectDay(next: string, focus = false) {
    safely(() => {
      setCalendarDate(next);
      if (focus)
        requestAnimationFrame(() =>
          document
            .querySelector<HTMLButtonElement>(`[data-calendar-date="${next}"]`)
            ?.focus(),
        );
    });
  }
  return (
    <div className="calendar-layout">
      <CalendarMonth
        {...{
          month,
          calendarDate,
          today,
          store,
          captureDays,
          captureError,
          chooseDate,
          selectDay,
          limit,
        }}
      />
      <section
        className="date-preview calendar-summary"
        aria-label="所选日期内容"
      >
        {drawer && (
          <button className="text-button calendar-return" onClick={closeDrawer}>
            <CaretLeft />
            返回月历
          </button>
        )}
        <header className="calendar-summary-header">
          <div>
            <h2>
              {Number(calendarDate.slice(5, 7))}月
              {Number(calendarDate.slice(-2))}日
            </h2>
            <span>
              星期
              {"日一二三四五六"[new Date(calendarDate + "T12:00:00").getDay()]}
              {calendarDate === today ? " · 今天" : future ? " · 未来规划" : ""}
            </span>
          </div>
          <div className="calendar-arrows">
            <IconButton
              label="上一日"
              onClick={() => selectDay(shiftDate(calendarDate, -1))}
            >
              <CaretLeft />
            </IconButton>
            <IconButton
              label="下一日"
              disabled={calendarDate >= limit}
              onClick={() => selectDay(shiftDate(calendarDate, 1))}
            >
              <CaretRight />
            </IconButton>
          </div>
          {!future &&
            (workCount > 0 || hasReview || store.plans?.[calendarDate]) && (
              <Action
                data-reading-link="full-day"
                onClick={() => chooseDate(calendarDate)}
              >
                查看全天
                <ArrowRight size={15} />
              </Action>
            )}
        </header>
        <div
          className="calendar-summary-body"
          key={calendarDate}
          tabIndex={0}
          aria-label="当天事项，可独立滚动"
          ref={dayBody}
          onScroll={(e) => {
            rememberScroll(e.currentTarget.scrollTop, dayScrollKey);
          }}
        >
          {libraryFailure && planEdit && (
            <LibraryNotice
              failure={libraryFailure}
              reload={refreshSettings}
              editing
            />
          )}
          {libraryFailure && !planEdit ? (
            <section className="calendar-empty">
              <h3>资料暂不可读取</h3>
              <p>请先检查资料库，当前不能判断这一天的内容。</p>
              <Action onClick={refreshSettings}>重新读取</Action>
            </section>
          ) : future || planEdit?.date === calendarDate ? (
            <section className="future-plan">
              <h3>这一天的安排</h3>
              {planEdit && planEdit.date === calendarDate ? (
                <>
                  {!future && (
                    <p role="status">
                      工作日已切换，草稿仍保留。保存后会留在
                      {formatDate(planEdit.date)}的当日规划中。
                    </p>
                  )}
                  <textarea
                    aria-label="未来规划"
                    autoFocus
                    maxLength={10000}
                    value={planEdit.text}
                    onChange={(e) =>
                      setPlanEdit({ ...planEdit, text: e.target.value })
                    }
                  />
                  <div className="form-actions">
                    <Action onClick={() => safely(() => {})}>取消</Action>
                    <Action ink onClick={savePlan}>
                      保存规划
                    </Action>
                  </div>
                </>
              ) : (
                <>
                  {store.plans?.[calendarDate] ? (
                    <p className="calendar-plan-text">
                      {store.plans[calendarDate]}
                    </p>
                  ) : (
                    <p className="calendar-empty-copy">
                      还没有安排，写下想推进的一件事。
                    </p>
                  )}
                  <Action ink onClick={() => editPlan(calendarDate)}>
                    {store.plans?.[calendarDate] ? "编辑规划" : "写下规划"}
                  </Action>
                </>
              )}
            </section>
          ) : (
            <>
              {(selectedOrganized ||
                workCount > 0 ||
                selectedState.materialCount > 0) && (
                <div className="calendar-summary-state">
                  {selectedOrganized ? (
                    <strong>本日已整理</strong>
                  ) : (
                    workCount > 0 && <strong>{workCount}件事项</strong>
                  )}
                  {selectedOrganized ? (
                    <DayOrganizationInfo
                      count={selectedState.materialCount}
                      organize={
                        connected
                          ? () => prepareDayFor(calendarDate)
                          : undefined
                      }
                    />
                  ) : (
                    selectedState.materialCount > 0 && (
                      <button
                        className="text-button"
                        disabled={!connected}
                        onClick={() => prepareDayFor(calendarDate)}
                      >
                        可整理 {selectedState.materialCount} 条内容
                        <ArrowRight size={13} />
                      </button>
                    )
                  )}
                </div>
              )}
              {selectedState.issueCount > 0 && (
                <button
                  className="text-button calendar-issue"
                  data-reading-link="day-issues"
                  onClick={() => inspectDay(calendarDate)}
                >
                  部分记录需要检查
                </button>
              )}
              {!workCount && !hasReview && (
                <section className="calendar-empty">
                  <h3>
                    {selectedState.materialCount
                      ? "已有内容可整理"
                      : selectedState.issueCount
                        ? "记录尚不完整"
                        : selectedState.state === "unavailable" && connected
                          ? "采集状态暂不可核实"
                          : "本日暂无记录"}
                  </h3>
                  <p>
                    {selectedState.materialCount
                      ? "整理后，这一天推进的事情会显示在这里。"
                      : selectedState.issueCount
                        ? "先检查漏记、中断或待核准来源，再回看本日进展。"
                        : selectedState.state === "unavailable" && connected
                          ? "已有资料保留，可以检查连接或手动补记。"
                          : selectedState.noChangeTurns
                            ? "本日收到的工作记录暂无新增变化，也可以手动记录。"
                            : "可以添加记录，或选择其他日期。"}
                  </p>
                  {selectedState.materialCount && connected ? (
                    <Action ink onClick={() => prepareDayFor(calendarDate)}>
                      整理本日
                    </Action>
                  ) : (
                    <Action onClick={() => addRecord(calendarDate)}>
                      <Plus size={15} />
                      记录一件事
                    </Action>
                  )}
                </section>
              )}
              {selectedGroups.map((group) => (
                <section className="calendar-project" key={group.id}>
                  <h3 title={group.name}>
                    <FolderSimple size={16} />
                    <span>{group.name}</span>
                  </h3>
                  <DayWorkList
                    calendar
                    group={group}
                    sequence={sequence}
                    store={store}
                    workContext={workContext}
                    selectedId={drawer?.record.id}
                    openRecord={openRecord}
                  />
                </section>
              ))}
              {hasReview && (
                <section className="calendar-reflection">
                  {selectedNote.lesson?.trim() && (
                    <>
                      <h3>每日心得</h3>
                      <p>{selectedNote.lesson}</p>
                    </>
                  )}
                  {selectedNote.tomorrow?.trim() && (
                    <>
                      <h3>下一步</h3>
                      <p>{selectedNote.tomorrow}</p>
                    </>
                  )}
                </section>
              )}
              {store.plans?.[calendarDate] && (
                <section className="calendar-past-plan">
                  <h3>当日规划</h3>
                  <p>{store.plans[calendarDate]}</p>
                </section>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
