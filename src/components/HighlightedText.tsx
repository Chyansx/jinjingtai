import type { matchSpans } from "../text-match";

/** Keep long documents selectable as plain text. Even a very common term
 * only mounts a small window of marks around the current occurrence. */
export function highlightedText(
  text: string,
  spans: ReturnType<typeof matchSpans>,
  active?: number,
) {
  if (!spans.length) return text;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  const size = active === undefined ? spans.length : 160;
  const first = Math.max(
    0,
    Math.min(spans.length - size, (active ?? 0) - size / 2),
  );
  const limit = Math.min(spans.length, first + size);
  for (let i = first; i < limit; i++) {
    const { start, end } = spans[i];
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(
      <mark key={start} aria-current={i === active || undefined}>
        {text.slice(start, end)}
      </mark>,
    );
    cursor = end;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}
