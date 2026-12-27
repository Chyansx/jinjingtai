import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type {
  ApiCall,
  OrganizerHistory as History,
  Status,
  StatusJob,
} from "../ipc-contract";
import {
  describeError,
  formatUsage,
  applicationErrorMessage,
} from "../workspace-runtime";
import {
  historyBatch,
  historyStates,
  historyState,
  historyView,
  type HistoryFilter,
} from "../organizer-history";

type Props = {
  api: ApiCall;
  capture: Status | null;
  libraryId: string;
  jobApplyErrors: Readonly<Record<string, string>>;
  retryJobApply: (id: string) => void;
  initialDate: string | null;
  initialJob?: string;
  unsavedRequest: number;
};

function historyTime(job: Pick<StatusJob, "date" | "startedAt">) {
  const time = job.startedAt ? new Date(job.startedAt) : null;
  const clock =
    time && Number.isFinite(time.getTime())
      ? time.toLocaleTimeString("zh-CN")
      : "";
  return [job.date || "日期未留存", clock].filter(Boolean).join(" · ");
}

function HistorySection({
  title,
  children,
}: {
  title: string;
  children: () => ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <details
      onToggle={(event) => {
        if (event.target === event.currentTarget)
          setExpanded(event.currentTarget.open);
      }}
    >
      <summary>{title}</summary>
      {expanded && children()}
    </details>
  );
}

function Receipt({ detail, close }: { detail: History; close: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.scrollIntoView({ block: "start" });
    title.current?.focus({ preventScroll: true });
  }, [detail]);
  return (
    <section
      className="settings-section history-receipt"
      aria-labelledby="history-title"
    >
      <div className="section-head">
        <h3 id="history-title" tabIndex={-1} ref={title}>
          {historyTime(detail)} 的整理记录
        </h3>
        <button className="text-button" onClick={close}>
          收起记录
        </button>
      </div>
      <p>
        {detail.model || "模型未留存"} /{" "}
        {detail.reasoningEffort || "强度未留存"} · {formatUsage(detail.usage)}
      </p>
      {detail.error && <p role="alert">{describeError(detail.error)}</p>}
      <HistorySection title="实际发送的初始输入">
        {() =>
          detail.requestText !== null ? (
            <pre>{detail.requestText}</pre>
          ) : (
            <p>
              这次旧任务没有保存原始输入。下方的本地材料仅供核对，无法据此还原实际发送的内容。
            </p>
          )
        }
      </HistorySection>
      <HistorySection title={`已整理事项目录（${detail.directory.length} 项）`}>
        {() => <pre>{JSON.stringify(detail.directory, null, 2)}</pre>}
      </HistorySection>
      <HistorySection
        title={`授权的本地材料（${detail.materials.length} 份，全文不一定发送）`}
      >
        {() =>
          detail.materials.map((m) => (
            <details key={m.id}>
              <summary>
                {m.groupOnly ? "旧事项依据 · " : "新增 · "}
                {m.title}
              </summary>
              <p>{m.summary}</p>
              <small>{m.id}</small>
            </details>
          ))
        }
      </HistorySection>
      <HistorySection title="短编号与实际来源对应">
        {() => <pre>{JSON.stringify(detail.sourceAliases, null, 2)}</pre>}
      </HistorySection>
      <HistorySection title="按需读取记录">
        {() => (
          <>
            {detail.readStats ? (
              <pre>{JSON.stringify(detail.readStats, null, 2)}</pre>
            ) : (
              <p>本次未留存读取记录。</p>
            )}
            <p>旧任务可能只记录请求和字符数，没有保存返回原文。</p>
          </>
        )}
      </HistorySection>
      <HistorySection title="模型返回结果">
        {() => (
          <pre>
            {detail.result
              ? JSON.stringify(detail.result, null, 2)
              : "尚无可展示的返回结果"}
          </pre>
        )}
      </HistorySection>
      <HistorySection title="未处理及未保存的来源">
        {() => (
          <pre>
            {JSON.stringify(
              {
                unprocessed: detail.unprocessed,
                skippedSources: detail.skippedSources,
              },
              null,
              2,
            )}
          </pre>
        )}
      </HistorySection>
    </section>
  );
}

function historyLabel(job: StatusJob, error?: string) {
  if (historyState(job) !== "pending") return historyStates[historyState(job)];
  if (error) return "结果未保存";
  return job.saveBlocked ? "等待修复记录后保存" : "整理完成，等待保存";
}

