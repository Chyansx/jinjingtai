import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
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
import { nearbyDate } from "../workspace-runtime";
import { useLocalSearch } from "../useLocalSearch";
import { describeFilters, SearchFilters } from "./SearchFilters";
import { highlightedText } from "./HighlightedText";

function highlight(text: string, tokens: string[]) {
  return highlightedText(text, matchSpans(text, tokens, "highlight"));
}

const SearchHit = memo(function SearchHit({
  result: r,
  tokens,
  project,
  today,
}: {
  result: SearchResult;
  tokens: string[];
  project?: string;
  today: string;
}) {
  const named =
    r.kind === "record" || r.kind === "project" || r.kind === "thread";
  const title = named
    ? r.title
    : r.kind === "review"
      ? r.period + "回望"
      : searchKinds[r.kind];
  const projectName = r.project && project !== title ? project || "其他" : "";
  return (
    <>
      <span className="search-result-head">
        {named && !projectName && (
          <span className="search-result-kind">{searchKinds[r.kind]}</span>
        )}
        <strong>
          {r.matchedFields?.includes("标题") ? highlight(title, tokens) : title}
        </strong>
        {r.historical && <span className="history-warning">历史结论</span>}
        {r.date && (
          <time dateTime={r.date} title={r.date}>
            {nearbyDate(r.date, today)}
          </time>
        )}
        <ArrowUpRight
          className={r.kind === "record" ? "record-link" : undefined}
          aria-hidden="true"
        />
      </span>
      {projectName && (
        <span className="search-result-meta">
          {named && searchKinds[r.kind] + " · "}
          {projectName}
        </span>
      )}
      {r.snippet && (
        <span className="search-snippet">{highlight(r.snippet, tokens)}</span>
      )}
    </>
  );
});
export function GlobalSearch({
  store,
  today,
  open,
  selection,
  inert,
  notice,
  refine,
  close,
  onOpen,
  focusTarget = "result",
}: {
  store: Store;
  today: string;
  open: boolean;
  selection?: string;
  inert: boolean;
  notice: React.ReactNode;
  refine: () => void;
  close: () => void;
  onOpen: (
    result: SearchResult,
    sequence: string[],
    query: SearchQuery,
    rememberAnchor: () => void,
  ) => void;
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
  } = useLocalSearch(store, open, selection);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const labels = useMemo(
    () => projectLabelMap(store.projects),
    [store.projects],
  );
  const tokens = useMemo(() => searchTokens(query.text), [query.text]);
  const filters = useMemo(
    () => describeFilters(query, today, labels),
    [query, today, labels],
  );
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const scroll = useRef(0);
  const restoreFocus = useRef<"open" | "first" | "last" | "enter" | null>(null);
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
  useLayoutEffect(() => {
    restoreFocus.current = open ? "open" : null;
  }, [open, selection]);
  useLayoutEffect(() => {
    if (!selection || inert) return;
    list.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [selection, result, inert]);
  useEffect(() => {
    // Restoring a removed hit replaces the undo button and rebuilds the
    // worker index. Recover lost focus without disturbing a new query.
    if (
      open &&
      !restoreFocus.current &&
      document.activeElement === document.body
    )
      restoreFocus.current = "open";
    if (!restoreFocus.current || pending || (!open && inert)) return;
    const frame = requestAnimationFrame(() => {
      const intent = restoreFocus.current;
      restoreFocus.current = null;
      if (!intent) return;
      const items = buttons();
      if (intent === "enter") {
        if (document.activeElement === input.current) items[0]?.click();
        return;
      }
      if (open && list.current) list.current.scrollTop = scroll.current;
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
  }, [open, inert, pending, result, focusTarget, anchor, notice]);
  function goToPage(next: number, position: "first" | "last" = "first") {
    if (open) scroll.current = 0;
    restoreFocus.current = position;
    changePage(next);
  }
  function update(patch: Partial<SearchQuery>) {
    scroll.current = 0;
    restoreFocus.current = null;
    updateQuery(patch);
  }
  const total = result?.total || 0;
  function feedback() {
    if (pending) return "正在检索…";
    if (!active) return "输入关键词，或展开筛选，按日期、项目或内容类型查找。";
    if (!result || !total) return "没有找到符合条件的内容。";
    if (!open && result.recordIds.length < total)
      return `${total} 项结果 · ${result.recordIds.length} 条记录`;
    return `${total} 项结果`;
  }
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
  if (!open && !selection) return null;
  const criteria = [query.text.trim(), filters.summary]
    .filter(Boolean)
    .join(" · ");
  const panel = (
    <section
      className={open ? "dialog search-dialog" : "search-pane"}
      role={open ? "dialog" : "region"}
      aria-modal={open || undefined}
      inert={!open && inert}
      aria-labelledby="global-search-title"
      onKeyDown={navigate}
    >
      {open ? (
        <>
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
            expanded={filtersOpen}
            setExpanded={setFiltersOpen}
            filters={filters}
            query={query}
            invalidRange={invalidRange}
            update={update}
          />
        </>
      ) : (
        <header className="search-pane-header">
          <h2 id="global-search-title">搜索结果</h2>
          <button className="text-button" onClick={refine}>
            <MagnifyingGlass aria-hidden="true" />
            修改搜索
          </button>
        </header>
      )}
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
          {!open && (
            <span className="search-criteria" title={criteria}>
              {criteria}
            </span>
          )}
          <p role="status" className="muted">
            {feedback()}
          </p>
          {open && total > 0 && (
            <span>
              <kbd>↑</kbd> <kbd>↓</kbd> 选择　<kbd>Enter</kbd> 打开
            </span>
          )}
        </div>
      )}
      {notice}
      <div
        className="search-results"
        aria-busy={pending}
        ref={list}
        onScroll={(e) => {
          if (open) scroll.current = e.currentTarget.scrollTop;
        }}
      >
        {result?.results.map((r) => (
          <button
            className={`search-result ${r.kind === "record" && selection === r.id ? "selected ink-selected" : ""}`}
            aria-current={
              (r.kind === "record" && selection === r.id) || undefined
            }
            key={`${r.kind}:${r.id}`}
            data-search-result={`${r.kind}:${r.id}`}
            disabled={pending}
            onClick={() => {
              if (pending) return;
              onOpen(r, result.recordIds, query, () => {
                if (open || r.kind !== "record")
                  anchor.current = `${r.kind}:${r.id}`;
              });
            }}
          >
            <SearchHit
              result={r}
              tokens={tokens}
              project={labels.get(r.project)}
              today={today}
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
  );
  if (!open) return panel;
  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !window.getSelection()?.toString())
          close();
      }}
    >
      {panel}
    </div>
  );
}
