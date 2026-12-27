import { useMemo, useState } from "react";
import { Action } from "./Controls";
import { CopyTextButton } from "./CopyTextButton";
import { newestRecord } from "../model";
import { canRestore } from "../personal-actions";
import { projectLabelMap } from "../project-display";
import { matchesFields, searchTokens } from "../text-match";
import type { WorkspaceContext } from "../useWorkspace";

type LibraryOptions = Pick<
  WorkspaceContext,
  | "capture"
  | "currentLibraryId"
  | "store"
  | "workContext"
  | "restoreRecord"
  | "settingsBusy"
  | "performSettingsAction"
>;

function RemovedRecords({
  store,
  workContext,
  restoreRecord,
  settingsBusy,
}: LibraryOptions) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(50);
  const labels = useMemo(
    () => projectLabelMap(store.projects),
    [store.projects],
  );
  const removed = useMemo(
    () =>
      store.records
        .filter(canRestore)
        .sort((a, b) => newestRecord(store, a, b, workContext.positions)),
    [store, workContext],
  );
  const tokens = searchTokens(query);
  const results = tokens.length
    ? removed.filter((r) =>
        matchesFields(tokens, [r.title, r.date, labels.get(r.project)]),
      )
    : removed;
  return (
    <details className="removed-records">
      <summary>已移除记录 · {removed.length}</summary>
      <p>
        {removed.length
          ? "已移除的内容不会在整理时自动恢复。"
          : "没有已移除的记录。"}
      </p>
      {(removed.length > 5 || query) && (
        <div className="settings-filter">
          <input
            type="search"
            value={query}
            placeholder="查找标题、项目或日期"
            aria-label="筛选已移除记录"
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(50);
            }}
          />
          <span role="status">
            {results.length} / {removed.length} 条
          </span>
        </div>
      )}
      {results.slice(0, limit).map((r) => (
        <div className="setting-row" key={r.id}>
          <div>
            <strong>{r.title}</strong>
            <p>
              {r.date} · {labels.get(r.project) || "其他"}
            </p>
          </div>
          <button
            disabled={!!settingsBusy}
            aria-label={"恢复记录 " + r.title + " " + r.date}
            onClick={() => restoreRecord(r.id)}
          >
            恢复记录
          </button>
        </div>
      ))}
      {results.length > limit && (
        <button onClick={() => setLimit(limit + 50)}>
          加载更多（已显示 {limit} / {results.length}）
        </button>
      )}
    </details>
  );
}

export function LibrarySettings(props: LibraryOptions) {
  const {
    capture,
    settingsBusy: busy,
    performSettingsAction: action,
    currentLibraryId,
  } = props;
  const needsInitialization = capture?.libraryHealth.needsInitialization;
  const library = capture?.config.library;
  return (
    <>
      <section className="settings-group" aria-labelledby="library-heading">
        <h2 id="library-heading">资料保存位置</h2>
        {needsInitialization && (
          <div className="setting-row">
            <div>
              <strong>建立第一份资料库</strong>
              <p>选择保存记录的文件夹，无需先连接 Codex。</p>
            </div>
            <button disabled={!!busy} onClick={() => action("library")}>
              创建或选择资料库
            </button>
          </div>
        )}
        <div className="setting-row library-location">
          <div>
            <p className="library-path">{library || "保存位置暂时不可读取"}</p>
          </div>
          {currentLibraryId && library && (
            <CopyTextButton
              key={library}
              label="复制路径"
              build={() => library}
              hint="复制当前资料库的文件夹路径"
            />
          )}
          <button
            disabled={!!busy || !currentLibraryId || !library}
            onClick={() => action("open-library")}
          >
            打开文件夹
          </button>
        </div>
      </section>
      <section className="settings-group" aria-labelledby="backup-heading">
        <h2 id="backup-heading">资料备份</h2>
        <div className="setting-row">
          <div>
            <p>备份记录、附件和阅读设置。Codex 登录信息不会写入备份。</p>
          </div>
          <Action
            ink
            disabled={
              !!busy || !currentLibraryId || !capture?.libraryHealth.available
            }
            onClick={() => action("backup")}
          >
            {busy === "backup" ? "正在备份…" : "创建备份"}
          </Action>
        </div>
      </section>
      <details className="settings-advanced">
        <summary>
          资料库维护<span>切换资料库、从备份恢复、已移除记录</span>
        </summary>
        <details>
          <summary>打开另一资料库</summary>
          <p>
            打开所选资料库，保留当前记录、采集范围和暂停状态。切换会取消正在进行的整理。
          </p>
          <button disabled={!!busy} onClick={() => action("library")}>
            {busy === "library" ? "正在打开…" : "选择资料库"}
          </button>
        </details>
        <details className="library-restore">
          <summary>从备份恢复</summary>
          <ol>
            <li>把备份中的“资料库”复制到新的普通文件夹。</li>
            <li>选择复制后的资料库打开，保留原备份。</li>
          </ol>
          <p className="settings-note">
            打开后使用这份资料，不合并当前记录，也不会自动恢复采集授权。
          </p>
          <button disabled={!!busy} onClick={() => action("library")}>
            选择恢复的资料库
          </button>
        </details>
        <RemovedRecords {...props} />
      </details>
    </>
  );
}
