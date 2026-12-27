import {
  ArrowRight,
  CaretLeft,
  CaretRight,
  MagnifyingGlass,
} from "@phosphor-icons/react";
import { IconButton, Action } from "../components/Controls";
import { DateJump } from "../components/DateJump";
import { CopyTextButton } from "../components/CopyTextButton";
import { WorkRow } from "../components/Progress";
import { LibraryNotice } from "../components/LibraryNotice";
import { useMemo } from "react";
import { DayLink } from "../components/DayLink";
import { PeriodReviewPanel } from "../components/PeriodReviewPanel";
import {
  lessonPreview,
  retrospectiveDays,
  filterRetrospectiveDays,
  sliceRetrospectiveDays,
} from "../retrospective";
import { projectDisplayOrder, projectLabelMap } from "../project-display";
import { ProjectPicker } from "../components/ProjectPicker";
import { historicalNextByProject, periodRange } from "../model";
import { reviewOffset, type ReviewPeriod } from "../review-navigation";
import { periodRecordsText, reviewText } from "../review-text";
import type { WorkspaceContext } from "../useWorkspace";
import { formatDate, nearbyDate } from "../workspace-runtime";

function periodCaption(period: ReviewPeriod, start: string, end: string) {
  const year = start.slice(0, 4) + "年";
  if (period === "年") return year;
  if (period === "月") return year + Number(start.slice(5, 7)) + "月";
  return `${formatDate(start)} — ${nearbyDate(end, start)}`;
}

