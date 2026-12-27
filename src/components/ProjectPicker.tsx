import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  CaretDown,
  Check,
  FolderSimple,
  MagnifyingGlass,
  Plus,
} from "@phosphor-icons/react";
import type { Project } from "../model";
import { saveProjectName } from "../personal-commands";
import {
  matchingProjects,
  projectLabel,
  projectDetails,
} from "../project-display";
import type { WorkspaceContext } from "../useWorkspace";

type PickerProps = {
  label: string;
  projects: Project[];
  selected: string;
  choose: (id: string) => void;
} & (
  | { allowAll: true; commit?: never }
  | { allowAll?: false; commit: WorkspaceContext["commitPersonal"] }
);

/** Native popover positioning keeps the list out of scrolling panes.
 * Mount the searchable list only while open, never on every draft edit. */
export function ProjectPicker(props: PickerProps) {
  const { label, selected, projects, allowAll, choose } = props;
  const id = useId();
  const popup = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const caption = useMemo(() => {
    if (allowAll && !selected) return "全部项目";
    const project = projects.find((p) => p.id === selected);
    if (!project) return allowAll ? "项目已移除" : "重新选择项目";
    return (
      projectLabel(project, projects) + (project.archived ? "（已归档）" : "")
    );
  }, [allowAll, projects, selected]);
  function dismiss() {
    popup.current?.hidePopover();
    trigger.current?.focus({ preventScroll: true });
  }
  return (
    <>
      <button
        type="button"
        ref={trigger}
        className="project-picker"
        popoverTarget={id}
        aria-label={label}
        aria-describedby={id + "-value"}
        aria-expanded={open}
        aria-controls={id}
        title={label + " · " + caption}
      >
        <FolderSimple aria-hidden="true" />
        <span id={id + "-value"}>{caption}</span>
        <CaretDown aria-hidden="true" />
      </button>
      <div
        popover="auto"
        className="project-picker-menu"
        id={id}
        ref={popup}
        onToggle={(event) => setOpen(event.newState === "open")}
        onBlur={(event) => {
          if (
            event.relatedTarget &&
            event.relatedTarget !== trigger.current &&
            !event.currentTarget.contains(event.relatedTarget)
          )
            event.currentTarget.hidePopover();
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Escape") {
            event.preventDefault();
            dismiss();
          }
          if (
            event.key === "Tab" &&
            event.shiftKey &&
            event.target instanceof HTMLInputElement
          ) {
            event.preventDefault();
            dismiss();
          }
        }}
      >
        {open && (
          <ProjectChoices
            {...props}
            choose={(project) => {
              dismiss();
              choose(project);
            }}
          />
        )}
      </div>
    </>
  );
}

function ProjectChoices({
  projects,
  selected,
  allowAll,
  choose,
  commit,
}: PickerProps) {
  const list = useId();
  const input = useRef<HTMLInputElement>(null);
  const current = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState<string | undefined>(selected);
  const [error, setError] = useState("");
  const details = useMemo(() => projectDetails(projects), [projects]);
  const choices = useMemo(() => {
    const items = matchingProjects(projects, query).map((project) => ({
      id: project.id,
      name: project.name,
      detail: details.get(project.id) || project.workspace || project.subject,
      archived: project.archived,
    }));
    if (allowAll && !query.trim())
      items.unshift({
        id: "",
        name: "全部项目",
        detail: "",
        archived: false,
      });
    return items;
  }, [projects, details, allowAll, query]);
  const index = Math.max(
    0,
    choices.findIndex((item) => item.id === highlight),
  );
  const name = query.trim();
  const canCreate =
    commit && name && !projects.some((p) => p.name.trim() === name);
  useLayoutEffect(() => input.current?.focus({ preventScroll: true }), []);
  useLayoutEffect(() => {
    current.current?.scrollIntoView({ block: "nearest" });
  }, [index, choices]);
  return (
    <>
      <div className="picker-query">
        <MagnifyingGlass aria-hidden="true" />
        <input
          ref={input}
          role="combobox"
          aria-label="查找名称或目录"
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls={list}
          aria-activedescendant={
            choices.length ? list + "-" + index : undefined
          }
          type="search"
          placeholder="查找名称或目录"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setError("");
            setHighlight(undefined);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter") {
              event.preventDefault();
              if (
                !event.repeat &&
                !event.ctrlKey &&
                !event.altKey &&
                !event.metaKey &&
                choices[index]
              )
                choose(choices[index].id);
            }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const next =
                choices[index + (event.key === "ArrowDown" ? 1 : -1)];
              if (next) setHighlight(next.id);
            }
          }}
        />
      </div>
      <div
        id={list}
        role="listbox"
        aria-label="项目列表"
        className="picker-options"
      >
        {choices.map((item, i) => (
          <div
            id={list + "-" + i}
            role="option"
            key={item.id}
            aria-selected={item.id === selected}
            ref={i === index ? current : null}
            data-highlighted={i === index || undefined}
            title={[item.name, item.detail].filter(Boolean).join("\n")}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(item.id)}
          >
            <div>
              <span>{item.name}</span>
              {item.detail && <small>{item.detail}</small>}
            </div>
            {item.archived && <small>已归档</small>}
            {item.id === selected && <Check aria-hidden="true" />}
          </div>
        ))}
      </div>
      {!choices.length && <p role="status">没有匹配的项目</p>}
      {canCreate && (
        <button
          type="button"
          className="picker-create"
          title={"新建并选用项目 · " + name}
          onClick={() => {
            const id = crypto.randomUUID();
            if (
              commit(
                (store) => saveProjectName(store, { name, original: "" }, id),
                setError,
              )
            )
              choose(id);
          }}
        >
          <Plus aria-hidden="true" />
          <span>新建并选用“{name}”</span>
          <small>立即保存项目</small>
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
