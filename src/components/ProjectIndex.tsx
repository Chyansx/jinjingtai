import { MagnifyingGlass, Plus } from "@phosphor-icons/react";
import { useLayoutEffect, useMemo, useRef } from "react";
import type { Project } from "../model";
import { matchingProjects, projectDetails } from "../project-display";

export function ProjectIndex({
  projects,
  selectedId,
  query,
  search,
  select,
  create,
}: {
  projects: Project[];
  selectedId: string;
  query: string;
  search: (value: string) => void;
  select: (id: string) => void;
  create: () => void;
}) {
  const details = useMemo(() => projectDetails(projects), [projects]);
  const options = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listed = useMemo(
    () => matchingProjects(projects, query),
    [projects, query],
  );
  const active = listed.filter((p) => p.id !== "unassigned" && !p.archived);
  const archived = listed.filter((p) => p.id !== "unassigned" && p.archived);
  const unassigned = listed.filter((p) => p.id === "unassigned");
  useLayoutEffect(() => {
    const pane = options.current;
    if (!pane) return;
    const selected = pane.querySelector<HTMLElement>(
      ".project-option.selected",
    );
    if (query || !selected) {
      pane.scrollTop = 0;
      return;
    }
    const bounds = pane.getBoundingClientRect();
    const current = selected.getBoundingClientRect();
    if (current.top < bounds.top) pane.scrollTop += current.top - bounds.top;
    else if (current.bottom > bounds.bottom)
      pane.scrollTop += current.bottom - bounds.bottom;
  }, [selectedId, query]);
  const visibleOptions = () =>
    [
      ...(options.current?.querySelectorAll<HTMLElement>(
        ".project-option,summary",
      ) ?? []),
    ].filter((node) => node.getClientRects().length > 0);
  const option = (project: Project) => {
    const detail = details.get(project.id);
    return (
      <button
        key={project.id}
        className={`project-option ${project.id === selectedId ? "selected ink-selected" : ""}`}
        onClick={() => {
          if (project.id !== selectedId) select(project.id);
        }}
        aria-pressed={project.id === selectedId}
        title={[project.name, project.subject, detail]
          .filter(Boolean)
          .join("\n")}
      >
        <strong>{project.name}</strong>
        {project.subject && <span>{project.subject}</span>}
        {detail && (
          <span className="project-option-path" title={detail}>
            {detail}
          </span>
        )}
      </button>
    );
  };
  return (
    <aside className="project-index">
      <header className="project-index-heading">
        <h2>项目</h2>
        <button
          className="text-button"
          onClick={create}
          aria-label="新建项目"
          title="新建项目"
        >
          <Plus />
          新建
        </button>
      </header>
      <label className="search">
        <MagnifyingGlass />
        <input
          ref={input}
          type="search"
          placeholder="查找名称或目录"
          aria-label="查找项目"
          value={query}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.nativeEvent.isComposing ||
              e.keyCode === 229 ||
              e.ctrlKey ||
              e.altKey ||
              e.metaKey
            )
              return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              visibleOptions()[0]?.focus();
            } else if (
              e.key === "Enter" &&
              listed.length === 1 &&
              listed[0].id !== selectedId
            ) {
              e.preventDefault();
              select(listed[0].id);
            } else if (e.key === "Escape" && query) {
              e.preventDefault();
              search("");
            }
          }}
        />
      </label>
      <div
        className="project-options"
        ref={options}
        onKeyDown={(event) => {
          if (
            event.ctrlKey ||
            event.metaKey ||
            event.altKey ||
            event.shiftKey ||
            !["ArrowDown", "ArrowUp"].includes(event.key)
          )
            return;
          const rows = visibleOptions();
          const at = rows.indexOf(event.target as HTMLElement);
          if (at < 0) return;
          event.preventDefault();
          if (!at && event.key === "ArrowUp") input.current?.focus();
          else rows[at + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
        }}
      >
        {active.map(option)}
        {!!archived.length && (
          <details
            className="archived-projects"
            open={
              !!query ||
              projects.some((p) => p.id === selectedId && p.archived) ||
              undefined
            }
          >
            <summary>已归档 · {archived.length}</summary>
            {archived.map(option)}
          </details>
        )}
        {!!unassigned.length && (
          <section className="unassigned-projects" aria-label="未归类记录">
            <h3>未归类</h3>
            {unassigned.map(option)}
          </section>
        )}
        {!listed.length && (
          <p className="project-index-empty" role="status">
            {query.trim() ? "没有匹配的项目。" : "还没有项目。"}
          </p>
        )}
      </div>
    </aside>
  );
}