export function OrganizerHistory({
  api,
  capture,
  libraryId,
  jobApplyErrors,
  retryJobApply,
  initialDate,
  initialJob,
  unsavedRequest,
}: Props) {
  const [open, setOpen] = useState(!!initialDate);
  const [date, setDate] = useState(initialDate || "");
  const [filter, setFilter] = useState<HistoryFilter>(
    initialJob ? "pending" : "all",
  );
  const [detail, setDetail] = useState<History | null>(null);
  const [error, setError] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const previousRequest = useRef(unsavedRequest);
  const view = useMemo(
    () => historyView(open ? capture?.jobs || [] : [], date, filter),
    [open, capture?.jobs, date, filter],
  );
  const { rows, dates, measured, usage } = view;
  const [limit, setLimit] = useState(() => {
    const position = initialJob
      ? rows.findIndex((job) => job.id === initialJob)
      : -1;
    return Math.max(position + 1, historyBatch);
  });
  const current = detail ? rows.find((job) => job.id === detail.id) : undefined;
  function reset() {
    setLimit(historyBatch);
    setDetail(null);
    setError("");
    if (list.current) list.current.scrollTop = 0;
  }
  useEffect(() => {
    if (previousRequest.current === unsavedRequest) return;
    previousRequest.current = unsavedRequest;
    setOpen(true);
    setDate("");
    setFilter("pending");
    reset();
  }, [unsavedRequest]);
  function show(id: string, button: HTMLButtonElement) {
    try {
      const receipt = api("organizer-history", id, libraryId);
      if (receipt.id !== id) throw Error("JOB_MISSING");
      trigger.current = button;
      setDetail(receipt);
      setError("");
    } catch (e) {
      setDetail(null);
      setError(describeError((e as Error).message));
    }
  }
  function close() {
    setDetail(null);
    if (trigger.current?.isConnected) {
      trigger.current.scrollIntoView({ block: "nearest" });
      trigger.current.focus({ preventScroll: true });
    }
  }
  return (
    <details
      className="settings-explanation organizer-history"
      open={open}
      onToggle={(event) => {
        if (event.target !== event.currentTarget) return;
        setOpen(event.currentTarget.open);
        if (!event.currentTarget.open) reset();
      }}
    >
      <summary>整理历史与用量</summary>
      {open && (
        <>
          <div className="organizer-history-filter">
            <label>
              日期
              <select
                aria-label="整理历史日期"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  reset();
                }}
              >
                <option value="">全部日期</option>
                {dates.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <label>
              状态
              <select
                aria-label="整理历史状态"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value as HistoryFilter);
                  reset();
                }}
              >
                {Object.entries(historyStates).map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {(date || filter !== "all") && (
              <button
                className="text-button"
                onClick={() => {
                  setDate("");
                  setFilter("all");
                  reset();
                }}
              >
                清除筛选
              </button>
            )}
          </div>
          <p role="status" className="history-count">
            {rows.length
              ? `已显示 ${Math.min(limit, rows.length)} / ${rows.length} 次整理`
              : date || filter !== "all"
                ? "没有符合筛选条件的整理记录。"
                : "还没有整理记录。"}
            {measured > 0 &&
              ` · 其中 ${measured} 次有用量记录，合计${formatUsage(usage)}`}
          </p>
          {Object.keys(jobApplyErrors).length > 0 && (
            <p role="alert">
              有整理结果尚未保存。原材料保留，自动重试已停止，可在对应记录下重试保存。
            </p>
          )}
          <div className="organizer-history-list" ref={list}>
            {rows.slice(0, limit).map((job) => (
              <div
                className="organizer-history-entry"
                key={job.id}
                data-history-job={job.id}
              >
                <div className="organizer-history-entry-head">
                  <p>
                    {historyTime(job)} ·{" "}
                    {historyLabel(job, jobApplyErrors[job.id])}
                  </p>
                  <button
                    className="text-button"
                    aria-expanded={detail?.id === job.id}
                    onClick={(e) => show(job.id, e.currentTarget)}
                  >
                    查看记录
                  </button>
                </div>
                {job.error && <p role="alert">{describeError(job.error)}</p>}
                {jobApplyErrors[job.id] && (
                  <p role="alert">
                    {applicationErrorMessage(jobApplyErrors[job.id])}{" "}
                    <button
                      className="text-button"
                      onClick={() => retryJobApply(job.id)}
                    >
                      重试保存
                    </button>
                  </p>
                )}
                <HistorySection title="模型与用量">
                  {() => (
                    <p>
                      {job.model || "模型未留存"} /{" "}
                      {job.reasoningEffort || "强度未留存"} ·{" "}
                      {job.requestChars === undefined
                        ? "初始输入字数未留存"
                        : `初始输入 ${job.requestChars} 字符`}
                      {job.readStats
                        ? ` · 按需读取 ${job.readStats.calls} 次 / ${job.readStats.chars} 字符`
                        : ""}
                      {" · "}
                      {formatUsage(job.usage)}
                    </p>
                  )}
                </HistorySection>
              </div>
            ))}
            {rows.length > limit && (
              <button
                className="text-button"
                onClick={() => setLimit(limit + historyBatch)}
              >
                加载更多整理记录
              </button>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          {detail &&
            current &&
            (current.state === detail.state &&
            !!current.applied === detail.applied ? (
              <Receipt key={detail.id} detail={detail} close={close} />
            ) : (
              <p role="status">任务状态已更新，请重新查看记录。</p>
            ))}
          <small>仅查看本机保存的记录，不会调用模型。</small>
        </>
      )}
    </details>
  );
}
