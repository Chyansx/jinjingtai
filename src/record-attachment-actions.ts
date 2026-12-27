import {
  useLayoutEffect,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  beginAttachmentRequest,
  appendAttachments,
  type AttachmentRequest,
} from "./attachment-session";
import type { Drawer } from "./workspace-runtime";

export function useRecordAttachmentActions(
  drawer: Drawer | null,
  setDrawer: Dispatch<SetStateAction<Drawer | null>>,
  notify: (text: string) => void,
  getLibraryId: () => string,
) {
  const pending = useRef<AttachmentRequest | null>(null);
  const editSession =
    drawer && drawer.mode !== "view" ? drawer.editSession : null;
  useLayoutEffect(
    () => () => {
      if (!editSession || pending.current?.editSession !== editSession) return;
      pending.current = null;
      window.jinjingtai?.cancelAttachment(editSession);
    },
    [editSession],
  );
  async function attach() {
    const request = beginAttachmentRequest(drawer, getLibraryId());
    if (!request || pending.current) return;
    pending.current = request;
    try {
      const files = await window.jinjingtai!.attachment(
        request.libraryId,
        request.editSession,
      );
      if (pending.current !== request || !files.length) return;
      setDrawer((current) =>
        appendAttachments(request, current, getLibraryId(), files),
      );
    } catch (error) {
      if (pending.current !== request) return;
      const message = (error as Error).message;
      notify(
        message.includes("LIBRARY_CHANGED")
          ? "资料库已切换，附件未添加；请重新读取资料库后再选择文件。"
          : message.includes("ATTACHMENT_TOO_LARGE")
            ? "单个附件不能超过 20 MB，请重新选择文件。"
            : message.includes("ATTACHMENT_MISMATCH")
              ? "资料库中的同名附件内容不一致，原文件已保留。请先检查备份。"
              : "添加附件失败；原有内容已保留。",
      );
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }
  async function openAttachment(id: string) {
    try {
      await window.jinjingtai!.openAttachment(id, getLibraryId());
    } catch (error) {
      notify(
        (error as Error).message.includes("LIBRARY_CHANGED")
          ? "资料库已切换，请重新读取资料库后再打开附件。"
          : "附件暂时无法打开，请检查文件或本机打开方式；记录仍保留。",
      );
    }
  }
  return { attach, openAttachment };
}
