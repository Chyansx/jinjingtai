import { useEffect, useMemo, useRef, type KeyboardEvent } from "react";
import {
  ArrowUpRight,
  MagnifyingGlass,
  X,
  XCircle,
} from "@phosphor-icons/react";
import { IconButton } from "./Controls";
import type { Store } from "../model";
import { matchSpans, searchTokens } from "../text-match";
import {
  SEARCH_PAGE_SIZE,
  searchKinds,
  type SearchQuery,
  type SearchResult,
} from "../search-index";
import { projectLabelMap } from "../project-display";
import { useLocalSearch } from "../useLocalSearch";
import { SearchFilters } from "./SearchFilters";
function highlight(text: string, tokens: string[]) {
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  for (const { start, end } of matchSpans(text, tokens, "highlight")) {
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(<mark key={start}>{text.slice(start, end)}</mark>);
    cursor = end;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

function SearchHit({
  result: r,
  tokens,
  project,
}: {
  result: SearchResult;
  tokens: string[];
  project?: string;
}) {
  const named =
    r.kind === "record" || r.kind === "project" || r.kind === "thread";
  const title = named
    ? r.title
    : r.kind === "review"
      ? r.period + "回望"
      : searchKinds[r.kind];
  return (
    <>
      <span className="search-result-head">
        {named && (
          <span className="search-result-kind">{searchKinds[r.kind]}</span>
        )}
        <strong>
          {r.matchedFields?.includes("标题") ? highlight(title, tokens) : title}
        </strong>
        {r.historical && <span className="history-warning">历史结论</span>}
        {r.date && <time dateTime={r.date}>{r.date}</time>}
        <ArrowUpRight aria-hidden="true" />
      </span>
      {r.project && project !== title && (
        <span className="search-result-meta">{project || "其他"}</span>
      )}
      {r.snippet && (
        <span className="search-snippet">{highlight(r.snippet, tokens)}</span>
      )}
    </>
  );
}
export function GlobalSearch({
  store,
  today,
  open,
  close,
  onOpen,
  focusTarget = "result",
}: {
  store: Store;
  today: string;
  open: boolean;
  close: () => void;
  onOpen: (result: SearchResult, sequence: string[]) => void;
  focusTarget?: "input" | "result";
}) {
  const {
    query,
    result,
    page,
    error,
    anchor,
    pending,
    active,
    invalidRange,
    changePage,
    updateQuery,
    retry,
  } = useLocalSearch(store, open);
  const labels = useMemo(
    () => projectLabelMap(store.projects),
    [store.projects],
  );
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const scroll = useRef(0);
  const restoreFocus = useRef<"open" | "first" | "last" | "enter" | null>(
    "open",
  );
  const buttons = () =>
    Array.from(
      list.current?.querySelectorAll<HTMLButtonElement>(
        "[data-search-result]",
      ) || [],
    );
  function focusResult(target: HTMLButtonElement) {
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }
  useEffect(() => {
    if (!open) {
      restoreFocus.current = "open";
      return;
    }
    if (!restoreFocus.current || pending) return;
    const frame = requestAnimationFrame(() => {
      const intent = restoreFocus.current;
      restoreFocus.current = null;
      if (!intent) return;
      const items = buttons();
      if (intent === "enter") {
        if (document.activeElement === input.current) items[0]?.click();
        return;
      }
      if (list.current) list.current.scrollTop = scroll.current;
      const target =
        intent === "first"
          ? items[0]
          : intent === "last"
            ? items.at(-1)
            : focusTarget === "result"
              ? items.find(
                  (item) => item.dataset.searchResult === anchor.current,
                )
              : undefined;
      if (target) focusResult(target);
      else input.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, pending, result, focusTarget, anchor]);
  function goToPage(next: number, position: "first" | "last" = "first") {
    scroll.current = 0;
    restoreFocus.current = position;
    changePage(next);
  }
  function update(patch: Partial<SearchQuery>) {
    scroll.current = 0;
    restoreFocus.current = null;
    updateQuery(patch);
  }
  const total = result?.total || 0;
  const hasNext = (page + 1) * SEARCH_PAGE_SIZE < total;
  function navigate(event: KeyboardEvent<HTMLElement>) {
    const target = event.target;
    if (
      event.nativeEvent.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    if (target === input.current && event.key === "Enter") {
      event.preventDefault();
      if (event.repeat) return;
      if (pending) restoreFocus.current = "enter";
      else buttons()[0]?.click();
      return;
    }
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    if (
      target !== input.current &&
      !(target instanceof HTMLButtonElement && target.dataset.searchResult)
    )
      return;
    const items = buttons();
    if (!items.length) return;
    event.preventDefault();
    const down = event.key === "ArrowDown";
    if (target === input.current) {
      focusResult(items[down ? 0 : items.length - 1]);
      return;
    }
    const i = items.indexOf(target as HTMLButtonElement);
    if (i === 0 && !down) {
      if (page) goToPage(page - 1, "last");
      else input.current?.focus();
    } else if (i === items.length - 1 && down) {
      if (hasNext) goToPage(page + 1);
    } else if (i >= 0) focusResult(items[i + (down ? 1 : -1)]);
  }
  if (!open) return null;
  const tokens = searchTokens(query.text);
  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !window.getSelection()?.toString())
          close();
      }}
    >
      <section
        className="dialog search-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="global-search-title"
        onKeyDown={navigate}
      >
        <header className="section-head">
          <h2 id="global-search-title">搜索本地资料</h2>
          <IconButton label="关闭搜索" onClick={close}>
            <X />
          </IconButton>
        </header>
        <div className="search-box">
          <MagnifyingGlass size={20} aria-hidden="true" />
          <input
            ref={input}
            autoFocus
            type="search"
            aria-label="全文搜索"
            placeholder="搜索标题或正文，多个关键词用空格分开"
            value={query.text}
            onChange={(e) => update({ text: e.target.value })}
          />
          {query.text && (
            <IconButton
              label="清空关键词"
              onClick={() => {
                update({ text: "" });
                input.current?.focus();
              }}
            >
              <XCircle size={18} />
            </IconButton>
          )}
        </div>
        <SearchFilters
          store={store}
          labels={labels}
          query={query}
          today={today}
          invalidRange={invalidRange}
          update={update}
        />
        {invalidRange ? (
          <p role="alert" className="form-error">
            起始日期不能晚于结束日期，请调整筛选日期。
          </p>
        ) : error ? (
          <p role="alert" className="form-error">
            {error}
            <button className="text-button" onClick={retry}>
              重试
            </button>
          </p>
        ) : (
          <div className="search-feedback">
            <p role="status" className="muted">
              {pending
                ? "正在检索…"
                : active
                  ? total
                    ? `${total} 项结果`
                    : "没有找到符合条件的内容。"
                  : "输入关键词，或展开筛选，按日期、项目或内容类型查找。"}
            </p>
            {total > 0 && (
              <span>
                <kbd>↑</kbd> <kbd>↓</kbd> 选择　<kbd>Enter</kbd> 打开
              </span>
            )}
          </div>
        )}
        <div
          className="search-results"
          aria-busy={pending}
          ref={list}
          onScroll={(e) => (scroll.current = e.currentTarget.scrollTop)}
        >
          {result?.results.map((r) => (
            <button
              className="search-result"
              key={`${r.kind}:${r.id}`}
              data-search-result={`${r.kind}:${r.id}`}
              disabled={pending}
              onClick={() => {
                if (pending) return;
                anchor.current = `${r.kind}:${r.id}`;
                onOpen(r, result.recordIds);
              }}
            >
              <SearchHit
                result={r}
                tokens={tokens}
                project={labels.get(r.project)}
              />
            </button>
          ))}
        </div>
        {total > SEARCH_PAGE_SIZE && (
          <div className="dialog-actions">
            <button
              className="text-button"
              disabled={!page}
              onClick={() => goToPage(page - 1)}
            >
              上一页
            </button>
            <span>
              {page + 1} / {Math.ceil(total / SEARCH_PAGE_SIZE)}
            </span>
            <button
              className="text-button"
              disabled={!hasNext}
              onClick={() => goToPage(page + 1)}
            >
              下一页
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
