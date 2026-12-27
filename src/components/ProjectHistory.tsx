import { useMemo, type ReactNode } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";
import {
  projectBatch,
  projectHistory,
  projectTimeline,
} from "../project-progress";
import type { WorkspaceContext } from "../useWorkspace";
import { DraftHistory } from "./DraftHistory";
import { WorkRow } from "./Progress";
import { DayLink } from "./DayLink";

export function ProjectHistory({
  store,
  chooseDate,
  projectSearch: search,
  setProjectSearch: setSearch,
  projectId,
  workContext,
  view,
  setView,
  reading,
  updateReading,
  safely,
  openRecord,
  selectedId,
  unavailable,
  hasCorrection,
  children,
}: Pick<
  WorkspaceContext,
  | "store"
  | "workContext"
  | "projectId"
  | "safely"
  | "openRecord"
  | "chooseDate"
  | "projectSearch"
  | "setProjectSearch"
> & {
  view: WorkspaceContext["projectView"];
  setView: WorkspaceContext["setProjectView"];
  reading: WorkspaceContext["projectReading"];
  updateReading: WorkspaceContext["updateProjectReading"];
  selectedId?: string;
  unavailable: boolean;
  hasCorrection: boolean;
  children: ReactNode;
}) {
  const active = view === "全部历程";
  const timeline = useMemo(
    () =>
      active && !unavailable
        ? projectTimeline(store, projectId, workContext)
        : [],
    [active, unavailable, store, projectId, workContext],
  );
  const history = useMemo(
    () => projectHistory(timeline, reading, search),
    [timeline, reading, search],
  );
  const filtered = !!(history.month || search.trim());
  const chooseMonth = (historyMonth: string) => {
    safely(() => updateReading({ historyMonth, workLimit: projectBatch }));
  };
  return (
    <>
      <div className="project-record-toolbar">
        <div
          className="segmented project-view-switch"
          role="group"
          aria-label="项目阅读方式"
        >
          {(["全部历程", "事项主线"] as const).map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => {
                if (view !== v) safely(() => setView(v));
              }}
            >
              {v === "全部历程" ? "全部记录" : "记录分组"}
            </button>
          ))}
        </div>
        {active && timeline.length > 0 && (
          <>
            <label className="search project-record-search">
              <MagnifyingGlass aria-hidden="true" />
              <input
                type="search"
                aria-label="在项目内查找"
                value={search}
                placeholder="查找标题或正文"
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Escape" &&
                    search &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== 229
                  ) {
                    e.preventDefault();
                    setSearch("");
                  }
                }}
              />
            </label>
            <select
              className="history-locator"
              aria-label="定位项目月份"
              value={history.month}
              onChange={(e) => chooseMonth(e.target.value)}
            >
              <option value="">
                {search.trim() ? "全部月份" : "最近月份"}
              </option>
              {history.months.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      {active ? (
        <>
          {hasCorrection && (
            <p className="muted">
              部分结论已有后续更正，请核对当前说明。原文已保留。
            </p>
          )}
          {filtered && (
            <div className="history-feedback">
              <span role="status">
                {history.count
                  ? `找到 ${history.count} 件事项`
                  : "没有符合条件的记录。"}
              </span>
              <button
                className="text-button"
                onClick={() => {
                  setSearch("");
                  if (history.month) chooseMonth("");
                }}
              >
                清除筛选
              </button>
            </div>
          )}
          <section className="timeline">
            {history.days.map((day) => (
              <section className="project-history-day" key={day.date}>
                <h4>
                  <DayLink date={day.date} chooseDate={chooseDate} />
                </h4>
                <div className="record-list">
                  {day.groups.map((group) => (
                    <WorkRow
                      key={group.id}
                      store={store}
                      context={workContext}
                      group={group}
                      selectedId={selectedId}
                      onOpen={(record) =>
                        openRecord(
                          record,
                          history.sequence,
                          search.trim()
                            ? { kind: "project", text: search }
                            : undefined,
                        )
                      }
                    />
                  ))}
                </div>
              </section>
            ))}
            {!timeline.length && !unavailable && (
              <p>此项目暂无记录，可以添加记录，或整理当天的工作。</p>
            )}
            {history.hasMore ? (
              <button
                className="text-button"
                onClick={() =>
                  updateReading({
                    workLimit:
                      (reading.workLimit || projectBatch) + projectBatch,
                  })
                }
              >
                加载更多事项（已显示 {history.shown} / {history.count}）
              </button>
            ) : (
              history.hasEarlier && (
                <button
                  className="text-button"
                  onClick={() =>
                    updateReading({
                      monthLimit: reading.monthLimit + 3,
                      workLimit:
                        (reading.workLimit || projectBatch) + projectBatch,
                    })
                  }
                >
                  加载更早
                </button>
              )
            )}
          </section>
          {!filtered && (
            <DraftHistory
              projectId={projectId}
              store={store}
              workContext={workContext}
              selectedId={selectedId}
              openRecord={openRecord}
            />
          )}
        </>
      ) : (
        children
      )}
    </>
  );
}
