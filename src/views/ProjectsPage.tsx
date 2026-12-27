import { CaretDown, Plus, SidebarSimple } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { Action } from "../components/Controls";
import { ProjectActions } from "../components/ProjectActions";
import { ProjectIndex } from "../components/ProjectIndex";
import { LibraryNotice } from "../components/LibraryNotice";
import { ProjectHistory } from "../components/ProjectHistory";
import { ProjectText } from "../components/ProjectText";
import { moveRecordFocus } from "../record-navigation";
import { projectRecentRecords } from "../personal-workspace";
import { ContinuationPanel } from "../components/ContinuationPanel";
import { ThreadPanel } from "../components/ThreadPanel";
import type { WorkspaceContext } from "../useWorkspace";
import { connected, formatDate } from "../workspace-runtime";

// The disclosure belongs to this split view only. Closing the reader
// unmounts it without changing the project overview or its editor.
function ProjectReadingControls({
  closeDrawer,
}: Pick<WorkspaceContext, "closeDrawer">) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="project-reading-controls">
      <button className="text-button" onClick={closeDrawer}>
        <SidebarSimple aria-hidden="true" />
        返回项目列表
      </button>
      <button
        className="text-button"
        aria-controls="project-brief"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        当前情况与下一步
        <CaretDown aria-hidden="true" />
      </button>
    </div>
  );
}

