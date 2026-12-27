import { X } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { IconButton } from "./Controls";
import type { WorkspaceContext } from "../useWorkspace";

export function WorkspaceNotice({
  notice,
  setNotice,
  page,
  date,
  modalOpen,
  viewSavedRecord,
}: Pick<
  WorkspaceContext,
  "notice" | "setNotice" | "page" | "date" | "modalOpen" | "viewSavedRecord"
>) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const hidden =
    modalOpen ||
    !notice ||
    (notice.resultDate && page === "今日" && date === notice.resultDate);
  useEffect(() => {
    if (hidden) {
      setHovered(false);
      setFocused(false);
    }
  }, [hidden]);
  useEffect(() => {
    if (!notice || notice.undo || modalOpen || hovered || focused) return;
    const brief = notice.savedOn && !notice.action && !notice.savedRecordId;
    const timer = window.setTimeout(() => setNotice(null), brief ? 3000 : 8000);
    return () => window.clearTimeout(timer);
  }, [notice, modalOpen, hovered, focused, setNotice]);
  if (hidden || !notice) return null;
  const action = notice.savedRecordId ? viewSavedRecord : notice.action;
  return (
    <div
      className={notice.savedOn ? "save-receipt" : "toast"}
      role="status"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <span>{notice.text}</span>
      {action && (
        <button data-saved-record={notice.savedRecordId} onClick={action}>
          {notice.savedRecordId ? "查看记录" : notice.label}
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
