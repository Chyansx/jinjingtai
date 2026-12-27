import { ArrowUpRight, Plugs, WarningCircle } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import type { StatusJob } from "../ipc-contract";
import type { WorkspaceContext } from "../useWorkspace";
import {
  connected,
  describeError,
  applicationErrorMessage,
} from "../workspace-runtime";
import { Action } from "./Controls";
import { BacklogPanel } from "./BacklogPanel";
import { DayOrganizationInfo } from "./DayOrganizationInfo";

type DayActivityProps = Pick<
  WorkspaceContext,
  | "date"
  | "today"
  | "day"
  | "capture"
  | "captureDays"
  | "captureLabel"
  | "captureError"
  | "connectionHealth"
  | "libraryFailure"
  | "jobApplyErrors"
  | "activeEditDate"
  | "prepareDay"
  | "cancelJob"
  | "inspectDay"
  | "chooseDate"
  | "retryJobApply"
  | "setMaterialReview"
>;

// Application errors can outlive the latest job. Keep all of them actionable,
// but only show the transient state of the most recent job for this day.
function JobFeedback({
  job,
  context,
}: {
  job: StatusJob;
  context: DayActivityProps;
}) {
  const {
    setMaterialReview,
    cancelJob,
    prepareDay,
    activeEditDate,
    inspectDay,
  } = context;
  if (job.applied) {
    const missed =
      (job.unprocessed?.length ?? 0) + (job.skippedSources?.length ?? 0);
    return missed ? (
      <button className="text-button" onClick={() => setMaterialReview(job.id)}>
        {missed} 份内容未纳入本次整理
      </button>
    ) : null;
  }
  if (job.state === "running")
    return (
      <span role="status">
        正在整理，可以继续浏览
        <button className="text-button" onClick={() => cancelJob(job.id)}>
          取消整理
        </button>
      </span>
    );
  if (job.state === "failed")
    return (
      <span role="alert">
        整理失败：{describeError(job.error || "CODEX_UNAVAILABLE")}
        <button className="text-button" onClick={prepareDay}>
          重新选择材料
        </button>
      </span>
    );
  if (job.state === "cancelled") return <span>整理已取消，原内容保留</span>;
  if (job.saveBlocked)
    return (
      <button
        className="text-button"
        data-reading-link={`job:${job.id}`}
        onClick={() => inspectDay(job.date, job.id)}
      >
        部分记录需修复，整理结果暂未保存
      </button>
    );
  return (
    <span role="status">
      {activeEditDate === job.date
        ? "整理完成，保存或关闭当前编辑后可查看"
        : "正在保存整理结果"}
    </span>
  );
}

export function DayActivity(
  context: DayActivityProps & { children?: ReactNode },
) {
  const {
    date,
    today,
    day,
    capture,
    captureDays,
    captureLabel,
    captureError,
    connectionHealth,
    libraryFailure,
    jobApplyErrors,
    chooseDate,
    prepareDay,
    inspectDay,
    retryJobApply,
  } = context;
  if (!connected)
    return (
      <div className="day-actions">
        <div className="day-tools">{context.children}</div>
      </div>
    );
  const jobs = capture?.jobs.filter((j) => j.date === date) || [];
  const job = jobs.at(-1);
  const organizing =
    job?.state === "running" ||
    (job?.state === "complete" && !job.applied && !jobApplyErrors[job.id]);
  const hasConnection =
    !!capture?.config?.instructionFiles?.length && !capture.config.disconnected;
  const organized = captureDays.get(date)?.organized;
  const organizeLabel = date === today ? "整理今天" : "整理本日";
  const canOrganize = hasConnection || day.materialCount > 0;
  const connectionIssue = captureError || connectionHealth.hasError;
  const ConnectionIcon = connectionIssue ? WarningCircle : Plugs;
  return (
    <>
      <div className="day-actions">
        {!libraryFailure && (organized || day.materialCount > 0) && (
          <div className="day-overview" aria-label="本日进展状态">
            {organized ? (
              <>
                <strong>本日已整理</strong>
                <DayOrganizationInfo count={day.materialCount} />
              </>
            ) : (
              <span className="new-materials">
                {day.materialCount} 条内容可整理
              </span>
            )}
          </div>
        )}
        {captureLabel &&
          (!capture && !captureError ? (
            <span role="status">{captureLabel}</span>
          ) : (
            <button
              className="text-button capture-link"
              data-reading-link="connection"
              data-warning={connectionIssue || undefined}
              onClick={() => inspectDay(null)}
              title="查看 Codex 连接设置"
            >
              <ConnectionIcon aria-hidden="true" />
              {captureLabel}
              <ArrowUpRight aria-hidden="true" />
            </button>
          ))}
        {day.issueCount > 0 && (
          <button
            className="text-button capture-link"
            data-warning
            data-reading-link="day-issues"
            onClick={() => inspectDay()}
          >
            <WarningCircle aria-hidden="true" />
            部分记录需要检查
            <ArrowUpRight aria-hidden="true" />
          </button>
        )}
        {!libraryFailure && (
          <BacklogPanel
            key={date}
            days={captureDays}
            date={date}
            today={today}
            chooseDate={chooseDate}
          />
        )}
        <div className="day-tools">
          {context.children}
          {canOrganize && (
            <Action
              ink={!!day.materialCount && !organized}
              disabled={!!libraryFailure || organizing}
              onClick={prepareDay}
            >
              {job?.saveBlocked
                ? "结果等待修复"
                : organizing
                  ? "正在整理…"
                  : organizeLabel}
            </Action>
          )}
        </div>
      </div>
      <div className="capture-status">
        {jobs
          .filter((j) => !j.applied && jobApplyErrors[j.id])
          .map((j) => (
            <span
              key={`apply-${j.id}`}
              role="alert"
              data-job-apply-error={j.id}
            >
              整理结果未保存：{applicationErrorMessage(jobApplyErrors[j.id])}
              。原材料保留，自动重试已停止。{" "}
              <button
                className="text-button"
                onClick={() => retryJobApply(j.id)}
              >
                重试保存
              </button>{" "}
              <button
                className="text-button"
                data-reading-link={`job:${j.id}`}
                onClick={() => inspectDay(j.date, j.id)}
              >
                查看保存问题
              </button>
            </span>
          ))}
        {job && !jobApplyErrors[job.id] && (
          <JobFeedback job={job} context={context} />
        )}
      </div>
    </>
  );
}
