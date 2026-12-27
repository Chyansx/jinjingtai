import { useMemo, useState } from "react";
import { matchesFields, searchTokens } from "../text-match";
import { readableById, type Project } from "../model";
import {
  continuationCandidates,
  continuationSourceSignature,
  continuationWarning,
} from "../personal-workspace";
import { Action } from "./Controls";
import { ReferenceHistory } from "./ReferenceHistory";
import { continuationBaseline, saveContinuation } from "../personal-commands";
import {
  usePersonalEditor,
  usePersonalStore,
  type PersonalPanelProps,
} from "./usePersonalEditor";

export function ContinuationPanel({
  store,
  workContext,
  project,
  commit,
  safely,
  registerEditor,
  openRecord,
}: PersonalPanelProps & { project: Project }) {
  const { current, update } = usePersonalStore(store, commit);
  const saved = store.continuations?.[project.id];
  const text = saved?.text ?? project.next;
  const [editing, setEditing] = useState(false);
  const [original, setOriginal] = useState(() =>
    continuationBaseline(store, project.id),
  );
  const [draft, setDraft] = useState(text);
  const [recordId, setRecordId] = useState(saved?.recordId);
  const [sourceNext, setSourceNext] = useState(saved?.sourceNext);
  const [sourceSignature, setSourceSignature] = useState(
    saved?.sourceSignature,
  );
  const [sourcePicked, setSourcePicked] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(50);
  const eligible = useMemo(() => {
    if (!editing) return [];
    return continuationCandidates(store, project.id, workContext);
  }, [store, workContext, project.id, editing]);
  const candidates = useMemo(() => {
    const terms = searchTokens(query);
    return terms.length
      ? eligible.filter((r) => matchesFields(terms, [r.title, r.next]))
      : eligible;
  }, [eligible, query]);
  const source = saved?.recordId
    ? readableById(workContext, saved.recordId)
    : undefined;
  const warning = useMemo(
    () => continuationWarning(store, project.id, workContext),
    [store, project.id, workContext],
  );
  const discard = () => {
    setEditing(false);
    setError("");
  };
  const save = () => {
    if (
      !update(
        (latest) =>
          saveContinuation(
            latest,
            project.id,
            recordId && sourcePicked
              ? {
                  mode: "extract",
                  text: draft,
                  recordId,
                  sourceSignature: sourceSignature!,
                }
              : recordId
                ? {
                    mode: "retain",
                    value: {
                      text: draft,
                      recordId,
                      sourceNext,
                      sourceSignature,
                    },
                  }
                : { mode: "manual", text: draft },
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
    draft !== original.text ||
      recordId !== original.recordId ||
      sourceNext !== original.sourceNext ||
      sourceSignature !== original.sourceSignature,
    save,
    discard,
    registerEditor,
    () => draft,
  );
  const begin = () =>
    safely(() => {
      const latest = continuationBaseline(current.current, project.id);
      setOriginal(latest);
      setDraft(latest.text);
      setRecordId(latest?.recordId);
      setSourceNext(latest?.sourceNext);
      setSourceSignature(latest?.sourceSignature);
      setSourcePicked(false);
      setError("");
      setQuery("");
      setLimit(50);
      setEditing(true);
    });
  return (
    <section
      className={`personal-panel continuation-panel ${!editing && !text.trim() ? "personal-panel-empty" : ""}`}
      aria-label="项目下一步"
    >
      <div className="personal-panel-heading">
        {text.trim() || editing ? <h3>下一步</h3> : null}
        {!editing && (
          <button
            className="text-button"
            aria-label={text.trim() ? "编辑项目下一步" : undefined}
            onClick={begin}
          >
            {text.trim() ? "编辑" : "添加项目下一步"}
          </button>
        )}
      </div>
      {editing ? (
        <div className="person-editor">
          <label>
            下次计划
            <textarea
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setRecordId(undefined);
                setSourceNext(undefined);
                setSourceSignature(undefined);
                setSourcePicked(false);
                setError("");
              }}
            />
          </label>
          <label>
            从已有记录选择
            <input
              value={query}
              placeholder="按标题或下一步筛选"
              aria-label="筛选下一步来源"
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(50);
              }}
            />
            <select
              aria-label="下一步来源"
              value={recordId || ""}
              onChange={(e) => {
                const r = eligible.find((r) => r.id === e.target.value);
                setRecordId(r?.id);
                setSourcePicked(!!r);
                setSourceNext(r?.next);
                setSourceSignature(
                  r ? continuationSourceSignature(r) : undefined,
                );
                if (r) setDraft(r.next);
              }}
            >
              <option value="">自行填写</option>
              {recordId &&
                !candidates.slice(0, limit).some((r) => r.id === recordId) && (
                  <option value={recordId}>
                    {eligible.find((r) => r.id === recordId)?.title ||
                      "已保存来源（当前不可用于摘取）"}
                  </option>
                )}
              {candidates.slice(0, limit).map((r) => (
                <option value={r.id} key={r.id}>
                  {r.date} · {r.title}
                </option>
              ))}
            </select>
          </label>
          {candidates.length > 50 && (
            <small>
              已显示 {Math.min(limit, candidates.length)} / {candidates.length}{" "}
              条来源
            </small>
          )}
          {candidates.length > limit && (
            <Action onClick={() => setLimit(limit + 50)}>加载更多记录</Action>
          )}
          {!candidates.length && (
            <p className="muted">没有匹配的有效下一步，可以继续手写。</p>
          )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <div className="personal-panel-actions">
            <Action ink onClick={save}>
              保存下一步
            </Action>
            <Action onClick={() => safely(discard)}>取消</Action>
          </div>
        </div>
      ) : (
        <>
          {text.trim() && <p className="personal-panel-text">{text}</p>}
          {warning && <p role="status">{warning}</p>}
          {source && (
            <Action onClick={() => openRecord(source, [source.id])}>
              依据：{source.title}
            </Action>
          )}
          {source && (
            <ReferenceHistory
              store={store}
              workContext={workContext}
              record={source}
              openRecord={openRecord}
            />
          )}
        </>
      )}
    </section>
  );
}
