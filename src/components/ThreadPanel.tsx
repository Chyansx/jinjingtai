import { useEffect, useMemo, useRef, useState } from "react";
import { matchesRecord, searchTokens } from "../text-match";
import { readableById, type Project, type WorkThread } from "../model";
import {
  changeThread,
  saveThread,
  type ThreadSelection,
} from "../thread-commands";
import { rankThreadRecords, threadReading } from "../personal-workspace";
import { Action } from "./Controls";
import { ReferenceHistory } from "./ReferenceHistory";
import {
  usePersonalEditor,
  usePersonalStore,
  type PersonalPanelProps,
} from "./usePersonalEditor";

export function ThreadPanel({
  store,
  workContext,
  project,
  commit,
  safely,
  registerEditor,
  openRecord,
  targetThreadId,
  targetThreadRequest,
  reading,
  onReadingChange,
  onTargetLocated,
}: PersonalPanelProps & {
  project: Project;
  targetThreadId?: string;
  targetThreadRequest?: number;
  onTargetLocated?: (request: number) => void;
  reading?: Record<string, { open: boolean; limit: number }>;
  onReadingChange?: (
    id: string,
    patch: Partial<{ open: boolean; limit: number }>,
  ) => void;
}) {
  const { current, update } = usePersonalStore(store, commit);
  const threadElements = useRef(new Map<string, HTMLDetailsElement>());
  const threads = useMemo(
    () =>
      Object.values(store.threads || {})
        .filter((t) => t.project === project.id)
        .sort(
          (a, b) =>
            Number(!!a.archived) - Number(!!b.archived) ||
            b.updatedAt.localeCompare(a.updatedAt),
        ),
    [store.threads, project.id],
  );
  const [editing, setEditing] = useState(false);
  const [id, setId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [original, setOriginal] = useState<WorkThread>();
  const [members, setMembers] = useState<ThreadSelection[]>([]);
  const recordIds = useMemo(() => members.map(({ id }) => id), [members]);
  const [query, setQuery] = useState("");
  const [includeHistorical, setIncludeHistorical] = useState(false);
  const [limit, setLimit] = useState(50);
  const [selectedLimit, setSelectedLimit] = useState(50);
  const [error, setError] = useState("");
  const [pendingDelete, setPendingDelete] = useState<WorkThread | null>(null);
  const [opened, setOpened] = useState<Set<string>>(
    () => new Set(targetThreadId ? [targetThreadId] : []),
  );
  const [memberLimits, setMemberLimits] = useState<Record<string, number>>({});
  const rows = useMemo(
    () =>
      editing
        ? []
        : threads.map((thread) =>
            threadReading(
              store,
              thread,
              workContext,
              reading ? !!reading[thread.id]?.open : opened.has(thread.id),
            ),
          ),
    [threads, store, workContext, reading, opened, editing],
  );
  useEffect(() => {
    if (editing || !targetThreadId) return;
    const element = threadElements.current.get(targetThreadId);
    if (!element) return;
    element.open = true;
    onReadingChange?.(targetThreadId, { open: true });
    setOpened((current) => new Set([...current, targetThreadId]));
    const frame = requestAnimationFrame(() => {
      element.scrollIntoView({ block: "nearest" });
      element.querySelector("summary")?.focus({ preventScroll: true });
      onTargetLocated?.(targetThreadRequest || 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [targetThreadId, targetThreadRequest, editing, project.id]);
  const ranked = useMemo(
    () =>
      editing && !original?.archived
        ? rankThreadRecords(
            store,
            project.id,
            recordIds,
            includeHistorical,
            workContext,
          )
        : { records: [], relatedIds: new Set<string>() },
    [
      store,
      workContext,
      project.id,
      recordIds,
      editing,
      includeHistorical,
      original?.archived,
    ],
  );
  const historicalIds = workContext.correctionLists;
  const selectedIds = useMemo(() => new Set(recordIds), [recordIds]);
  const membersChanged = useMemo(
    () =>
      recordIds.length !== (original?.recordIds.length ?? 0) ||
      recordIds.some((item, index) => original?.recordIds[index] !== item),
    [original, recordIds],
  );
  const previousByRecord = useMemo(() => {
    const map = new Map<string, (typeof threads)[number]>();
    if (editing)
      for (const thread of threads)
        if (thread.id !== id)
          for (const recordId of thread.recordIds) map.set(recordId, thread);
    return map;
  }, [threads, id, editing]);
  function selectMember(recordId: string, checked: boolean) {
    setError("");
    setMembers((previous) =>
      checked
        ? [
            ...previous,
            {
              id: recordId,
              moveFrom: previousByRecord.get(recordId)?.id,
              allowHistorical: includeHistorical && historicalIds.has(recordId),
            },
          ]
        : previous.filter((item) => item.id !== recordId),
    );
  }
  const candidates = useMemo(() => {
    const terms = searchTokens(query);
    return terms.length
      ? ranked.records.filter((r) => matchesRecord(r, terms))
      : ranked.records;
  }, [ranked, query]);
  const discard = () => {
    setEditing(false);
    setError("");
  };
  const save = () => {
    if (
      !update(
        (latest) =>
          saveThread(latest, {
            id,
            project: project.id,
            title,
            description,
            members,
            original,
          }),
        setError,
      )
    )
      return false;
    discard();
    return true;
  };
  usePersonalEditor(
    editing,
    title !== (original?.title || "") ||
      description !== (original?.description || "") ||
      membersChanged,
    save,
    discard,
    registerEditor,
    () => [title, description].filter(Boolean).join("\n\n"),
  );
  const begin = (threadId?: string) =>
    safely(() => {
      const t = threadId ? current.current.threads?.[threadId] : undefined;
      if (threadId && !t) {
        setError("该分组已被删除。");
        return;
      }
      setOriginal(t);
      setId(t?.id || crypto.randomUUID());
      setTitle(t?.title || "");
      setDescription(t?.description || "");
      setMembers(t?.recordIds.map((id) => ({ id })) || []);
      setQuery("");
      setIncludeHistorical(false);
      setLimit(50);
      setSelectedLimit(50);
      setError("");
      setPendingDelete(null);
      setEditing(true);
    });
  const change = (thread: WorkThread, action: "archive" | "delete") =>
    safely(() => {
      setError("");
      setPendingDelete(null);
      update((latest) => changeThread(latest, thread, action), setError);
    });
  return (
    <section className="personal-panel thread-panel" aria-label="记录分组">
      <div className="personal-panel-heading">
        <h3>记录分组</h3>
        {!editing && <Action onClick={() => begin()}>新建分组</Action>}
      </div>
      {editing ? (
        <div className="person-editor">
          <label>
            分组名称
            <input
              autoFocus
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setError("");
              }}
            />
          </label>
          <label>
            分组说明（选填）
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <fieldset className="reference-picker thread-picker">
            <legend>关联同项目记录 · 已选 {recordIds.length} 条</legend>
            {original?.archived ? (
              <p className="muted">
                分组已归档。可以解除关联，添加记录前请先取消归档。
              </p>
            ) : (
              <>
                <div className="thread-filter">
                  <label>
                    筛选记录
                    <input
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setLimit(50);
                      }}
                      placeholder="标题或正文关键词"
                    />
                  </label>
                  <button
                    type="button"
                    className="text-button history-choice"
                    aria-pressed={includeHistorical}
                    onClick={() => {
                      setIncludeHistorical(!includeHistorical);
                      setLimit(50);
                    }}
                  >
                    {includeHistorical ? "隐藏历史结论" : "包含历史结论"}
                  </button>
                </div>
                {includeHistorical && (
                  <small>已被否定或取代的记录仍保留更正提示。</small>
                )}
                <div className="reference-options" aria-label="可关联记录">
                  {candidates.slice(0, limit).map((r) => {
                    const previous = previousByRecord.get(r.id);
                    const selected = selectedIds.has(r.id);
                    return (
                      <div className="thread-candidate" key={r.id}>
                        {previous && !selected ? (
                          <>
                            <span>
                              {r.date} · {r.title}（已在「{previous.title}」）
                              {historicalIds.has(r.id) && "（历史结论）"}
                            </span>
                            <Action onClick={() => selectMember(r.id, true)}>
                              移入此分组
                            </Action>
                          </>
                        ) : (
                          <label>
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={(e) =>
                                selectMember(r.id, e.target.checked)
                              }
                            />
                            <span>
                              {r.date} · {r.title}
                              {historicalIds.has(r.id)
                                ? "（历史结论：已被否定或替代）"
                                : ""}
                              {previous && selected
                                ? "（保存后移入此分组）"
                                : ranked.relatedIds.has(r.id)
                                  ? "（有关联依据）"
                                  : ""}
                            </span>
                          </label>
                        )}
                      </div>
                    );
                  })}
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
                  {!candidates.length && <p>没有匹配的有效记录。</p>}
                </div>
              </>
            )}
            {!!recordIds.length && (
              <details className="thread-selection" open={!!original}>
                <summary>查看已选记录 · {recordIds.length} 条</summary>
                <div
                  className="personal-references reference-selection"
                  aria-label="已关联记录"
                >
                  {recordIds.slice(0, selectedLimit).map((recordId) => {
                    const r = readableById(workContext, recordId, project.id);
                    const historical = r && historicalIds.has(recordId);
                    return (
                      <div key={recordId}>
                        <span>
                          {r
                            ? `${r.date} · ${r.title}`
                            : "原有关联记录不可用，保留引用"}
                          {historical ? "（历史结论）" : ""}
                          {!historical && r?.kind === "未采纳建议"
                            ? `（${r.kind}）`
                            : ""}
                        </span>
                        <Action onClick={() => selectMember(recordId, false)}>
                          解除关联
                        </Action>
                      </div>
                    );
                  })}
                  {recordIds.length > 50 && (
                    <small>
                      已显示 {Math.min(selectedLimit, recordIds.length)} /{" "}
                      {recordIds.length} 条已关联记录
                    </small>
                  )}
                  {recordIds.length > selectedLimit && (
                    <Action
                      onClick={() => setSelectedLimit(selectedLimit + 50)}
                    >
                      加载更多已关联记录
                    </Action>
                  )}
                </div>
              </details>
            )}
          </fieldset>
          <div className="thread-editor-footer">
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="personal-panel-actions">
              <Action ink onClick={save}>
                保存分组
              </Action>
              <Action onClick={() => safely(discard)}>取消</Action>
            </div>
          </div>
        </div>
      ) : (
        <>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {!threads.length && (
            <p>
              可将同一项工作的多天记录放入一个分组，连续查看尝试、调整和结果。
            </p>
          )}
          {rows.map(
            ({
              thread,
              first,
              last,
              unavailable,
              members,
              sequence,
              isOpen,
            }) => {
              const memberLimit =
                reading?.[thread.id]?.limit || memberLimits[thread.id] || 50;
              return (
                <details
                  className="thread-item"
                  key={thread.id}
                  data-thread-id={thread.id}
                  open={isOpen}
                  onToggle={(event) => {
                    const open = event.currentTarget.open;
                    onReadingChange?.(thread.id, { open });
                    setOpened((current) => {
                      if (current.has(thread.id) === open) return current;
                      const next = new Set(current);
                      if (open) next.add(thread.id);
                      else next.delete(thread.id);
                      return next;
                    });
                  }}
                  ref={(element) => {
                    if (element) threadElements.current.set(thread.id, element);
                    else threadElements.current.delete(thread.id);
                  }}
                >
                  <summary>
                    {thread.title}
                    {thread.archived ? " · 已归档" : ""}
                    <small>
                      {thread.recordIds.length} 条记录
                      {first ? ` · ${first} — ${last}` : ""}
                      {unavailable ? ` · ${unavailable} 条引用不可用` : ""}
                    </small>
                  </summary>
                  {isOpen && (
                    <>
                      {thread.description && (
                        <p className="personal-panel-text">
                          {thread.description}
                        </p>
                      )}
                      <div className="thread-records">
                        {members.slice(0, memberLimit).map((item) => (
                          <div key={item.id}>
                            {item.record ? (
                              <button
                                className="thread-record-link"
                                data-record-id={item.id}
                                onClick={() =>
                                  openRecord(item.record!, sequence)
                                }
                              >
                                <span
                                  className="thread-record-arrow"
                                  aria-hidden="true"
                                >
                                  ↗
                                </span>
                                {item.record.date} · {item.record.title}
                                <span className="personal-panel-text">
                                  {item.record.change}
                                </span>
                              </button>
                            ) : (
                              <span>关联记录不可用</span>
                            )}
                            {item.record && (
                              <ReferenceHistory
                                store={store}
                                workContext={workContext}
                                record={item.record}
                                openRecord={openRecord}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                      {members.length > 50 && (
                        <small>
                          已显示 {Math.min(memberLimit, members.length)} /{" "}
                          {members.length} 条分组记录
                        </small>
                      )}
                      {members.length > memberLimit && (
                        <Action
                          onClick={() => {
                            onReadingChange?.(thread.id, {
                              limit: memberLimit + 50,
                            });
                            setMemberLimits((current) => ({
                              ...current,
                              [thread.id]: memberLimit + 50,
                            }));
                          }}
                        >
                          加载更多分组记录
                        </Action>
                      )}
                      <div className="personal-panel-actions">
                        <Action onClick={() => begin(thread.id)}>
                          编辑分组
                        </Action>
                        <Action
                          onClick={() => change(thread, "archive")}
                          title="归档只停止主动组织，不改变记录的完成或验证状态。"
                        >
                          {thread.archived ? "取消归档" : "归档分组"}
                        </Action>
                        <Action
                          onClick={() => safely(() => setPendingDelete(thread))}
                        >
                          删除分组
                        </Action>
                      </div>
                      {pendingDelete?.id === thread.id && (
                        <div className="thread-delete-confirm">
                          <p>删除分组后，原记录仍保留。</p>
                          <Action
                            onClick={() => change(pendingDelete, "delete")}
                          >
                            确认删除分组
                          </Action>
                          <Action onClick={() => setPendingDelete(null)}>
                            保留分组
                          </Action>
                        </div>
                      )}
                    </>
                  )}
                </details>
              );
            },
          )}
        </>
      )}
    </section>
  );
}
