import { CaretDown } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import type { CaptureDays } from "../day-state";
export function BacklogPanel({
  days,
  date,
  today,
  chooseDate,
}: {
  days: CaptureDays;
  date: string;
  today: string;
  chooseDate: (date: string, followLink: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const entries = useMemo(
    () =>
      Array.from(days, ([date, counts]) => ({ date, ...counts }))
        .filter(
          (d) =>
            d.date !== date &&
            d.date <= today &&
            (d.materialCount || d.issueCount || d.failed || d.unsaved),
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    [days, date, today],
  );
  if (!entries.length) return null;
  const pending = entries.filter(
    (d) => !d.organized || d.issueCount || d.failed || d.unsaved,
  );
  const additions = entries.filter(
    (d) => d.organized && !d.issueCount && !d.failed && !d.unsaved,
  );
  const rows = (days: typeof entries) => (
    <div className="backlog-list">
      {days.map((d) => (
        <button
          key={d.date}
          data-reading-link="backlog"
          onClick={() => chooseDate(d.date, true)}
        >
          <strong>{d.date}</strong>
          <span>
            {[
              d.materialCount
                ? `${d.organized ? "整理后新增" : "可整理"} ${d.materialCount} 条内容`
                : "",
              d.issueCount ? "部分记录需要检查" : "",
              d.failed ? "上次整理失败" : "",
              d.unsaved ? "整理结果尚未保存" : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </button>
      ))}
    </div>
  );
  return (
    <details
      className="backlog-panel"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary data-reading-link="backlog">
        其他日期的记录
        <CaretDown aria-hidden="true" />
      </summary>
      {open && rows(pending)}
      {!!additions.length && (
        <details className="organized-additions">
          <summary>已整理日期的新内容</summary>
          {open && rows(additions)}
        </details>
      )}
    </details>
  );
}
