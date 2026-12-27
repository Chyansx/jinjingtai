import { storageMessage } from "../workspace-runtime";
import { Action } from "./Controls";

export function LibraryNotice({
  failure,
  reload,
  path,
  editing,
  children,
}: {
  failure: string;
  reload: () => void;
  path?: string | null;
  editing?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <section className="library-error" role="alert">
      <h2>{storageMessage(failure)}</h2>
      <p>
        {editing
          ? "草稿仍在原编辑框中，暂时无法保存。请先复制需要的文字，放弃修改后再重新读取。"
          : "当前无法核实本地资料，不能按“没有记录”理解。请检查保存位置，恢复读取后再继续。"}
      </p>
      {path && <p className="library-error-path">{path}</p>}
      <div>
        <Action ink onClick={reload}>
          重新读取
        </Action>
        {children}
      </div>
    </section>
  );
}
