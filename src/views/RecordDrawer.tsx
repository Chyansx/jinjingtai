import {
  PencilSimple,
  X,
  CaretLeft,
  CaretRight,
  ArrowsInSimple,
  ArrowsOutSimple,
  ArrowBendUpLeft,
  FolderSimple,
  LinkSimple,
} from "@phosphor-icons/react";
import { Action, IconButton } from "../components/Controls";
import { ActionMenu } from "../components/ActionMenu";
import { RecordEditor } from "../components/RecordEditor";
import { ReaderDivider } from "../components/ReaderDivider";
import { useRecordMatches } from "../components/useRecordMatches";
import type { WorkspaceContext } from "../useWorkspace";
import { connected, formatDate } from "../workspace-runtime";
import { CopyTextButton } from "../components/CopyTextButton";
import { SourceDetails } from "../components/SourceDetails";
import { dayRecordsText } from "../review-text";
import { recordDraftText } from "../record-reading";
import { projectLabel } from "../project-display";
import { ReferenceHistory } from "../components/ReferenceHistory";
import { isReadableRecord, recordRelationEdges } from "../model";
export function RecordDrawer(
  context: Pick<
    WorkspaceContext,
    | "currentLibraryId"
    | "attach"
    | "changeField"
    | "drawer"
    | "drawerDirty"
    | "drawerRef"
    | "readerWidth"
    | "setReaderWidth"
    | "contentRef"
    | "returnToRecord"
    | "modalOpen"
    | "fromSearch"
    | "readingSource"
    | "editRecord"
    | "evidence"
    | "formError"
    | "canCopyDraft"
    | "drawerIndex"
    | "notify"
    | "openAttachment"
    | "removeRecord"
    | "saveDrawer"
    | "commitPersonal"
    | "setDrawer"
    | "setEvidence"
    | "store"
    | "workContext"
    | "today"
    | "drawerExpanded"
    | "setDrawerExpanded"
    | "drawerSequence"
    | "adjacentRecord"
    | "openRelatedRecord"
    | "openProject"
    | "closeDrawer"
    | "openRecordUsage"
    | "cancelRecordEdit"
  >,
): React.ReactElement | null {
  const {
    drawer,
    drawerRef,
    contentRef,
    returnToRecord,
    drawerExpanded,
    modalOpen,
    drawerSequence,
    store,
    closeDrawer,
    editRecord,
    removeRecord,
    adjacentRecord,
    setDrawerExpanded,
    openRecordUsage,
    openProject,
    openRelatedRecord,
    openAttachment,
    evidence,
    setEvidence,
    currentLibraryId,
    notify,
    cancelRecordEdit,
    formError,
  } = context;
  const matches = useRecordMatches(context);
  if (!drawer) return null;
  const r = drawer.record;
  const p = store.projects.find((p) => p.id === r.project);
  const thread = Object.values(store.threads || {}).find((t) =>
    t.recordIds.includes(r.id),
  );
  const projectName = p
    ? projectLabel(p, store.projects) + (thread ? ` · ${thread.title}` : "")
    : "";
  const relationEdges =
    drawer.mode === "view"
      ? recordRelationEdges(store, r, context.workContext)
      : [];
  const index = context.drawerIndex;
  return (
    <aside
      id="record-drawer"
      ref={drawerRef}
      style={
        context.readerWidth
          ? ({
              "--reader-width": context.readerWidth + "px",
            } as React.CSSProperties)
          : undefined
      }
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          drawer.mode !== "view" ||
          event.ctrlKey ||
          event.altKey ||
          event.metaKey ||
          event.nativeEvent.isComposing ||
          event.keyCode === 229
        )
          return;
        if (event.key === "F3" && matches?.locate) {
          event.preventDefault();
          if (!event.repeat) matches.locate(event.shiftKey);
          return;
        }
        if (event.target !== event.currentTarget) return;
        const content = contentRef.current;
        if (!content) return;
        const step = content.clientHeight - 48;
        switch (event.key) {
          case "PageDown":
            content.scrollTop += step;
            break;
          case "PageUp":
            content.scrollTop -= step;
            break;
          case "Home":
            content.scrollTop = 0;
            break;
          case "End":
            content.scrollTop = content.scrollHeight;
            break;
          default:
            return;
        }
        event.preventDefault();
      }}
      tabIndex={-1}
      inert={modalOpen}
      className={`detail-drawer ${drawerExpanded ? "reader-expanded" : ""} ${drawer.mode !== "view" ? "editing-drawer" : ""}`}
      aria-label={
        drawer.mode === "view"
          ? "记录详情"
          : drawer.mode === "add"
            ? "添加记录"
            : "编辑记录"
      }
    >
      {!drawerExpanded && <ReaderDivider {...context} />}
      <header className="drawer-header">
        {drawer.mode === "view" ? (
          <div className="reader-navigation" role="group" aria-label="连续阅读">
            {returnToRecord ? (
              <button
                className="text-button return-record"
                onClick={returnToRecord}
                aria-keyshortcuts="Alt+ArrowLeft"
                title="返回上一条打开的记录（Alt + ←）"
              >
                <ArrowBendUpLeft aria-hidden="true" />
                返回原记录
              </button>
            ) : drawerSequence.length < 2 || index < 0 ? (
              <h2>记录详情</h2>
            ) : (
              <>
                <IconButton
                  label="上一条记录"
                  aria-keyshortcuts="ArrowLeft"
                  title="上一条记录（←）"
                  disabled={index <= 0}
                  onClick={() => adjacentRecord(-1)}
                >
                  <CaretLeft />
                </IconButton>
                <span>
                  {index + 1} / {drawerSequence.length}
                </span>
                <IconButton
                  label="下一条记录"
                  aria-keyshortcuts="ArrowRight"
                  title="下一条记录（→）"
                  disabled={index >= drawerSequence.length - 1}
                  onClick={() => adjacentRecord(1)}
                >
                  <CaretRight />
                </IconButton>
              </>
            )}
            <button
              className="text-button"
              onClick={() => setDrawerExpanded(!drawerExpanded)}
            >
              {drawerExpanded ? <ArrowsInSimple /> : <ArrowsOutSimple />}
              {drawerExpanded ? "收起阅读" : "展开阅读"}
            </button>
          </div>
        ) : (
          <h2>{drawer.mode === "add" ? "添加记录" : "编辑记录"}</h2>
        )}
        <div>
          {drawer.mode !== "view" && (
            <span className="draft-state" role="status">
              {context.drawerDirty ? "尚未保存" : ""}
            </span>
          )}
          {drawer.mode === "view" && !r.supersededDraftBy && (
            <>
              <IconButton label="编辑记录" onClick={editRecord}>
                <PencilSimple />
              </IconButton>
              <ActionMenu
                key={r.id}
                name="record"
                label="记录选项"
                items={[{ label: "移除记录", perform: removeRecord }]}
              />
            </>
          )}
          <IconButton
            label="关闭详情"
            title={
              context.fromSearch
                ? "关闭并返回搜索结果（Esc）"
                : "关闭详情（Esc）"
            }
            onClick={closeDrawer}
          >
            <X />
          </IconButton>
        </div>
      </header>
      {matches?.navigation}
      <div
        ref={contentRef}
        className="drawer-content"
        key={r.id + ":" + drawer.mode}
      >
        {drawer.mode === "view" ? (
          <>
            <div className="reader-actions">
              {p && (
                <button
                  className="text-button reader-project"
                  onClick={() => openProject(p.id, thread?.id)}
                  title={projectName}
                >
                  <FolderSimple aria-hidden="true" />
                  <span>{projectName}</span>
                </button>
              )}
              {isReadableRecord(r) &&
                !context.workContext.corrections.has(r) && (
                  <CopyTextButton
                    label="复制记录"
                    hint="复制日期、项目名、类型、标题和变化，不含下一步、附件和依据"
                    build={() =>
                      dayRecordsText(store, context.workContext, [r.id], r.date)
                    }
                  />
                )}
            </div>
            <h2 className="record-title" aria-live="polite">
              {matches?.render("title") ?? r.title}
            </h2>
            <div className="detail-meta">
              <time dateTime={r.date}>{formatDate(r.date)}</time>
              <span className="kind">
                {r.kind === "未验证实现" ? "实际效果尚未验证" : r.kind}
              </span>
              {r.supersededDraftBy && <span>原始记录</span>}
              {!r.supersededDraftBy && (
                <button
                  className="text-button record-use-trigger"
                  onClick={() => openRecordUsage(r.id)}
                >
                  <LinkSimple aria-hidden="true" />
                  关联记录…
                </button>
              )}
            </div>
            <ReferenceHistory
              store={store}
              workContext={context.workContext}
              record={r}
              openRecord={openRelatedRecord}
            />
            {r.supersededDraftBy && (
              <p className="muted">
                此记录已归并到新的每日成果，原文保留供追溯。
              </p>
            )}
            {matches?.showSummary && (
              <section className="detail-section">
                <h3>摘要</h3>
                <p>{matches.render("summary")}</p>
              </section>
            )}
            {r.change.trim() && (
              <section className="detail-section">
                <h3>变化与结果</h3>
                <p>{matches?.render("change") ?? r.change}</p>
              </section>
            )}
            {r.next.trim() && (
              <section className="detail-section">
                <h3>下一步</h3>
                <p>{matches?.render("next") ?? r.next}</p>
              </section>
            )}
            {!!relationEdges.length && (
              <section className="detail-section">
                <h3>结论关系</h3>
                {relationEdges.map((link, i) => (
                  <p key={i}>
                    <span>
                      {link.incoming ? "后续" : ""}
                      {
                        (
                          {
                            supplements: "补充",
                            negates: "否定",
                            supersedes: "替代",
                          } as const
                        )[link.type]
                      }{" "}
                      ·{" "}
                    </span>
                    {link.record && isReadableRecord(link.record) ? (
                      <button
                        className="text-button"
                        onClick={() => openRelatedRecord(link.record!)}
                      >
                        {link.record.title}
                      </button>
                    ) : (
                      <span className="muted">对应记录暂不可用</span>
                    )}
                  </p>
                ))}
              </section>
            )}
            {r.attachments?.length ? (
              <section className="detail-section">
                <h3>附件</h3>
                {r.attachments.map((a) => (
                  <p key={a.id}>
                    <button
                      className="text-button"
                      onClick={() => openAttachment(a.id)}
                    >
                      {a.name}
                    </button>
                  </p>
                ))}
              </section>
            ) : null}
            <section className="detail-section detail-source-section">
              <div className="section-head">
                <h3>依据</h3>
                {r.evidence && (
                  <button
                    className="text-button"
                    onClick={() => setEvidence(!evidence)}
                  >
                    {evidence ? "收起依据" : "查看依据"}
                  </button>
                )}
              </div>
              <p>
                {r.manual
                  ? "手动补记"
                  : connected
                    ? "Codex 工作记录"
                    : "样例工作记录"}
              </p>
              {evidence && (
                <>
                  <blockquote className="evidence">
                    {matches?.render("evidence") ?? r.evidence}
                  </blockquote>
                  <SourceDetails
                    record={r}
                    currentLibraryId={currentLibraryId}
                    notify={notify}
                  />
                </>
              )}
              {!r.manual && !r.evidence && (
                <p>原始记录暂不可用，已有记录仍可编辑。</p>
              )}
            </section>
          </>
        ) : (
          <RecordEditor {...context} record={r} />
        )}
      </div>
      {drawer.mode !== "view" && (
        <footer className="drawer-footer">
          {formError && (
            <p id="record-error" className="form-error" role="alert">
              {formError}
            </p>
          )}
          {formError && context.canCopyDraft ? (
            <CopyTextButton
              label="复制草稿"
              hint="仅复制日期、类型、标题、变化与下一步，不含来源和附件"
              build={() => recordDraftText(r)}
            />
          ) : (
            <span>Ctrl + Enter 保存</span>
          )}
          <button className="text-button" onClick={cancelRecordEdit}>
            取消
          </button>
          <Action ink type="submit" form="record-form">
            {drawer.mode === "add" ? "保存补记" : "保存修改"}
          </Action>
        </footer>
      )}
    </aside>
  );
}
