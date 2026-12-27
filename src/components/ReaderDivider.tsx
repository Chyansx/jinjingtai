import { useEffect, useRef } from "react";
import type { WorkspaceContext } from "../useWorkspace";

/** The browser clamps live drag widths. Persist the final size only, so
 * resizing never re-renders a long list or writes preferences per pixel. */
export function ReaderDivider({
  drawerRef,
  setReaderWidth,
}: Pick<WorkspaceContext, "drawerRef" | "setReaderWidth">) {
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{ start: number; width: number } | null>(null);
  useEffect(() => {
    const element = handle.current,
      panel = drawerRef.current;
    if (!element || !panel) return;
    const update = () => {
      const style = getComputedStyle(panel);
      element.setAttribute("aria-valuemin", String(parseInt(style.minWidth)));
      element.setAttribute("aria-valuemax", String(parseInt(style.maxWidth)));
      element.setAttribute("aria-valuenow", String(panel.offsetWidth));
      element.setAttribute("aria-valuetext", panel.offsetWidth + " 像素");
    };
    const observer = new ResizeObserver(update);
    observer.observe(panel);
    observer.observe(document.documentElement);
    return () => {
      observer.disconnect();
      panel.style.removeProperty("width");
    };
  }, [drawerRef]);

  function finish(save: boolean) {
    const panel = drawerRef.current;
    if (panel && drag.current) {
      if (save && panel.offsetWidth !== drag.current.width)
        setReaderWidth(panel.offsetWidth);
      panel.style.removeProperty("width");
    }
    drag.current = null;
  }

  return (
    <div
      role="separator"
      aria-label="调整详情宽度"
      aria-controls="record-drawer"
      aria-orientation="vertical"
      title="拖动或用左右方向键调整宽度，双击或按 Enter 恢复默认"
      tabIndex={0}
      ref={handle}
      className="reader-divider"
      onDoubleClick={() => setReaderWidth(undefined)}
      onPointerDown={(event) => {
        const panel = drawerRef.current;
        if (!panel || !event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { start: event.clientX, width: panel.offsetWidth };
      }}
      onPointerMove={(event) => {
        const panel = drawerRef.current;
        if (
          !panel ||
          !drag.current ||
          !event.currentTarget.hasPointerCapture(event.pointerId)
        )
          return;
        const { start, width } = drag.current;
        panel.style.width = Math.max(0, width + start - event.clientX) + "px";
      }}
      onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          finish(true);
      }}
      onLostPointerCapture={() => finish(false)}
      onKeyDown={(event) => {
        const panel = drawerRef.current;
        if (!panel || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key === "Escape" && drag.current) finish(false);
        else if (event.key === "Enter") setReaderWidth(undefined);
        else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          const style = getComputedStyle(panel);
          const target =
            panel.offsetWidth + (event.key === "ArrowLeft" ? 24 : -24);
          setReaderWidth(
            Math.max(
              parseInt(style.minWidth),
              Math.min(parseInt(style.maxWidth), target),
            ),
          );
        } else return;
        event.preventDefault();
      }}
    />
  );
}
