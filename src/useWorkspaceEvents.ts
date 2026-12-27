import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";

type WorkspaceEvents = {
  dirty: boolean;
  modalOpen: boolean;
  guardOpen: boolean;
  previewId?: string;
  close: () => void;
  back?: () => void;
  escape: () => boolean;
  save: () => boolean;
  navigate: (delta: number) => void;
};

function focusable(dialog: HTMLElement) {
  return [
    ...dialog.querySelectorAll<HTMLElement>(
      'button,input,textarea,select,summary,a[href],[tabindex="0"]',
    ),
  ].filter(
    (node) =>
      !node.matches(":disabled") &&
      node.tabIndex >= 0 &&
      node.getClientRects().length > 0 &&
      !node.closest("[inert]"),
  );
}

/** A single listener per window. A just-edited draft is read at key time,
 * including when a second editor replaces the first without changing dirty. */
export function useWorkspaceEvents(events: WorkspaceEvents) {
  const { modalOpen, guardOpen, previewId } = events;
  const origin = useRef<HTMLElement | null>(null);
  const lastInput = useRef<HTMLElement | null>(null);
  const onClose = useEffectEvent(() => events.close());
  const beforeUnload = useEffectEvent((event: BeforeUnloadEvent) => {
    if (!events.dirty) return;
    event.preventDefault();
    event.returnValue = "";
  });
  const keydown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229)
      return;
    if (
      !modalOpen &&
      events.back &&
      event.key === "ArrowLeft" &&
      event.altKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.metaKey &&
      !document.querySelector(":popover-open")
    ) {
      event.preventDefault();
      if (!event.repeat) events.back();
    } else if (event.key === "Escape") {
      if (document.querySelector(":popover-open")) return;
      if (!event.repeat && events.escape()) event.preventDefault();
    } else if (event.key === "Enter" && event.ctrlKey && !event.repeat) {
      if (document.querySelector(":popover-open")) return;
      if (events.save()) event.preventDefault();
    } else if (
      !modalOpen &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey &&
      !event.shiftKey &&
      (event.key === "ArrowLeft" || event.key === "ArrowRight") &&
      document.activeElement?.matches(
        ".detail-drawer:not(.editing-drawer),.reader-navigation button,.reader-find button",
      ) &&
      !window.getSelection()?.toString()
    ) {
      event.preventDefault();
      events.navigate(event.key === "ArrowLeft" ? -1 : 1);
    }
  });
  useEffect(() => {
    const remember = (event: Event) => {
      const element = event.target;
      if (
        !(element instanceof HTMLElement) ||
        element.closest('[role="dialog"]')
      )
        return;
      if (event.type === "focusin") origin.current = element;
      if (element.matches('textarea, input:not([type="search"]), select'))
        lastInput.current = element;
    };
    document.addEventListener("focusin", remember);
    document.addEventListener("input", remember);
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("jinjingtai-close", onClose);
    window.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("focusin", remember);
      document.removeEventListener("input", remember);
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("jinjingtai-close", onClose);
      window.removeEventListener("keydown", keydown);
    };
  }, []);
  const wasModal = useRef(false);
  const wasGuard = useRef(false);
  useLayoutEffect(() => {
    // Clicking another page moves focus to its button before the guard opens.
    // "Continue editing" should resume typing, not select the abandoned link.
    const resume = wasGuard.current && !guardOpen && events.dirty;
    wasGuard.current = guardOpen;
    if (!modalOpen) {
      if (
        resume &&
        lastInput.current?.isConnected &&
        lastInput.current.getClientRects().length
      ) {
        lastInput.current.focus({ preventScroll: true });
        lastInput.current.scrollIntoView({ block: "nearest" });
      } else if (
        wasModal.current &&
        document.activeElement === document.body &&
        origin.current?.isConnected
      )
        origin.current.focus({ preventScroll: true });
      wasModal.current = false;
      return;
    }
    wasModal.current = true;
    const dialog = [
      ...document.querySelectorAll<HTMLElement>('[role="dialog"]'),
    ].find((node) => node.getClientRects().length > 0);
    if (!dialog) return;
    if (!dialog.contains(document.activeElement)) focusable(dialog)[0]?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || event.defaultPrevented) return;
      const items = focusable(dialog);
      const first = items[0],
        last = items.at(-1);
      if (
        !dialog.contains(document.activeElement) ||
        document.activeElement === (event.shiftKey ? first : last)
      ) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => document.removeEventListener("keydown", trap);
  }, [modalOpen, guardOpen, previewId]);
}
