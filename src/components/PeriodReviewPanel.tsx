import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, PencilSimpleLine } from "@phosphor-icons/react";
import { matchesRecord, searchTokens } from "../text-match";
import { visibleRecords, newestRecord, readableById } from "../model";
import { Action } from "./Controls";
import { ReferenceHistory } from "./ReferenceHistory";
import { projectLabelMap } from "../project-display";
import { RecordPreview } from "./RecordPreview";
import { savePeriodReview } from "../personal-commands";
import {
  usePersonalEditor,
  usePersonalStore,
  type PersonalPanelProps,
} from "./usePersonalEditor";

export function PeriodReviewPanel({
  store,
  workContext,
  period,
  start,
  end,
  commit,
  safely,
  registerEditor,
  openRecord,
  readingActions,
}: PersonalPanelProps & {
  period: string;
  start: string;
  end: string;
  readingActions?: React.ReactNode;
}) {
  const { current, update } = usePersonalStore(store, commit);
  const mode = period as "周" | "月" | "年";
  const saved = store.periodReviews?.[`${mode}:${start}`];
  const [editing, setEditing] = useState(false);
  const [original, setOriginal] = useState(saved);
  const [draft, setDraft] = useState(saved?.text || "");
  const [references, setReferences] = useState(saved?.references || []);
  const [project, setProject] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(50);
  const [referenceLimit, setReferenceLimit] = useState(50);
  const [error, setError] = useState("");
  const [previewId, setPreviewId] = useState("");
  const previewRef = useRef<HTMLElement>(null);
  const previewOrigin = useRef<HTMLButtonElement | null>(null);
  function preview(id: string, origin: HTMLButtonElement) {
    previewOrigin.current = origin;
    setPreviewId(id);
  }
  useLayoutEffect(() => {
    let target: HTMLElement | null = previewId
      ? previewRef.current
      : previewOrigin.current;
    if (!previewId && previewOrigin.current && !target?.isConnected)
      target =
        previewRef.current?.parentElement?.querySelector("summary") ?? null;
    if (!previewId) previewOrigin.current = null;
    if (!target?.isConnected || !target.getClientRects().length) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }, [previewId]);
  const [workspaceTab, setWorkspaceTab] = useState<"writing" | "materials">(
    "writing",
  );
  const historicalIds = workContext.correctionLists;
  const previewRecord = readableById(workContext, previewId);
  const toggleReference = (
    record: (typeof store.records)[number],
    checked: boolean,
  ) => {
    setReferences((current) =>
      checked
        ? current.some((ref) => ref.recordId === record.id)
          ? current
          : [
              ...current,
              { recordId: record.id, title: record.title, date: record.date },
            ]
        : current.filter((ref) => ref.recordId !== record.id),
    );
  };
  const projectLabels = useMemo(
    () => projectLabelMap(store.projects),
    [store.projects],
  );
  const referenceProject = (id: string) => {
    const record = readableById(workContext, id);
    return record ? ` · ${projectLabels.get(record.project) || "其他"}` : "";
  };
  const records = useMemo(() => {
    if (!editing) return [];
    return visibleRecords(store)
      .filter((r) => r.date >= start && r.date <= end)
      .sort((a, b) => newestRecord(store, a, b, workContext.positions));
  }, [store, workContext, start, end, editing]);
  const citationSequence = useMemo(
    () =>
      (saved?.references || [])
        .map((ref) => ref.recordId)
        .filter((id) => readableById(workContext, id)),
    [saved?.references, workContext],
  );
  const selectedIds = useMemo(
    () => new Set(references.map((ref) => ref.recordId)),
    [references],
  );
  const referencesChanged = useMemo(
    () =>
      JSON.stringify(references) !== JSON.stringify(original?.references || []),
    [references, original?.references],
  );
  const candidates = useMemo(() => {
    const terms = searchTokens(query);
    if (!terms.length && !project) return records;
    return records.filter(
      (r) => (!project || r.project === project) && matchesRecord(r, terms),
    );
  }, [records, project, query]);
  const discard = () => {
    previewOrigin.current = null;
    setPreviewId("");
    setEditing(false);
    setError("");
  };
  const save = () => {
    if (
      !update(
        (latest) =>
          savePeriodReview(
            latest,
            {
              period: mode,
              start,
              end,
              text: draft,
              references,
            },
            original,
          ),
        setError,
      )
    )
      return false;
    discard();
    return true;
  };
  usePersonalEditor(
    editing,
    draft !== (original?.text || "") || referencesChanged,
    save,
    discard,
    registerEditor,
    () => draft,
  );
  const begin = () =>
    safely(() => {
      const latest = current.current.periodReviews?.[`${mode}:${start}`];
      setOriginal(latest);
      setDraft(latest?.text || "");
      setReferences(latest?.references || []);
      setProject("");
      setQuery("");
      setLimit(50);
      setReferenceLimit(50);
      setError("");
      setPreviewId("");
      setWorkspaceTab("writing");
      setEditing(true);
    });
  return (
    <section
      className={`personal-panel period-review-panel ${!editing && !saved?.text && !saved?.references.length ? "personal-panel-empty" : ""}`}
      aria-label="本期回望"
    >
      <div className="personal-panel-heading">
        {editing || saved?.text || saved?.references.length ? (
          <h3>本期回望</h3>
        ) : null}
        {!editing && (
          <div className="personal-panel-actions">
            {readingActions}
            <button className="text-button" onClick={begin}>
              <PencilSimpleLine aria-hidden="true" />
              {saved?.text || saved?.references.length
                ? "编辑回望"
                : "写本期回望"}
            </button>
          </div>
        )}
      </div>
      {editing ? (
        <div
          className="person-editor period-editor period-workspace"
          data-workspace-tab={workspaceTab}
        >
          <div
            className="period-workspace-tabs segmented"
            aria-label="回望编辑区"
          >
            <button
              aria-pressed={workspaceTab === "writing"}
              onClick={() => setWorkspaceTab("writing")}
            >
              写正文
            </button>
            <button
              aria-pressed={workspaceTab === "materials"}
              onClick={() => setWorkspaceTab("materials")}
            >
              查看记录 · 已引用 {references.length}
            </button>
          </div>
          <div className="period-writing">
            <label>
              回望正文
              <textarea
                autoFocus
                placeholder="写下这一期的收获、变化或仍想弄清的问题。"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setError("");
                }}
              />
            </label>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <div className="personal-panel-actions period-editor-actions">
              <small>Ctrl + Enter 保存</small>
              <button className="text-button" onClick={() => safely(discard)}>
                取消
              </button>
              <Action ink onClick={save}>
                保存回望
              </Action>
            </div>
          </div>
          <details className="period-reference-chooser period-materials" open>
            <summary>选择引用记录 · 已选 {references.length} 条</summary>
            <fieldset
              className="reference-picker period-reference-picker"
              hidden={!!previewId}
            >
              <legend className="visually-hidden">引用本期记录</legend>
              <div className="reference-filters">
                <label>
                  筛选项目
                  <select
                    value={project}
                    onChange={(e) => {
                      setProject(e.target.value);
                      setLimit(50);
                    }}
                  >
                    <option value="">全部项目</option>
                    {store.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {projectLabels.get(p.id)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  筛选记录
                  <input
                    value={query}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Escape" &&
                        query &&
                        !event.nativeEvent.isComposing &&
                        event.keyCode !== 229
                      ) {
                        event.preventDefault();
                        setQuery("");
                        setLimit(50);
                      }
                    }}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setLimit(50);
                    }}
                    placeholder="标题或正文关键词"
                    type="search"
                  />
                </label>
              </div>
              <div className="reference-options" aria-label="本期引用候选">
                {candidates.slice(0, limit).map((r) => (
                  <div className="reference-candidate" key={r.id}>
                    <label className="reference-option">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(r.id)}
                        onChange={(e) => toggleReference(r, e.target.checked)}
                      />
                      <span>
                        {r.title}
                        <small>
                          {r.date}
                          {referenceProject(r.id)}
                        </small>
                        {historicalIds.has(r.id) && (
                          <small>历史结论：已有后续否定或替代</small>
                        )}
                      </span>
                    </label>
                    <button
                      className="text-button preview-record"
                      aria-label={`预览 ${r.title}`}
                      onClick={(event) => preview(r.id, event.currentTarget)}
                    >
                      预览
                    </button>
                  </div>
                ))}
                {candidates.length > 50 && (
                  <small>
                    已显示 {Math.min(limit, candidates.length)} /{" "}
                    {candidates.length} 条候选
                  </small>
                )}
                {candidates.length > limit && (
                  <Action onClick={() => setLimit(limit + 50)}>
                    加载更多记录
                  </Action>
                )}
                {!candidates.length && <p>没有匹配的本期记录。</p>}
              </div>
            </fieldset>
            <section
              className="period-material-preview"
              aria-label="核对回望材料"
              ref={previewRef}
              tabIndex={previewId ? -1 : undefined}
              onKeyDown={(event) => {
                if (
                  previewId &&
                  event.key === "Escape" &&
                  !event.nativeEvent.isComposing &&
                  event.keyCode !== 229
                ) {
                  event.preventDefault();
                  setPreviewId("");
                }
              }}
            >
              {previewId && (
                <button
                  className="text-button preview-back"
                  onClick={() => setPreviewId("")}
                >
                  <ArrowLeft />
                  返回引用列表
                </button>
              )}
              {previewRecord ? (
                <>
                  <RecordPreview
                    store={store}
                    workContext={workContext}
                    record={previewRecord}
                    preview={setPreviewId}
                  />
                  <Action
                    disabled={
                      !selectedIds.has(previewRecord.id) &&
                      (previewRecord.date < start || previewRecord.date > end)
                    }
                    onClick={() =>
                      toggleReference(
                        previewRecord,
                        !selectedIds.has(previewRecord.id),
                      )
                    }
                  >
                    {selectedIds.has(previewRecord.id)
                      ? "移除当前引用"
                      : "引用当前记录"}
                  </Action>
                  {(previewRecord.date < start || previewRecord.date > end) && (
                    <small>
                      记录位于本期之外，可阅读；新增引用仍限定本期。
                    </small>
                  )}
                </>
              ) : previewId ? (
                <p role="status">这条记录暂时无法查看。</p>
              ) : null}
            </section>
            {!!references.length && (
              <div
                className="personal-references reference-selection"
                hidden={!!previewId}
                aria-label="已选引用"
              >
                {references.slice(0, referenceLimit).map((ref) => (
                  <div key={ref.recordId}>
                    <span>
                      {ref.date} · {ref.title}
                      {referenceProject(ref.recordId)}
                      {!readableById(workContext, ref.recordId)
                        ? "（引用记录不可用，保留摘取时的标题和日期）"
                        : ""}
                      {historicalIds.has(ref.recordId) ? "（历史结论）" : ""}
                    </span>
                    <Action
                      onClick={() =>
                        setReferences(
                          references.filter((x) => x.recordId !== ref.recordId),
                        )
                      }
                    >
                      移除引用
                    </Action>
                    {readableById(workContext, ref.recordId) && (
                      <button
                        className="text-button"
                        onClick={(event) =>
                          preview(ref.recordId, event.currentTarget)
                        }
                      >
                        核对引用
                      </button>
                    )}
                  </div>
                ))}
                {references.length > 50 && (
                  <small>
                    已显示 {Math.min(referenceLimit, references.length)} /{" "}
                    {references.length} 条已选引用
                  </small>
                )}
                {references.length > referenceLimit && (
                  <Action
                    onClick={() => setReferenceLimit(referenceLimit + 50)}
                  >
                    加载更多已选引用
                  </Action>
                )}
              </div>
            )}
          </details>
        </div>
      ) : (
        <>
          {saved?.text && <p className="personal-panel-text">{saved.text}</p>}
          {(saved?.references || []).slice(0, referenceLimit).map((ref) => {
            const r = readableById(workContext, ref.recordId);
            return (
              <div className="personal-reference" key={ref.recordId}>
                {r ? (
                  <Action onClick={() => openRecord(r, citationSequence)}>
                    {ref.date} · {ref.title}
                    {referenceProject(ref.recordId)}
                  </Action>
                ) : (
                  <span>
                    {ref.date} · {ref.title}（引用记录不可用）
                  </span>
                )}
                {r && r.date !== ref.date && (
                  <small>记录日期已改为 {r.date}；引用保留摘取时的日期。</small>
                )}
                {r && (
                  <ReferenceHistory
                    store={store}
                    workContext={workContext}
                    record={r}
                    openRecord={openRecord}
                  />
                )}
              </div>
            );
          })}
          {(saved?.references.length || 0) > 50 && (
            <small>
              已显示 {Math.min(referenceLimit, saved!.references.length)} /{" "}
              {saved!.references.length} 条引用
            </small>
          )}
          {(saved?.references.length || 0) > referenceLimit && (
            <Action onClick={() => setReferenceLimit(referenceLimit + 50)}>
              加载更多引用
            </Action>
          )}
        </>
      )}
    </section>
  );
}
