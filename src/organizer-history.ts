import type { StatusJob, Usage } from "./ipc-contract.ts";

export const historyBatch = 30;
export const historyStates = {
  all: "全部状态",
  pending: "未保存",
  saved: "已保存",
  running: "整理中",
  failed: "失败",
  cancelled: "已取消",
};
export type HistoryFilter = keyof typeof historyStates;

export function historyState(job: StatusJob) {
  return job.state !== "complete"
    ? job.state
    : job.applied
      ? "saved"
      : "pending";
}

function started(job: StatusJob) {
  const time = Date.parse(job.startedAt || job.date);
  return Number.isFinite(time) ? time : 0;
}

/** Count recorded usage over the complete selection. An unreported receipt
 * has no known cost, so it cannot be counted as a zero-token run. */
export function historyView(
  jobs: StatusJob[],
  date: string,
  filter: HistoryFilter,
) {
  const rows: StatusJob[] = [];
  const dates = new Set<string>();
  if (date) dates.add(date);
  const usage: Usage = { input_tokens: 0, output_tokens: 0 };
  let measured = 0;
  for (const job of jobs) {
    if (job.date) dates.add(job.date);
    if (
      (date && job.date !== date) ||
      (filter !== "all" && historyState(job) !== filter)
    )
      continue;
    rows.push(job);
    if (job.usage) {
      measured++;
      usage.input_tokens += job.usage.input_tokens;
      usage.output_tokens += job.usage.output_tokens;
      if (job.usage.cached_input_tokens)
        usage.cached_input_tokens =
          (usage.cached_input_tokens ?? 0) + job.usage.cached_input_tokens;
    }
  }
  rows.sort((a, b) => started(b) - started(a));
  return { rows, dates: [...dates].sort().reverse(), measured, usage };
}