export function ProjectsPage({
  addRecord,
  drawer,
  closeDrawer,
  chooseDate,
  openRecord,
  project,
  projectId,
  projectSearch,
  setProjectSearch,
  projectText,
  editProjectText,
  query,
  safely,
  saveProjectText,
  setProjectForm,
  setProjectId,
  setProjectText,
  setQuery,
  store,
  today,
  toggleProjectArchive,
  workContext,
  libraryFailure,
  panelEditing,
  refreshSettings,
  capture,
  commitPersonal,
  safelyPersonal,
  registerEditor,
  currentLibraryId,
  projectView: historyView,
  setProjectView: setHistoryView,
  targetThreadId,
  targetThreadRequest,
  projectReading,
  updateProjectReading,
  updateThreadReading,
  consumeThreadTarget,
}: Pick<
  WorkspaceContext,
  | "addRecord"
  | "drawer"
  | "closeDrawer"
  | "chooseDate"
  | "openRecord"
  | "project"
  | "projectId"
  | "projectSearch"
  | "setProjectSearch"
  | "projectText"
  | "editProjectText"
  | "query"
  | "safely"
  | "saveProjectText"
  | "setProjectForm"
  | "setProjectId"
  | "setProjectText"
  | "setQuery"
  | "store"
  | "today"
  | "toggleProjectArchive"
  | "workContext"
  | "libraryFailure"
  | "panelEditing"
  | "refreshSettings"
  | "capture"
  | "commitPersonal"
  | "safelyPersonal"
  | "registerEditor"
  | "currentLibraryId"
  | "projectView"
  | "setProjectView"
  | "targetThreadId"
  | "targetThreadRequest"
  | "projectReading"
  | "updateProjectReading"
  | "updateThreadReading"
  | "consumeThreadTarget"
>): React.ReactElement | null {
  const { recentLimit } = projectReading;
  const setRecentLimit = (recentLimit: number) =>
    updateProjectReading({ recentLimit });
  const recent = useMemo(
    () =>
      project?.status.trim() && !libraryFailure
        ? projectRecentRecords(store, project, workContext)
        : [],
    [store, project, workContext, libraryFailure],
  );
  const recentSequence = useMemo(() => recent.map((r) => r.id), [recent]);
  // The continuation and thread editors own their drafts. Replacing the page
  // during a failed poll would discard those drafts before the user can leave.
  if (libraryFailure && !panelEditing)
    return (
      <>
        <header className="page-header">
          <h1>项目</h1>
        </header>
        <LibraryNotice
          failure={libraryFailure}
          reload={refreshSettings}
          path={capture?.config.library}
        />
      </>
    );
  const index = (
    <ProjectIndex
      projects={store.projects}
      selectedId={projectId}
      query={query}
      search={setQuery}
      select={(id) => safely(() => setProjectId(id))}
      create={() => safely(() => setProjectForm({ name: "", original: "" }))}
    />
  );
  if (!project)
    return (
      <div className="projects-layout">
        {index}
        <section className="project-body">
          <h2>选择或新建一个项目</h2>
          <p>按项目查看记录，需要时可补充当前情况和下一步。</p>
        </section>
      </div>
    );
  const panelProps = {
    store,
    workContext,
    commit: commitPersonal,
    safely: safelyPersonal,
    registerEditor,
    openRecord,
  };
  return (
    <div className="projects-layout">
      {index}
      <section className="project-body">
        {drawer && (
          <ProjectReadingControls
            key={"reading:" + project.id}
            closeDrawer={closeDrawer}
          />
        )}
        <div className="project-title">
          <div>
            <ProjectText key={project.id} kind="name" text={project.name} />
            {(project.subject || project.archived) && (
              <p>
                {[project.subject, project.archived && "已归档"]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            {project.workspace && (
              <p className="project-workspace" title={project.workspace}>
                {project.workspace}
              </p>
            )}
          </div>
          <Action ink onClick={() => addRecord(today, project.id)}>
            <Plus />
            添加记录
          </Action>
          <ProjectActions
            project={project}
            rename={() =>
              safely(() =>
                setProjectForm({
                  id: project.id,
                  name: project.name,
                  original: project.name,
                }),
              )
            }
            archive={() => toggleProjectArchive(project.id)}
          />
        </div>
        <div id="project-brief" className="project-brief">
          <div className="project-summary">
            {!projectText && (
              <div
                className={`section-head project-overview-head ${!project.status.trim() ? "project-overview-empty" : ""}`}
              >
                {project.status.trim() && <h3>当前情况</h3>}
                {project.status.trim() && project.overviewEditedAt && (
                  <span className="overview-updated">
                    更新于{" "}
                    {new Date(project.overviewEditedAt).toLocaleDateString(
                      "zh-CN",
                    )}
                  </span>
                )}
                <button
                  className="text-button"
                  aria-label={
                    project.status.trim() ? "编辑当前情况" : undefined
                  }
                  onClick={() => editProjectText(project.id)}
                >
                  {project.status.trim() ? "编辑" : "添加项目说明"}
                </button>
              </div>
            )}
            {projectText ? (
              <section className="project-overview-editor">
                <label>
                  <strong>编辑当前情况</strong>
                  <textarea
                    autoFocus
                    aria-label="当前情况"
                    value={projectText.status}
                    onChange={(e) =>
                      setProjectText({ ...projectText, status: e.target.value })
                    }
                  />
                </label>
                <div className="form-actions">
                  <button
                    className="text-button"
                    onClick={() => safely(() => {})}
                  >
                    取消
                  </button>
                  <Action ink onClick={saveProjectText}>
                    保存说明
                  </Action>
                </div>
              </section>
            ) : project.status.trim() ? (
              <ProjectText
                key={project.id}
                kind="overview"
                text={project.status}
              />
            ) : null}
          </div>
          <ContinuationPanel
            key={currentLibraryId + project.id + "continuation"}
            {...panelProps}
            project={project}
          />
        </div>
        {project.status.trim() && recent.length > 0 && (
          <details className="recent-project-changes">
            <summary>
              {project.overviewEditedAt ? "更新说明后的新记录" : "最近记录"} ·{" "}
              {recent.length} 条
            </summary>
            <div className="record-list">
              {recent.slice(0, recentLimit).map((r) => (
                <button
                  key={r.id}
                  data-record-id={r.id}
                  className={`record-row ${drawer?.record.id === r.id ? "selected ink-selected" : ""}`}
                  aria-pressed={drawer?.record.id === r.id}
                  onKeyDown={moveRecordFocus}
                  onClick={() => openRecord(r, recentSequence)}
                >
                  <span className="row-copy">
                    <strong>{r.title}</strong>
                    <span>{formatDate(r.date)}</span>
                  </span>
                </button>
              ))}
              {recent.length > recentLimit && (
                <Action onClick={() => setRecentLimit(recentLimit + 20)}>
                  加载更多变化
                </Action>
              )}
            </div>
          </details>
        )}
        <ProjectHistory
          key={project.id}
          chooseDate={chooseDate}
          projectId={project.id}
          projectSearch={projectSearch}
          setProjectSearch={setProjectSearch}
          store={store}
          workContext={workContext}
          view={historyView}
          setView={setHistoryView}
          reading={projectReading}
          updateReading={updateProjectReading}
          safely={safely}
          openRecord={openRecord}
          selectedId={drawer?.record.id}
          unavailable={!!libraryFailure}
          hasCorrection={
            connected &&
            !!project.status &&
            recent.some((r) =>
              r.relations?.some((link) => link.type !== "supplements"),
            )
          }
        >
          {historyView === "事项主线" && (
            <ThreadPanel
              key={currentLibraryId + project.id + "threads"}
              {...panelProps}
              project={project}
              targetThreadId={targetThreadId}
              targetThreadRequest={targetThreadRequest}
              onTargetLocated={consumeThreadTarget}
              reading={projectReading.threads}
              onReadingChange={updateThreadReading}
            />
          )}
        </ProjectHistory>
      </section>
    </div>
  );
}
