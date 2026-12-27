import { useLayoutEffect, useMemo, useState } from "react";
import { CaretDown, CaretUp, MagnifyingGlass } from "@phosphor-icons/react";
import type { RecordItem } from "../model";
import type { WorkspaceContext } from "../useWorkspace";
import { matchSpans, searchTokens } from "../text-match";
import { highlightedText } from "./HighlightedText";
import { IconButton } from "./Controls";

function recordMatches(r: RecordItem, query: string, includeEvidence: boolean) {
  const tokens = searchTokens(query);
  let count = 0;
  const field = (text?: string) => {
    const start = count;
    const spans = text ? matchSpans(text, tokens, "highlight") : [];
    count += spans.length;
    return { start, spans };
  };
  const title = field(r.title);
  const summary = field(
    r.summary && ![r.title, r.change, r.next].includes(r.summary)
      ? r.summary
      : undefined,
  );
  const change = field(r.change);
  const next = field(r.next);
  const evidence = field(includeEvidence ? r.evidence : undefined);
  return { title, summary, change, next, evidence, count };
}

/** Highlight the current record, never a stale search snippet. Only an
 * explicit jump scrolls the reader, so returning from a correction retains
 * the original position, and opening a record still shows its status. */
export function useRecordMatches({
  drawer,
  readingSource,
  returnToRecord,
  evidence,
  setEvidence,
  contentRef,
}: Pick<
  WorkspaceContext,
  | "drawer"
  | "readingSource"
  | "returnToRecord"
  | "evidence"
  | "setEvidence"
  | "contentRef"
>) {
  const record =
    drawer?.mode === "view" && !returnToRecord ? drawer.record : undefined;
  const query =
    readingSource && readingSource.kind !== "originals"
      ? readingSource.text.trim()
      : "";
  const includeEvidence =
    readingSource?.kind === "search" && !!readingSource.evidence;
  const matches = useMemo(
    () =>
      record && query ? recordMatches(record, query, includeEvidence) : null,
    [record, query, includeEvidence],
  );
  const [jump, setJump] = useState<{
    matches: NonNullable<typeof matches>;
    index: number;
  }>();
  const count = matches
    ? evidence
      ? matches.count
      : matches.evidence.start
    : 0;
  const active =
    jump && jump.matches === matches && jump.index < count ? jump.index : -1;
  useLayoutEffect(() => {
    if (!jump) return;
    if (active < 0) {
      setJump(undefined);
      return;
    }
    const pane = contentRef.current;
    const target = pane?.querySelector("mark[aria-current]");
    if (!pane || !target) return;
    const top =
      target.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    pane.scrollTop += top - pane.clientHeight / 3;
  }, [jump, active, contentRef]);

  if (!matches || !matches.count || !record) return;
  const showEvidence = !evidence && matches.evidence.spans.length > 0;
  const previous = active <= 0 ? count - 1 : active - 1;
  const next = (active + 1) % Math.max(1, count);
  const locate = (backwards: boolean) =>
    setJump({ matches, index: backwards ? previous : next });
  const canLocate = matches.count > matches.title.spans.length;
  const render = (
    name: "title" | "summary" | "change" | "next" | "evidence",
  ) => {
    const { start, spans } = matches[name];
    return highlightedText(record[name] || "", spans, active - start);
  };
  return {
    render,
    locate: canLocate && count > 0 ? locate : undefined,
    showSummary: !!matches.summary.spans.length,
    navigation: canLocate && (
      <div className="reader-find" role="group" aria-label="在记录中定位">
        <MagnifyingGlass aria-hidden="true" />
        <span className="reader-find-query" title={query}>
          {query}
        </span>
        {showEvidence && (
          <button
            className="text-button"
            onClick={() => {
              setEvidence(true);
              setJump({ matches, index: matches.evidence.start });
            }}
          >
            查看匹配依据
          </button>
        )}
        {count === 1 ? (
          <button
            className="text-button"
            title="定位匹配（F3）"
            aria-keyshortcuts="F3"
            onClick={() => locate(false)}
          >
            定位匹配
          </button>
        ) : (
          count > 1 && (
            <>
              <span role="status">
                {active < 0 ? count + " 处" : active + 1 + " / " + count}
              </span>
              <IconButton
                label="上一处匹配"
                title="上一处匹配（Shift + F3）"
                aria-keyshortcuts="Shift+F3"
                onClick={() => locate(true)}
              >
                <CaretUp />
              </IconButton>
              <IconButton
                label="下一处匹配"
                title="下一处匹配（F3）"
                aria-keyshortcuts="F3"
                onClick={() => locate(false)}
              >
                <CaretDown />
              </IconButton>
            </>
          )
        )}
      </div>
    ),
  };
}
