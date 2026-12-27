import { periodRange, shiftDate, type Store } from "../model";
import { searchKinds, type SearchQuery } from "../search-index";
import { emptySearch } from "../useLocalSearch";
import { CaretDown, SlidersHorizontal } from "@phosphor-icons/react";
import { ProjectPicker } from "./ProjectPicker";

export function describeFilters(
  query: SearchQuery,
  today: string,
  labels: Map<string, string>,
) {
  const ranges: [string, string, string][] = [
    ["今天", today, today],
    ["本周", ...periodRange("周", 0, today)],
    ["本月", ...periodRange("月", 0, today)],
    ["近30天", shiftDate(today, -29), today],
  ];
  const range = ranges.find(
    ([, start, end]) => query.start === start && query.end === end,
  );
  const summary = [
    query.project && (labels.get(query.project) || "项目已移除"),
    query.type && query.type !== "all" && searchKinds[query.type],
    range?.[0] ||
      ((query.start || query.end) &&
        `${query.start || "不限"} 至 ${query.end || "不限"}`),
    query.evidence && "已保存依据",
    query.historical && "历史结论",
  ]
    .filter(Boolean)
    .join(" · ");
  return { ranges, range, summary };
}

export function SearchFilters({
  store,
  expanded,
  setExpanded,
  query,
  invalidRange,
  update,
  filters: { ranges, range, summary },
}: {
  store: Store;
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
  query: SearchQuery;
  invalidRange: boolean;
  update: (patch: Partial<SearchQuery>) => void;
  filters: ReturnType<typeof describeFilters>;
}) {
  return (
    <div className="search-filter-bar">
      <details
        className="search-refinements"
        open={expanded}
        onToggle={(event) => setExpanded(event.currentTarget.open)}
      >
        <summary>
          <SlidersHorizontal size={17} aria-hidden="true" />
          筛选
          <CaretDown size={13} aria-hidden="true" />
          {summary && <span title={summary}>{summary}</span>}
        </summary>
        <div className="search-presets" role="group" aria-label="快捷日期">
          {ranges.map(([name, start, end]) => (
            <button
              key={name}
              aria-pressed={range?.[0] === name}
              onClick={() =>
                update(
                  range?.[0] === name ? { start: "", end: "" } : { start, end },
                )
              }
            >
              {name}
            </button>
          ))}
        </div>
        <div className="search-filters">
          <div className="project-field">
            项目
            <ProjectPicker
              allowAll
              label="搜索项目"
              projects={store.projects}
              selected={query.project || ""}
              choose={(project) => update({ project })}
            />
          </div>
          <label>
            起始日期
            <input
              type="date"
              aria-label="搜索起始日期"
              aria-invalid={invalidRange}
              value={query.start}
              onChange={(e) => update({ start: e.target.value })}
            />
          </label>
          <label>
            结束日期
            <input
              type="date"
              aria-label="搜索结束日期"
              aria-invalid={invalidRange}
              value={query.end}
              onChange={(e) => update({ end: e.target.value })}
            />
          </label>
          <label>
            内容
            <select
              aria-label="搜索内容类型"
              value={query.type}
              onChange={(e) =>
                update({ type: e.target.value as SearchQuery["type"] })
              }
            >
              <option value="">全部内容</option>
              {Object.entries(searchKinds).map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="search-options">
          <label>
            <input
              type="checkbox"
              checked={query.evidence}
              onChange={(e) => update({ evidence: e.target.checked })}
            />
            搜索已保存依据
          </label>
          <label>
            <input
              type="checkbox"
              checked={query.historical}
              onChange={(e) => update({ historical: e.target.checked })}
            />
            包含历史结论
          </label>
        </div>
      </details>
      {summary && (
        <button
          className="text-button"
          onClick={() => update({ ...emptySearch, text: query.text })}
        >
          清除筛选
        </button>
      )}
    </div>
  );
}
