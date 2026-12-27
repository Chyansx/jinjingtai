import { Action } from "./Controls";
import { CopyTextButton } from "./CopyTextButton";
import { MaterialReview } from "./MaterialReview";
import { GlobalSearch } from "./GlobalSearch";
import { RecordUsageDialog } from "./RecordUsageDialog";
import { OrganizationScopeDialog } from "./OrganizationScopeDialog";
import type { WorkspaceContext } from "../useWorkspace";

function LeaveDialog({
  guard,
  setGuard,
  clearEditors,
  draftText,
  saveAndLeave,
}: Pick<
  WorkspaceContext,
  "guard" | "setGuard" | "clearEditors" | "saveAndLeave" | "draftText"
>) {
  if (!guard) return null;
  return (
    <div className="modal-backdrop">
      <section
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guard-title"
      >
        <h2 id="guard-title">还有未保存的内容</h2>
        <p>离开前，可以保存这次修改。</p>
        <div className="dialog-actions">
          <button className="text-button" onClick={() => setGuard(null)}>
            继续编辑
          </button>
          {draftText().trim() && (
            <CopyTextButton
              label="复制草稿"
              hint="仅复制当前编辑的文字，不含引用、来源详情和附件"
              build={draftText}
            />
          )}
          <Action
            onClick={() => {
              const action = guard;
              setGuard(null);
              clearEditors();
              action();
            }}
          >
            放弃修改
          </Action>
          <Action ink onClick={saveAndLeave}>
            保存并离开
          </Action>
        </div>
      </section>
    </div>
  );
}

function ProjectNameDialog({
  projectForm,
  setProjectForm,
  projectFormError,
  setProjectFormError,
  safely,
  saveProjectForm,
}: Pick<
  WorkspaceContext,
  | "projectForm"
  | "setProjectForm"
  | "projectFormError"
  | "setProjectFormError"
  | "safely"
  | "saveProjectForm"
>) {
  if (!projectForm) return null;
  return (
    <div className="modal-backdrop">
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-form-title"
        onSubmit={(e) => {
          e.preventDefault();
          saveProjectForm();
        }}
      >
        <h2 id="project-form-title">
          {projectForm.id ? "重命名项目" : "新建项目"}
        </h2>
        <label>
          项目名称
          <input
            autoFocus
            required
            aria-invalid={!!projectFormError}
            aria-describedby={
              projectFormError ? "project-form-error" : undefined
            }
            value={projectForm.name}
            onChange={(e) => {
              setProjectForm({ ...projectForm, name: e.target.value });
              setProjectFormError("");
            }}
          />
        </label>
        {projectFormError && (
          <p className="form-error" id="project-form-error" role="alert">
            {projectFormError}
          </p>
        )}
        <div className="dialog-actions">
          <Action type="button" onClick={() => safely(() => {})}>
            取消
          </Action>
          <Action ink type="submit">
            保存项目
          </Action>
        </div>
      </form>
    </div>
  );
}

function CandidateDialog({
  candidate,
  capture,
  setCandidate,
  reviewCandidate,
  toggleStageVisibility,
  candidateError,
}: Pick<
  WorkspaceContext,
  | "candidate"
  | "capture"
  | "setCandidate"
  | "reviewCandidate"
  | "toggleStageVisibility"
  | "candidateError"
>) {
  if (!candidate) return null;
  const stage = capture?.stages.find((s) => s.id === candidate.id);
  const bound = stage?.binding === "bound";
  return (
    <div className="modal-backdrop">
      <section
        className="dialog scope-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="candidate-title"
      >
        <h2 id="candidate-title">{bound ? "采集明细" : "确认记录来源"}</h2>
        <p>
          {bound
            ? "本次采集已确认。调整是否计入进展会保留来源。"
            : "请核对来源和内容。接纳后，材料才会进入整理范围。"}
        </p>
        <details>
          <summary>来源详情</summary>
          <p>会话启动目录　{candidate.source.cwd}</p>
          <p>会话　{candidate.source.session}</p>
          <p>轮次　{candidate.source.turn}</p>
          {candidate.source.call && <p>调用　{candidate.source.call}</p>}
        </details>
        <div className="candidate-items">
          {candidate.items.map((item, index) => (
            <section key={index}>
              <h3>{item.title}</h3>
              <p>{item.summary}</p>
            </section>
          ))}
        </div>
        {candidateError && (
          <p className="form-error" role="alert">
            {candidateError}
          </p>
        )}
        <div className="dialog-actions">
          <Action onClick={() => setCandidate(null)}>返回</Action>
          {bound ? (
            <Action onClick={() => toggleStageVisibility(candidate.id)}>
              {stage.routine ? "计入进展" : "不计入进展"}
            </Action>
          ) : (
            <>
              <Action onClick={() => reviewCandidate(candidate.id, "discard")}>
                排除候选
              </Action>
              <Action
                ink
                onClick={() => reviewCandidate(candidate.id, "accept")}
              >
                检查后接纳
              </Action>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

export function WorkspaceDialogs({ context }: { context: WorkspaceContext }) {
  const {
    guard,
    store,
    projectForm,
    scope,
    capture,
    setScope,
    inspectDay,
    launchDay,
    materialReview,
    setMaterialReview,
    chooseDate,
    candidate,
  } = context;
  return (
    <>
      {context.recordUse && (
        <div hidden={!!guard}>
          <RecordUsageDialog
            key={context.recordUse.library + context.recordUse.recordId}
            store={store}
            workContext={context.workContext}
            recordId={context.recordUse.recordId}
            commit={context.commitPersonal}
            safely={context.safelyPersonal}
            registerEditor={context.registerEditor}
            openRecord={context.openRecord}
            close={context.closeRecordUsage}
            discard={context.dismissRecordUsage}
            saved={context.recordUsageSaved}
          />
        </div>
      )}
      <GlobalSearch
        key={context.currentLibraryId}
        today={context.today}
        store={store}
        open={context.searchOpen && !guard}
        close={context.closeSearch}
        onOpen={context.openSearchResult}
        focusTarget={context.searchFocus}
      />
      {guard && <LeaveDialog {...context} />}
      {projectForm && !guard && <ProjectNameDialog {...context} />}
      {scope && !guard && (
        <OrganizationScopeDialog
          key={scope.previewId}
          scope={scope}
          capture={capture}
          onClose={() => setScope(null)}
          onInspect={() => {
            setScope(null);
            inspectDay(scope.date);
          }}
          onStart={launchDay}
        />
      )}
      {materialReview && !guard && (
        <MaterialReview
          libraryId={context.currentLibraryId}
          key={materialReview}
          id={materialReview}
          close={() => setMaterialReview(null)}
          viewDate={(d) => {
            setMaterialReview(null);
            chooseDate(d);
          }}
        />
      )}
      {candidate && !guard && <CandidateDialog {...context} />}
    </>
  );
}
