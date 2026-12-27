import { ArrowUpRight, Notebook, X } from "@phosphor-icons/react";
import { DayNotes } from "../components/DayNotes";
import { DayWorkList } from "../components/DayWorkList";
import { DraftHistory } from "../components/DraftHistory";
import { QuickComposer } from "../components/QuickComposer";
import { RecentDays } from "../components/RecentDays";
import { Action, IconButton } from "../components/Controls";
import { LibraryNotice } from "../components/LibraryNotice";
import { isReadableRecord } from "../model";
import { canRestore } from "../personal-actions";
import type { WorkspaceContext } from "../useWorkspace";
import { DayActivity } from "../components/DayActivity";
import { CopyTextButton } from "../components/CopyTextButton";
import { dayRecordsText } from "../review-text";

export function TodayPage(context: WorkspaceContext) {
  const {
    currentLibraryId,
    capture,
    date,
    day,
    workContext,
    readingDay: { groups, sequence },
    libraryFailure,
    needsLibraryInitialization,
    initializeLibrary,
    initializingLibrary,
    beginNote,
    noteEdit,
    notify,
    openRecord,
    records,
    refreshSettings,
    restoreDay,
    store,
    today,
    lastOrganized,
    dismissOrganized,
    drawer,
  } = context;
  const inline = drawer?.mode === "add" && !!drawer.inline;
  const listProps = {
    store,
    workContext,
    openRecord,
    selectedId: drawer?.mode === "add" ? undefined : drawer?.record.id,
  };
  const organizedIds = new Set(
    lastOrganized && lastOrganized.date === date ? lastOrganized.recordIds : [],
  );
  const organizedRecords = organizedIds.size
    ? store.records.filter((r) => organizedIds.has(r.id) && isReadableRecord(r))
    : [];
  const writable = !libraryFailure && !needsLibraryInitialization;
  const notes = store.notes[date];
  const hasNotes = !!(notes?.lesson?.trim() || notes?.tomorrow?.trim());
  return (
    <>
      {(writable || inline) && <QuickComposer {...context} />}
      {writable && !context.project && !inline && (
        <section className="first-project">
          <h2>为第一条记录选择归属</h2>
          <Action
            ink
            onClick={() =>
              context.safely(() =>
                context.setProjectForm({ name: "", original: "" }),
              )
            }
          >
            新建项目
          </Action>
        </section>
      )}
      {needsLibraryInitialization && (
        <section className="library-error">
          <h2>建立你的第一份资料库</h2>
          <p>
            选择一个文件夹保存记录。可以直接手写使用；需要采集工作进展时，再到设置连接
            Codex。
          </p>
          <Action
            ink
            disabled={initializingLibrary}
            onClick={initializeLibrary}
          >
            {initializingLibrary ? "正在建立…" : "创建或选择资料库"}
          </Action>
        </section>
      )}
      {libraryFailure && !needsLibraryInitialization && (
        <LibraryNotice
          failure={libraryFailure}
          reload={refreshSettings}
          path={capture?.config?.library}
          editing={!!noteEdit || inline}
        >
          <button
            className="text-button"
            onClick={() =>
              window.jinjingtai
                ?.maintenance("open-state", currentLibraryId)
                .catch(() => notify("无法打开资料配置目录，请检查磁盘位置。"))
            }
          >
            打开资料配置目录
          </button>
        </LibraryNotice>
      )}
      {!needsLibraryInitialization && (
        <DayActivity {...context}>
          {writable && !noteEdit && !hasNotes && (
            <button className="text-button begin-note" onClick={beginNote}>
              <Notebook aria-hidden="true" />
              写下心得或下一步
            </button>
          )}
          {writable &&
            !drawer &&
            !noteEdit &&
            records.some((record) => !workContext.corrections.has(record)) && (
              <CopyTextButton
                key={date}
                label="复制当天记录"
                hint="按页面顺序复制当天已保存的标题、类型和变化。略去已否定或替代的内容，不含依据、附件和心得"
                build={() => dayRecordsText(store, workContext, sequence, date)}
              />
            )}
        </DayActivity>
      )}
      {!libraryFailure && store.plans?.[date]?.trim() && (
        <details
          className="daily-plan"
          key={date}
          open={date === today || undefined}
        >
          <summary>当日规划</summary>
          <p>{store.plans[date]}</p>
        </details>
      )}
      {organizedRecords.length > 0 && (
        <div className="organizing-result" role="status">
          <span>本次更新 {organizedRecords.length} 条记录</span>
          <button
            className="text-button"
            onClick={() =>
              openRecord(
                organizedRecords[0],
                organizedRecords.map((r) => r.id),
              )
            }
          >
            查看更新
          </button>
          <IconButton label="关闭整理结果" onClick={dismissOrganized}>
            <X />
          </IconButton>
        </div>
      )}
      {records.length > 0 && (
        <section className="progress-section">
          {groups.map((g) => (
            <section className="project-group" key={g.id}>
              <div className="work-project-head">
                <h2>
                  {g.id !== "unassigned" ? (
                    <button
                      className="project-shortcut"
                      data-reading-link={`project:${g.id}`}
                      onClick={() => context.openProject(g.id)}
                      title={"打开项目 · " + g.name}
                    >
                      <span>{g.name}</span>
                      <ArrowUpRight size={15} aria-hidden="true" />
                    </button>
                  ) : (
                    g.name
                  )}
                </h2>
              </div>
              <div className="project-entries">
                <DayWorkList
                  key={date}
                  group={g}
                  sequence={sequence}
                  {...listProps}
                />
              </div>
            </section>
          ))}
        </section>
      )}
      {writable && !records.length && !day.issueCount && (
        <div className="empty-day" data-day-state={day.state}>
          {day.noChangeTurns && !day.materialCount ? (
            <p>本日收到的工作记录暂无新增变化。</p>
          ) : !context.recordDays.length &&
            !day.materialCount &&
            context.project ? (
            <p>写下第一条记录，按 Enter 保存。也可以添加结果和下一步。</p>
          ) : null}
        </div>
      )}
      {(noteEdit || (writable && hasNotes)) && (
        <DayNotes
          notes={notes || { lesson: "", tomorrow: "" }}
          edit={noteEdit}
          onBegin={beginNote}
          onChange={context.setNoteEdit}
          onCancel={() => context.safely(() => {})}
          onSave={context.saveNote}
        />
      )}
      {writable && !records.length && <RecentDays {...context} />}
      <DraftHistory key={date} date={date} {...listProps} />
      {store.records.some((r) => r.date === date && canRestore(r)) && (
        <button
          className="text-button restore"
          onClick={() => restoreDay(date)}
        >
          恢复本日移除的记录
        </button>
      )}
    </>
  );
}
