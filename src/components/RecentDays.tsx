import { useMemo } from "react";
import { ArrowRight } from "@phosphor-icons/react";
import { recentDayPreviews } from "../day-state";
import { projectLabelMap } from "../project-display";
import { formatDate } from "../workspace-runtime";
import type { WorkspaceContext } from "../useWorkspace";

export function RecentDays({
  store,
  workContext,
  recordDays,
  date,
  chooseDate,
}: Pick<
  WorkspaceContext,
  "store" | "workContext" | "recordDays" | "date" | "chooseDate"
>) {
  const previews = useMemo(
    () => recentDayPreviews(store, workContext, recordDays, date),
    [store, workContext, recordDays, date],
  );
  const labels = useMemo(
    () => projectLabelMap(store.projects),
    [store.projects],
  );
  if (!previews.length) return null;
  return (
    <section className="recent-days" aria-labelledby="recent-heading">
      <h2 id="recent-heading">最近记录</h2>
      {previews.map(({ date: target, title, project }) => {
        const note = store.notes[target];
        const label = project
          ? labels.get(project) || "其他"
          : note?.lesson?.trim() || note?.tomorrow?.trim()
            ? "当日回顾"
            : "历史记录";
        return (
          <button
            key={target}
            data-reading-link={`recent:${target}`}
            onClick={() => chooseDate(target, true)}
          >
            <time dateTime={target}>
              {target.slice(0, 4) === date.slice(0, 4)
                ? `${Number(target.slice(5, 7))}月${Number(target.slice(-2))}日`
                : formatDate(target)}
            </time>
            <strong title={title}>{title}</strong>
            <span title={label}>{label}</span>
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        );
      })}
    </section>
  );
}
