import { useState } from "react";
import type { WorkspaceContext } from "../useWorkspace";
import type { Diagnostic } from "../ipc-contract";
import { workingDay } from "../model";
import { connectionErrorMessage, formatDate } from "../workspace-runtime";

export function ConnectionDiagnostics({
  capture,
  inspectionDate,
  openCandidate,
  errors,
}: Pick<WorkspaceContext, "capture" | "inspectionDate" | "openCandidate"> & {
  errors: Diagnostic[];
}) {
  const [turnLimit, setTurnLimit] = useState(20);
  const [stageLimit, setStageLimit] = useState(8);
  const [pendingLimit, setPendingLimit] = useState(20);
  const historicalErrors = new Map<string, number>();
  for (const error of errors) {
    if (!inspectionDate || workingDay(Date.parse(error.at!)) === inspectionDate)
      historicalErrors.set(
        error.code,
        (historicalErrors.get(error.code) || 0) + 1,
      );
  }
  const turns = (capture?.turns ?? []).filter(
    (t) =>
      !inspectionDate ||
      (Number.isFinite(Date.parse(t.at)) &&
        workingDay(Date.parse(t.at)) === inspectionDate),
  );
  const stages = (capture?.stages ?? []).filter(
    (s) => !inspectionDate || inspectionDate === s.date,
  );
  const received = stages.filter(
    (s) => s.binding === "bound" && s.outcome === "change",
  );
  const pending = stages.filter((s) => s.binding === "pending");
  return (
    <section className="settings-section">
      <details open={!!inspectionDate || undefined}>
        <summary>工作记录接收情况</summary>
        <p>漏记或中断表示部分工作可能未被记录。</p>
        {!turns.length && (
          <p>
            {inspectionDate
              ? "这一天没有可核对的接收记录。"
              : "暂无工作记录，完成首次连接后可验证接收情况。"}
          </p>
        )}
        {turns
          .slice(-turnLimit)
          .reverse()
          .map((t) => (
            <p key={t.session + ":" + t.turn}>
              {new Date(t.at).toLocaleString("zh-CN")} ·{" "}
              {
                {
                  recorded: "已记录",
                  no_change: "明确无变化",
                  pending: "来源待检查",
                  missing: "已收尾但漏记",
                  interrupted: "工作已中断",
                  working: "工作中",
                  unfinished: "未完成收尾",
                }[t.state]
              }
            </p>
          ))}
        {turns.length > turnLimit && (
          <button onClick={() => setTurnLimit(turnLimit + 50)}>
            加载更早记录（已显示 {turnLimit} / {turns.length}）
          </button>
        )}
      </details>
      <details>
        <summary>最近接收的内容</summary>
        {!received.length && <p>没有符合条件的工作内容。</p>}
        {received
          .slice(-stageLimit)
          .reverse()
          .map((s) => (
            <p key={"captured-" + s.id}>
              {formatDate(s.date)} · {s.items?.[0]?.title || "工作记录"}{" "}
              {s.routine && <small>（日常操作）</small>}
              <button
                className="text-button"
                onClick={() => openCandidate(s.id)}
              >
                查看详情
              </button>
            </p>
          ))}
        {received.length > stageLimit && (
          <button onClick={() => setStageLimit(stageLimit + 50)}>
            加载更早内容（已显示 {stageLimit} / {received.length}）
          </button>
        )}
      </details>
      {!!historicalErrors.size && (
        <details>
          <summary>历史异常日志</summary>
          <p>按最近 20 次接收错误归类。当前连接状态请查看上方提示。</p>
          {[...historicalErrors].map(([code, count]) => (
            <p key={code}>
              {connectionErrorMessage(code)} · {count}次<br />
              <small>{code}</small>
            </p>
          ))}
        </details>
      )}
      {pending
        .slice(-pendingLimit)
        .reverse()
        .map((s) => (
          <p key={s.id}>
            来源尚未确认 · {formatDate(s.date)}{" "}
            <button className="text-button" onClick={() => openCandidate(s.id)}>
              检查内容与来源
            </button>
          </p>
        ))}
      {pending.length > pendingLimit && (
        <button onClick={() => setPendingLimit(pendingLimit + 50)}>
          加载更早来源（已显示 {pendingLimit} / {pending.length}）
        </button>
      )}
    </section>
  );
}
