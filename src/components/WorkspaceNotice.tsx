import { X } from "@phosphor-icons/react";
import { IconButton } from "./Controls";
import type { WorkspaceContext } from "../useWorkspace";

export function WorkspaceNotice({
  notice,
  setNotice,
  page,
  date,
  modalOpen,
  receipt = false,
}: Pick<
  WorkspaceContext,
  "notice" | "setNotice" | "page" | "date" | "modalOpen"
> & { receipt?: boolean }) {
  if (
    !notice ||
    modalOpen ||
    receipt !== !!notice.savedOn ||
    (notice.savedOn && notice.savedOn !== page) ||
    (notice.resultDate && page === "今日" && date === notice.resultDate)
  )
    return null;
  return (
    <div className={receipt ? "save-receipt" : "toast"} role="status">
      <span>{notice.text}</span>
      {notice.action && (
        <button
          data-saved-record={notice.savedRecordId}
          onClick={notice.action}
        >
          {notice.label}
        </button>
      )}
      {notice.undo && (
        <button
          onClick={() => {
            setNotice(null);
            notice.undo?.();
          }}
        >
          撤销
        </button>
      )}
      <IconButton label="关闭提示" onClick={() => setNotice(null)}>
        <X />
      </IconButton>
    </div>
  );
}
