import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { CaretDown } from "@phosphor-icons/react";

const batch = 50;

/** The full sequence stays with the reader. Mount only the visible rows,
 * including the next batch when the reader crosses a page boundary. */
export function RecordDisclosure({
  className,
  summary,
  count,
  selectedIndex,
  children,
}: {
  className: string;
  summary: ReactNode;
  count: number;
  selectedIndex: number;
  children: (shown: number) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(batch);
  const focusNext = useRef<number | null>(null);
  const details = useRef<HTMLDetailsElement>(null);
  // The reader's layout effect needs the adjacent row in this same commit.
  // An unrelated search hit far down the list must not load every page.
  const shown = Math.min(
    count,
    selectedIndex === limit ? limit + batch : limit,
  );
  const selected = selectedIndex >= 0 && selectedIndex < shown;
  useLayoutEffect(() => {
    if (shown > limit) setLimit(shown);
    if (focusNext.current === null) return;
    const list = details.current?.querySelector(".record-list");
    const item = list?.children[focusNext.current];
    focusNext.current = null;
    if (item instanceof HTMLDetailsElement)
      item.querySelector("summary")?.focus();
    else if (item instanceof HTMLElement) item.focus();
  }, [shown, limit]);

  return (
    <details
      ref={details}
      className={className}
      onToggle={(e) => {
        if (e.target === e.currentTarget) setOpen(e.currentTarget.open);
      }}
    >
      {summary}
      {(open || selected) && (
        <>
          {children(shown)}
          {shown < count && (
            <button
              className="text-button load-records"
              onClick={(event) => {
                if (event.detail === 0) focusNext.current = shown;
                setLimit(shown + batch);
              }}
            >
              <CaretDown aria-hidden="true" />
              加载更多（已显示 {shown} / {count}）
            </button>
          )}
        </>
      )}
    </details>
  );
}