export function RetrospectivePage({
  chooseDate,
  drawer,
  offset,
  period,
  safely,
  setOffset,
  reviewFilters,
  setReviewFilters,
  setPeriod,
  openProject,
  store,
  workContext,
  today,
  openRecord,
  libraryFailure,
  panelEditing,
  refreshSettings,
  capture,
  commitPersonal,
  safelyPersonal,
  registerEditor,
  currentLibraryId,
  reviewLimit,
  setReviewLimit,
}: Pick<
  WorkspaceContext,
  | "chooseDate"
  | "drawer"
  | "offset"
  | "period"
  | "safely"
  | "setOffset"
  | "reviewFilters"
  | "setReviewFilters"
  | "setPeriod"
  | "openProject"
  | "store"
  | "workContext"
  | "today"
  | "openRecord"
  | "libraryFailure"
  | "panelEditing"
  | "refreshSettings"
  | "capture"
  | "commitPersonal"
  | "safelyPersonal"
  | "registerEditor"
  | "currentLibraryId"
  | "reviewLimit"
  | "setReviewLimit"
>): React.ReactElement | null {
  const {
    project: filterProject,
    month: filterMonth,
    search,
    newestFirst,
  } = reviewFilters;
  function changeFilters(patch: Partial<typeof reviewFilters>) {
    setReviewFilters((previous) => ({ ...previous, ...patch }));
    setReviewLimit(200);
  }
  const [start, end] = periodRange(period, offset, today);
  const saved = store.periodReviews?.[`${period}:${start}`];
  const labels = useMemo(
    () => projectLabelMap(store.projects),
    [store.projects],
  );
  const projects = useMemo(
    () => projectDisplayOrder(store.projects),
    [store.projects],
  );
  const allDays = useMemo(
    () => retrospectiveDays(store, start, end, "", "", "", workContext),
    [store, start, end, workContext],
  );
  const months = useMemo(
    () => [...new Set(allDays.map((day) => day.date.slice(0, 7)))],
    [allDays],
  );
  const selectedMonth =
    period === "年" && months.includes(filterMonth) ? filterMonth : "";
  const days = useMemo(() => {
    const matching = filterRetrospectiveDays(
      allDays,
      filterProject,
      selectedMonth,
      search,
    );
    return newestFirst ? [...matching].reverse() : matching;
  }, [allDays, filterProject, selectedMonth, search, newestFirst]);
  const shownDays = useMemo(
    () => sliceRetrospectiveDays(days, reviewLimit),
    [days, reviewLimit],
  );
  const workCount = useMemo(
    () =>
      days.reduce(
        (count, day) =>
          count + day.projects.reduce((sum, p) => sum + p.works.length, 0),
        0,
      ),
    [days],
  );
  const sequence = useMemo(
    () =>
      days.flatMap((day) =>
        day.projects.flatMap((project) =>
          project.works.flatMap((work) => work.records.map((r) => r.id)),
        ),
      ),
    [days],
  );
  const filtered = !!(filterProject || selectedMonth || search.trim());
  const lessons = useMemo(
    () =>
      Object.entries(store.notes)
        .filter(([d, note]) => d >= start && d <= end && note?.lesson?.trim())
        .sort(([a], [b]) => a.localeCompare(b)),
    [store.notes, start, end],
  );
  const nextByProject = useMemo(
    () => historicalNextByProject(store, end),
    [store, end],
  );
  const nextProjects = useMemo(() => {
    const ids = new Set(
      allDays.flatMap((day) => day.projects.map((p) => p.id)),
    );
    return projects.filter((p) => ids.has(p.id) && nextByProject.has(p.id));
  }, [projects, allDays, nextByProject]);
  const hasContext = !!(lessons.length || nextProjects.length);
  function selectPeriod(mode: ReviewPeriod, next: number) {
    if (period === mode && offset === next) return;
    safely(() => {
      setPeriod(mode);
      setOffset(next);
      setReviewFilters((previous) => ({ ...previous, month: "" }));
    });
  }
  function clearFilters() {
    changeFilters({ project: "", month: "", search: "" });
  }
  if (libraryFailure && !panelEditing)
    return (
      <>
        <header className="page-header">
          <h1>回望</h1>
        </header>
        <LibraryNotice
          failure={libraryFailure}
          reload={refreshSettings}
          path={capture?.config.library}
        />
      </>
    );
  return (
    <>
      <header className="page-header review-header">
        <div className="review-toolbar">
          <h1>回望</h1>
          <div className="segmented" role="group" aria-label="回望周期">
            {(["周", "月", "年"] as const).map((p) => (
              <button
                key={p}
                aria-pressed={p === period}
                onClick={() => selectPeriod(p, 0)}
              >
                {p}
              </button>
            ))}
          </div>
          <div
            className="range-controls"
            role="group"
            aria-label="选择回望日期"
          >
            <IconButton
              label="上一周期"
              onClick={() => selectPeriod(period, offset - 1)}
            >
              <CaretLeft />
            </IconButton>
            <DateJump
              label="跳转回望日期"
              caption={periodCaption(period, start, end)}
              value={offset === 0 ? today : start}
              maximum={today}
              jump={(target) =>
                selectPeriod(period, reviewOffset(period, target, today))
              }
            />
            <IconButton
              label="下一周期"
              disabled={offset >= 0}
              onClick={() => selectPeriod(period, offset + 1)}
            >
              <CaretRight />
            </IconButton>
            {offset !== 0 && (
              <button
                className="text-button"
                onClick={() => selectPeriod(period, 0)}
              >
                回到本{period}
              </button>
            )}
          </div>
        </div>
      </header>
      <div className="review-tools">
        {!panelEditing && (
          <div className="review-filters" role="group" aria-label="筛选进展">
            <ProjectPicker
              allowAll
              label="筛选项目"
              selected={filterProject}
              projects={store.projects}
              choose={(project) => changeFilters({ project })}
            />
            {period === "年" && (
              <select
                aria-label="定位月份"
                value={selectedMonth}
                onChange={(e) => {
                  changeFilters({ month: e.target.value });
                }}
              >
                <option value="">全年</option>
                {months.map((m) => (
                  <option value={m} key={m}>
                    {Number(m.slice(5))}月
                  </option>
                ))}
              </select>
            )}
            <label className="search review-search">
              <MagnifyingGlass aria-hidden="true" />
              <input
                type="search"
                aria-label="查找记录"
                placeholder="查找标题"
                title="查找事项或记录标题"
                onKeyDown={(e) => {
                  if (
                    e.key === "Escape" &&
                    search &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== 229
                  ) {
                    e.preventDefault();
                    changeFilters({ search: "" });
                  }
                }}
                value={search}
                onChange={(e) => {
                  changeFilters({ search: e.target.value });
                }}
              />
            </label>
          </div>
        )}
        {!panelEditing && filtered && (
          <button className="text-button" onClick={clearFilters}>
            清除筛选
          </button>
        )}
        {!panelEditing && sequence.length > 0 && !libraryFailure && (
          <CopyTextButton
            key={JSON.stringify([
              period,
              start,
              filterProject,
              selectedMonth,
              search,
              newestFirst,
            ])}
            label={filtered ? "复制筛选记录" : "复制本期记录"}
            hint="复制全部匹配事项的记录标题、类型和变化，略去已否定或替代的内容"
            build={() =>
              periodRecordsText(
                store,
                workContext,
                sequence,
                { period, start, end },
                filtered,
              )
            }
          />
        )}
        <PeriodReviewPanel
          key={currentLibraryId + period + start}
          store={store}
          workContext={workContext}
          period={period}
          start={start}
          end={end}
          readingActions={
            saved &&
            (saved.text.trim() || saved.references.length > 0) &&
            !libraryFailure ? (
              <CopyTextButton
                key={saved.updatedAt}
                label="复制回望"
                hint="复制已保存的回望正文和有效引用标题，独立于记录筛选"
                build={() => reviewText(store, workContext, saved)}
              />
            ) : null
          }
          commit={commitPersonal}
          safely={safelyPersonal}
          registerEditor={registerEditor}
          openRecord={openRecord}
        />
      </div>
      {!panelEditing && (
        <div
          className={`review-layout ${hasContext ? "" : "review-records-only"}`}
        >
          <section className="review-section">
            <div className="review-list-head">
              <h2>本期记录</h2>
              <select
                aria-label="日期顺序"
                value={newestFirst ? "recent" : "oldest"}
                onChange={(e) =>
                  changeFilters({ newestFirst: e.target.value === "recent" })
                }
              >
                <option value="oldest">从早到晚</option>
                <option value="recent">从近到远</option>
              </select>
            </div>
            {!days.length && (
              <p className="muted" role="status">
                {filtered ? "没有符合筛选条件的进展。" : "这段时间还没有记录。"}
              </p>
            )}
            {shownDays.map(({ date, projects }) => (
              <section className="review-day" key={date}>
                <h3>
                  <DayLink date={date} chooseDate={chooseDate} />
                </h3>
                {projects.map((p) => (
                  <section className="review-group" key={p.id}>
                    <h4>
                      {p.id === "unassigned" ? (
                        p.name
                      ) : (
                        <button
                          title={labels.get(p.id) || p.name}
                          data-reading-link={`project:${date}:${p.id}`}
                          onClick={() => openProject(p.id)}
                        >
                          {labels.get(p.id) || p.name}
                        </button>
                      )}
                    </h4>
                    <div className="record-list">
                      {p.works.map((w) => (
                        <WorkRow
                          key={w.id}
                          store={store}
                          context={workContext}
                          group={w}
                          selectedId={drawer?.record.id}
                          onOpen={(record) => openRecord(record, sequence)}
                          summaryInDetails
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </section>
            ))}
            {workCount > 200 && (
              <small>
                已显示 {Math.min(reviewLimit, workCount)} / {workCount} 件事项
              </small>
            )}
            {workCount > reviewLimit && (
              <Action onClick={() => setReviewLimit(reviewLimit + 200)}>
                加载更多事项
              </Action>
            )}
          </section>
          {hasContext && (
            <aside className="review-aside">
              {!!lessons.length && (
                <details className="review-context" open>
                  <summary>每日心得</summary>
                  {lessons.map(([d, n]) => (
                    <div className="review-note" key={d}>
                      <details>
                        <summary>
                          <span className="review-lesson-heading">
                            <span>{formatDate(d)}</span>
                            <span className="review-lesson-preview">
                              {lessonPreview(n!.lesson!)}
                            </span>
                          </span>
                          <CaretRight size={15} />
                        </summary>
                        <p>{n!.lesson}</p>
                        <button
                          className="text-button"
                          onClick={() => chooseDate(d)}
                          data-reading-link={`note:${d}`}
                        >
                          查看这一天
                          <ArrowRight />
                        </button>
                      </details>
                    </div>
                  ))}
                </details>
              )}
              {!!nextProjects.length && (
                <details className="review-context">
                  <summary>当时记录的下一步</summary>
                  <p className="muted">用于回顾，不代表当前仍需执行。</p>
                  {nextProjects.map((p) => (
                    <div className="review-note" key={p.id}>
                      <details>
                        <summary>
                          <h3>{labels.get(p.id)}</h3>
                          <CaretRight size={15} />
                        </summary>
                        <p>{nextByProject.get(p.id)}</p>
                        <button
                          className="text-button"
                          onClick={() => openProject(p.id)}
                          data-reading-link={`next:${p.id}`}
                        >
                          进入项目
                          <ArrowRight />
                        </button>
                      </details>
                    </div>
                  ))}
                </details>
              )}
            </aside>
          )}
        </div>
      )}
    </>
  );
}
