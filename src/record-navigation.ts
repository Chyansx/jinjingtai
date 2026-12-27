import type { KeyboardEvent } from "react";

/** A group may contain several .record-list elements. Keyboard focus and
 * the selected row in the reader must follow the same outer list. */
export function recordListFor(row: HTMLElement) {
  return (
    row.closest(
      ".progress-section,.review-section,.timeline,.calendar-summary-body,.draft-history,.recent-days",
    ) ?? row.closest(".record-list")
  );
}

/** Move between visible rows. Continuous reading includes folded entries. */
export function moveRecordFocus(event: KeyboardEvent<HTMLElement>) {
  if (
    !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) ||
    event.altKey ||
    event.shiftKey ||
    event.metaKey ||
    event.ctrlKey ||
    event.defaultPrevented ||
    event.nativeEvent.isComposing
  )
    return;
  const row = event.currentTarget;
  const list = recordListFor(row);
  if (!list) return;
  const rows = [
    ...list.querySelectorAll<HTMLElement>(".record-row,.calendar-work"),
  ].filter(
    (item) => item.getClientRects().length && !item.matches(":disabled"),
  );
  const index = rows.indexOf(row);
  if (index < 0) return;
  event.preventDefault();
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? rows.length - 1
        : index + (event.key === "ArrowDown" ? 1 : -1);
  rows[next]?.focus();
}
