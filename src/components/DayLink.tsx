import { ArrowUpRight } from "@phosphor-icons/react";
import { formatDate } from "../workspace-runtime";

export function DayLink({
  date,
  chooseDate,
}: {
  date: string;
  chooseDate: (date: string) => void;
}) {
  return (
    <button
      className="date-link"
      data-reading-link={`day:${date}`}
      onClick={() => chooseDate(date)}
      title="在工作台查看全天记录"
      aria-label={"在工作台查看" + formatDate(date)}
    >
      <time dateTime={date}>{formatDate(date)}</time>
      <ArrowUpRight aria-hidden="true" />
    </button>
  );
}
