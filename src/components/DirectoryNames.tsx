import { useEffect, useRef, useState } from "react";
import { usePersonalEditor } from "./usePersonalEditor";
import type { WorkspaceListing } from "../ipc-contract";
import type { WorkspaceContext } from "../useWorkspace";
import { api } from "../workspace-runtime";
import { matchesFields, searchTokens } from "../text-match";

export function DirectoryNames({
  currentLibraryId,
  prefs,
  savePrefs,
  preferencesIssue,
  storageError,
  registerEditor,
  go,
  settingsBusy,
}: Pick<
  WorkspaceContext,
  | "currentLibraryId"
  | "prefs"
  | "savePrefs"
  | "preferencesIssue"
  | "storageError"
  | "registerEditor"
  | "go"
  | "settingsBusy"
>) {
  const [open, setOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState<WorkspaceListing[]>([]);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const panel = useRef<HTMLDetailsElement>(null);
  const changedLibrary = storageError === "LIBRARY_CHANGED";
  const savedName = (w: WorkspaceListing) =>
    prefs.workspaceNames[w.workspace] ?? w.name;
  const changed = workspaces.filter(
    (w) =>
      edits[w.workspace] !== undefined && edits[w.workspace] !== savedName(w),
  );
  const dirty = changed.length > 0;
  const invalid = changed.find((w) => !edits[w.workspace].trim());
  const blocked = !!(changedLibrary || preferencesIssue || settingsBusy);
  useEffect(() => {
    if (!open || changedLibrary || dirty) return;
    try {
      setWorkspaces(api("workspace-list", currentLibraryId));
      setError(false);
    } catch {
      setError(true);
    }
  }, [open, currentLibraryId, changedLibrary, preferencesIssue, dirty]);
  function save() {
    if (!dirty) return true;
    if (blocked) return false;
    if (invalid) {
      setQuery("");
      if (panel.current) panel.current.open = true;
      const advanced =
        panel.current?.closest<HTMLDetailsElement>(".settings-advanced");
      if (advanced) advanced.open = true;
      requestAnimationFrame(() =>
        panel.current
          ?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')
          ?.focus(),
      );
      return false;
    }
    const names = { ...prefs.workspaceNames };
    for (const w of changed) names[w.workspace] = edits[w.workspace].trim();
    if (!savePrefs({ ...prefs, workspaceNames: names })) return false;
    setEdits({});
    return true;
  }
  usePersonalEditor(dirty, dirty, save, () => setEdits({}), registerEditor);
  const tokens = searchTokens(query);
  const listed = tokens.length
    ? workspaces.filter((w) =>
        matchesFields(tokens, [savedName(w), w.workspace, ...w.dirs]),
      )
    : workspaces;
  return (
    <details ref={panel} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>工作目录名称</summary>
      <p>名称用于下次整理的材料列表和新项目。已有项目请在项目页改名。</p>
      {changedLibrary && (
        <p role="alert">
          资料库已切换，当前目录名称输入仍保留，尚未保存。请先复制需要的文字，再放弃修改并重新读取资料库。
        </p>
      )}
      {error && <p role="alert">目录列表暂时无法读取，请稍后重新展开。</p>}
      {!workspaces.length && !error && (
        <p>收到工作记录后，目录会出现在这里。</p>
      )}
      {(workspaces.length > 5 || query) && (
        <div className="settings-filter">
          <input
            type="search"
            aria-label="筛选工作目录"
            placeholder="查找名称或路径"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <span role="status">
            {listed.length} / {workspaces.length} 个目录
          </span>
        </div>
      )}
      {dirty && (
        <p className="mapping-status" role="status">
          有 {changed.length} 个名称待保存{invalid ? "。名称不能为空。" : "。"}
        </p>
      )}
      {open &&
        listed.map((w) => (
          <div className="workspace-mapping" key={w.workspace}>
            <label>
              <span>{savedName(w)}</span>
              <input
                aria-label={"项目名称 " + w.workspace}
                maxLength={60}
                value={edits[w.workspace] ?? savedName(w)}
                aria-invalid={edits[w.workspace]?.trim() === ""}
                onChange={(e) => {
                  const next = { ...edits };
                  if (e.target.value === savedName(w)) delete next[w.workspace];
                  else next[w.workspace] = e.target.value;
                  setEdits(next);
                }}
              />
            </label>
            <details>
              <summary>对应工作目录</summary>
              {w.dirs.map((dir) => (
                <p key={dir}>{dir}</p>
              ))}
              <p>会话启动目录不代表每次实际操作的位置。</p>
            </details>
          </div>
        ))}
      <div className="form-actions">
        {!!workspaces.length && (
          <button disabled={blocked || !dirty} onClick={save}>
            保存名称
          </button>
        )}
        <button onClick={() => go("项目")}>打开项目页</button>
      </div>
    </details>
  );
}
