import { useMemo, useRef, useState } from "react";
import { periodRange } from "../model";
import {
  continuationSourceSignature,
  referenceState,
  threadForRecord,
} from "../personal-workspace";
import { applyRecordUsage, type RecordUsage } from "../record-usage";
import { continuationBaseline } from "../personal-commands";
import type { ReviewPeriod } from "../review-navigation";
import { Action } from "./Controls";
import {
  usePersonalEditor,
  usePersonalStore,
  type PersonalPanelProps,
} from "./usePersonalEditor";

export function RecordUsageDialog({
  store,
  workContext,
  recordId,
  commit,
  safely,
  registerEditor,
  close,
  discard,
  saved,
}: PersonalPanelProps & {
  recordId: string;
  close: () => void;
  discard: () => void;
  saved: (
    kind: RecordUsage["kind"],
    period: ReviewPeriod,
    threadId: string,
  ) => void;
}) {
  const original = useRef(workContext.recordsById.get(recordId)!);
  const record = workContext.recordsById.get(recordId) || original.current;
  const { update } = usePersonalStore(store, commit);
  const state = referenceState(store, { recordId }, workContext);
  const canContinue =
    state === "available" &&
    record.kind !== "未采纳建议" &&
    !!record.next.trim();
  const baseline = useRef({
    kind: canContinue ? "continuation" : "review",
    text: original.current.next,
  });
  const [kind, setKind] = useState<RecordUsage["kind"]>(
    canContinue ? "continuation" : "review",
  );
  const [text, setText] = useState(record.next);
  const [threadId, setThreadId] = useState("");
  const [moveFrom, setMoveFrom] = useState<string>();
  const [allowHistorical, setAllowHistorical] = useState(false);
  const [period, setPeriod] = useState<ReviewPeriod>("月");
  const [signature] = useState(() => continuationSourceSignature(record));
  const [initialNext] = useState(() =>
    continuationBaseline(store, record.project),
  );
  const [error, setError] = useState("");
  const previous = useMemo(
    () => threadForRecord(store, recordId),
    [store, recordId],
  );
  const historical = state === "historical";
  const [start, end] = periodRange(period, 0, record.date);
  const threads = Object.values(store.threads || {}).filter(
    (thread) => thread.project === record.project && !thread.archived,
  );
  const save = () => {
    const input: RecordUsage =
      kind === "continuation"
        ? { kind, text, sourceSignature: signature, original: initialNext }
        : kind === "thread"
          ? { kind, threadId, moveFrom, allowHistorical }
          : { kind, period };
    if (
      !update((latest) => applyRecordUsage(latest, recordId, input), setError)
    )
      return false;
    close();
    saved(kind, period, threadId);
    return true;
  };
  usePersonalEditor(
    true,
    kind !== baseline.current.kind ||
      (kind === "continuation" && text !== baseline.current.text) ||
      (kind === "thread" && (!!threadId || !!moveFrom || allowHistorical)) ||
      (kind === "review" && period !== "月"),
    save,
    discard,
    registerEditor,
    () => (kind === "continuation" ? text : ""),
  );
  return (
    <div className="modal-backdrop">
      <section
        className="dialog record-usage-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="record-usage-title"
      >
        <h2 id="record-usage-title">关联记录</h2>
        <p>
          {record.date} · {record.title}
        </p>
        <label>
          操作
          <select
            aria-label="记录用途"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as RecordUsage["kind"]);
              setError("");
            }}
          >
            <option value="continuation" disabled={!canContinue}>
              设为项目下一步
            </option>
            <option value="thread" disabled={record.kind === "未采纳建议"}>
              加入记录分组
            </option>
            <option value="review">引用到回望</option>
          </select>
        </label>
        {kind === "continuation" && (
          <>
            <label>
              项目下一步
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
            {initialNext.text.trim() && initialNext.text !== text ? (
              <details>
                <summary>保存后将替换已有的项目下一步</summary>
                <p className="personal-panel-text">{initialNext.text}</p>
              </details>
            ) : null}
            <small>保存后，修改原记录不会自动改动项目下一步。</small>
          </>
        )}
        {kind === "thread" && (
          <>
            <label>
              选择本项目的分组
              <select
                aria-label="使用记录的目标主线"
                value={threadId}
                onChange={(e) => {
                  setThreadId(e.target.value);
                  setMoveFrom(undefined);
                }}
              >
                <option value="">请选择分组</option>
                {threads.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </label>
            {!threads.length && (
              <p>此项目暂无分组，可在项目页的“记录分组”中新建。</p>
            )}
            {historical && (
              <label>
                <input
                  type="checkbox"
                  checked={allowHistorical}
                  onChange={(e) => setAllowHistorical(e.target.checked)}
                />
                加入历史结论，保留否定或替代提示
              </label>
            )}
            {previous && previous.id !== threadId && (
              <label>
                <input
                  type="checkbox"
                  checked={moveFrom === previous.id}
                  onChange={(e) =>
                    setMoveFrom(e.target.checked ? previous.id : undefined)
                  }
                />
                从「{previous.title}」移到所选分组
              </label>
            )}
          </>
        )}
        {kind === "review" && (
          <>
            <label>
              引用周期
              <select
                aria-label="使用记录的回望周期"
                value={period}
                onChange={(e) => setPeriod(e.target.value as ReviewPeriod)}
              >
                {["周", "月", "年"].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <p>
              记录所在周期：{start} — {end}
            </p>
            <small>只追加引用，保留已有回望正文和所有引用。</small>
          </>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <Action onClick={() => safely(close)}>取消</Action>
          <Action ink onClick={save}>
            保存关联
          </Action>
        </div>
      </section>
    </div>
  );
}
