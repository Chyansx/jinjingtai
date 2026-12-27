import { useMemo, useRef } from "react";
import {
  ArrowElbowDownLeft,
  ArrowsOutSimple,
  PencilLine,
} from "@phosphor-icons/react";
import { ProjectPicker } from "./ProjectPicker";
import { pastedRecord, recordDraftText } from "../record-reading";
import type { WorkspaceContext } from "../useWorkspace";
import { CopyTextButton } from "./CopyTextButton";
import { Action } from "./Controls";

export function QuickComposer({
  store,
  date,
  today,
  project,
  quickProject,
  setQuickProject,
  drawer,
  noteEdit,
  libraryFailure,
  addRecord,
  changeField,
  setDrawer,
  saveDrawer,
  clearReader,
  commitPersonal,
  formError,
  canCopyDraft,
}: Pick<
  WorkspaceContext,
  | "store"
  | "date"
  | "today"
  | "project"
  | "quickProject"
  | "setQuickProject"
  | "drawer"
  | "noteEdit"
  | "libraryFailure"
  | "addRecord"
  | "changeField"
  | "setDrawer"
  | "saveDrawer"
  | "clearReader"
  | "commitPersonal"
  | "formError"
  | "canCopyDraft"
>) {
  const input = useRef<HTMLInputElement>(null);
  const projectIds = useMemo(
    () => new Set(store.projects.map((p) => p.id)),
    [store.projects],
  );
  const draft = drawer?.mode === "add" && drawer.inline ? drawer : null;
  const target =
    draft?.record.project ??
    (projectIds.has(quickProject) ? quickProject : project?.id);
  const title = draft?.record.title ?? "";
  function expand(text?: ReturnType<typeof pastedRecord>) {
    if (!draft) return addRecord(date, target, text);
    setDrawer({
      ...draft,
      inline: false,
      record: text
        ? { ...draft.record, title: text.title, change: text.change }
        : draft.record,
    });
  }
  const ready =
    !!title.trim() && !libraryFailure && !!target && projectIds.has(target);
  if (!draft && (libraryFailure || !project)) return null;
  if (drawer?.mode === "add" && !draft) return null;
  // A full editor must go through the leave guard before it can be replaced.
  if (!draft && (drawer || noteEdit))
    return (
      <button
        className="text-button compose-again"
        onClick={() => addRecord(date, target)}
      >
        <PencilLine />
        添加记录
      </button>
    );
  return (
    <section className="quick-compose" aria-label="快速记录">
      <PencilLine className="compose-pen" aria-hidden="true" />
      <input
        ref={input}
        type="text"
        aria-label="快速记录标题"
        aria-describedby={draft && formError ? "quick-error" : undefined}
        placeholder={
          date === today
            ? "记下今天做的一件事"
            : `补记${Number(date.slice(5, 7))}月${Number(date.slice(-2))}日的事`
        }
        value={title}
        onPaste={(event) => {
          const input = event.currentTarget;
          const pasted = pastedRecord(
            event.clipboardData.getData("text/plain"),
            input.value.slice(0, input.selectionStart ?? 0),
            input.value.slice(input.selectionEnd ?? input.value.length),
          );
          if (!pasted) return;
          event.preventDefault();
          expand(pasted);
        }}
        onChange={(event) => {
          const value = event.currentTarget.value;
          if (!draft) addRecord(date, target, { inline: true, title: value });
          else if (!value) clearReader();
          else changeField("title", value);
        }}
        onKeyDown={(event) => {
          if (
            event.key !== "Enter" ||
            event.nativeEvent.isComposing ||
            event.nativeEvent.keyCode === 229 ||
            event.repeat ||
            event.ctrlKey ||
            event.altKey ||
            event.metaKey
          )
            return;
          event.preventDefault();
          if (event.shiftKey) expand();
          else if (ready) saveDrawer();
        }}
      />
      <div className="compose-tools">
        <ProjectPicker
          label="记录到项目"
          projects={store.projects}
          commit={commitPersonal}
          selected={target ?? ""}
          choose={(id) => {
            if (draft) changeField("project", id);
            else setQuickProject(id);
            input.current?.focus({ preventScroll: true });
          }}
        />
        <button
          className="text-button compose-expand"
          title="填写变化、下一步和其他详情（Shift + Enter）"
          aria-keyshortcuts="Shift+Enter"
          onClick={() => expand()}
        >
          <ArrowsOutSimple aria-hidden="true" />
          补充详情
        </button>
        <Action
          ink
          disabled={!ready}
          onClick={saveDrawer}
          title={ready ? "按 Enter 保存" : "填写标题并选择项目后即可保存"}
          aria-keyshortcuts="Enter"
        >
          保存
          <ArrowElbowDownLeft aria-hidden="true" />
        </Action>
      </div>
      {draft && (formError || libraryFailure) && (
        <div className="form-error" role="alert" id="quick-error">
          {formError || "暂时无法保存，请先复制草稿。"}
          {(canCopyDraft || libraryFailure) && (
            <CopyTextButton
              label="复制草稿"
              hint="复制日期、类型和标题"
              build={() => recordDraftText(draft.record)}
            />
          )}
        </div>
      )}
    </section>
  );
}
