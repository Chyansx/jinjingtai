import { useState } from "react";
import type { RecordItem } from "../model";
import type { WorkspaceContext } from "../useWorkspace";
import { api, connected } from "../workspace-runtime";

/** Resolve source paths only on request. These values never join the edit draft. */
export function SourceDetails({
  record,
  currentLibraryId,
  notify,
}: Pick<WorkspaceContext, "currentLibraryId" | "notify"> & {
  record: RecordItem;
}) {
  const [loaded, setLoaded] = useState<RecordItem["sourceLinks"]>();
  const saved = record.sourceLinks;
  const links = saved?.length ? saved : loaded;
  if (!saved?.length && !(connected && record.sourceIds?.length)) return null;
  function load() {
    if (!connected || !record.sourceIds?.length || saved?.length) return;
    try {
      setLoaded(api("source-info", record.sourceIds, currentLibraryId));
    } catch {
      setLoaded([]);
    }
  }
  return (
    <details
      className="technical-source"
      onToggle={(e) => {
        if (e.currentTarget.open) load();
      }}
    >
      <summary>来源详情</summary>
      {links && !links.length ? (
        <p role="status">暂时无法读取来源详情。已保存的依据仍可查阅。</p>
      ) : (
        <p className="muted">
          会话启动目录仅用于核对来源，实际操作的文件可能在其他位置。
        </p>
      )}
      {links?.map((link) => (
        <p className="muted" key={link.id}>
          {link.cwd}
          <br />
          会话：{link.session}
          <br />
          轮次：{link.turn}
          {connected && /^[a-f0-9]{64}$/.test(link.id) && (
            <button
              className="text-button"
              onClick={() => {
                try {
                  api("open-source", link.id, currentLibraryId);
                } catch {
                  notify("来源文件暂不可用。已保存的记录和依据仍保留。");
                }
              }}
            >
              查看本地来源文件
            </button>
          )}
        </p>
      ))}
    </details>
  );
}
