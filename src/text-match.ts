import type { RecordItem, WorkGroup } from "./model.ts";

/** A space separates literal terms, including Chinese full-width spaces.
 * Callers decide which fields are visible to a particular search. */
export function searchTokens(text: string) {
  return [
    ...new Set(text.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)),
  ];
}

export function matchesFields(
  tokens: string[],
  fields: (string | undefined)[],
) {
  if (!tokens.length) return true;
  const text = fields.join("\n").toLocaleLowerCase();
  return tokens.every((term) => text.includes(term));
}

export function matchesRecord(record: RecordItem, tokens: string[]) {
  return matchesFields(tokens, [
    record.title,
    record.summary,
    record.change,
    record.next,
  ]);
}

// A work heading can supply part of the query. Unrelated records in a
// multi-record work must not contribute a word each to a false match.
export function matchesWork(
  group: WorkGroup,
  tokens: string[],
  scope: "titles" | "text",
) {
  if (!tokens.length) return true;
  const heading = [group.title, group.label].join("\n").toLocaleLowerCase();
  const remaining = tokens.filter((term) => !heading.includes(term));
  return (
    !remaining.length ||
    group.records.some((record) =>
      scope === "titles"
        ? matchesFields(remaining, [record.title])
        : matchesRecord(record, remaining),
    )
  );
}

type Span = { start: number; end: number };

/** Most strings keep their UTF-16 offsets when lowercased. Only build the
 * source map for exceptions such as İ, which expands into two code points. */
function sourceOffsets(text: string) {
  const offsets: number[] = [];
  let original = 0;
  for (const character of text) {
    for (let i = character.toLocaleLowerCase().length; i > 0; i--)
      offsets.push(original);
    original += character.length;
  }
  return offsets;
}

function splitsPair(text: string, position: number) {
  const code = text.charCodeAt(position);
  return code >= 0xdc00 && code <= 0xdfff;
}

/** Snippets show the first context of each term. Highlights mark all
 * occurrences, merging overlapping terms without duplicating text. */
export function matchSpans(
  text: string,
  tokens: string[],
  mode: "snippet" | "highlight",
) {
  const folded = text.toLocaleLowerCase();
  const offsets =
    folded.length === text.length ? undefined : sourceOffsets(text);
  const hits: Span[] = [];
  for (const token of tokens) {
    if (!token) continue;
    let at = folded.indexOf(token);
    while (at !== -1) {
      let start = offsets?.[at] ?? at;
      let end = at + token.length;
      if (offsets) {
        const last = offsets[end - 1];
        end = last + ((text.codePointAt(last) ?? 0) > 0xffff ? 2 : 1);
      }
      if (mode === "snippet") {
        start = Math.max(0, start - 25);
        end = Math.min(text.length, end + 45);
        if (start && splitsPair(text, start)) start--;
        if (splitsPair(text, end)) end++;
      }
      hits.push({ start, end });
      if (mode === "snippet") break;
      at = folded.indexOf(token, at + token.length);
    }
  }
  hits.sort((a, b) => a.start - b.start);
  const spans: Span[] = [];
  for (const hit of hits) {
    const last = spans.at(-1);
    if (last && hit.start <= last.end) last.end = Math.max(last.end, hit.end);
    else spans.push(hit);
  }
  return spans;
}
