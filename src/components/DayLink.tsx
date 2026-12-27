import { ArrowUpRight } from "@phosphor-icons/react";
import { formatDate, nearbyDate } from "../workspace-runtime";

export function DayLink({
  date,
  chooseDate,
  relativeTo,
}: {
  date: string;
  chooseDate: (date: string) => void;
  relativeTo?: string;
}) {
  return (
    <button
      className="date-link"
      data-reading-link={`day:${date}`}
      onClick={() => chooseDate(date)}
      title="在工作台查看全天记录"
      aria-label={"在工作台查看" + formatDate(date)}
    >
      <time dateTime={date}>
        {relativeTo ? nearbyDate(date, relativeTo) : formatDate(date)}
      </time>
      <ArrowUpRight aria-hidden="true" />
    </button>
  );
}
