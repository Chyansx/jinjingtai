import {
  buildWorkContext,
  readableById,
  type Store,
  type WorkThread,
} from "./model.ts";
import { PersonalValidationError } from "./personal-errors.ts";
import { requireUnchanged } from "./personal-commands.ts";

// Consent follows each explicit selection. Changing the filter afterwards
// does not authorize moves or newly historical records.
export type ThreadSelection = {
  id: string;
  moveFrom?: string;
  allowHistorical?: boolean;
};

type ThreadDraft = Pick<
  WorkThread,
  "id" | "project" | "title" | "description"
> & {
  original?: WorkThread;
  members: ThreadSelection[];
};

export function saveThread(store: Store, draft: ThreadDraft): Store {
  const { id, project, description, original, members } = draft;
  const title = draft.title.trim();
  if (!title) throw new PersonalValidationError("请填写分组名称。");
  requireUnchanged("记录分组", store.threads?.[id], original);
  if (
    (original && original.project !== project) ||
    !store.projects.some((p) => p.id === project)
  )
    throw new PersonalValidationError("分组所属项目已改变，请重新选择。");
  const retained = new Set(original?.recordIds);
  const added = members.filter((item) => !retained.has(item.id));
  const recordIds = members.map((item) => item.id);
  if (new Set(recordIds).size !== recordIds.length)
    throw new PersonalValidationError("分组中有重复记录，请重新选择。");
  const now = new Date().toISOString();
  const threads = { ...store.threads };
  if (added.length) {
    if (original?.archived)
      throw new PersonalValidationError("请先取消归档，再加入新记录。");
    const context = buildWorkContext(store);
    const previous = new Map<string, string>();
    for (const t of Object.values(threads))
      for (const rid of t.recordIds) previous.set(rid, t.id);
    const moved = new Set<string>();
    const sources = new Set<string>();
    for (const item of added) {
      const record = readableById(context, item.id, project);
      if (!record || record.kind === "未采纳建议")
        throw new PersonalValidationError(
          "新增记录已不可用或不再符合分组条件，请解除关联后重新选择。",
        );
      if (context.correctionLists.has(item.id) && !item.allowHistorical)
        throw new PersonalValidationError(
          "记录已被否定或取代，请明确选择是否纳入历史结论。",
        );
      if (previous.get(item.id) !== item.moveFrom)
        throw new PersonalValidationError(
          "记录所属分组已改变，请重新选择是否移到此分组。",
        );
      if (item.moveFrom) {
        moved.add(item.id);
        sources.add(item.moveFrom);
      }
    }
    for (const source of sources) {
      const thread = threads[source];
      threads[source] = {
        ...thread,
        recordIds: thread.recordIds.filter((rid) => !moved.has(rid)),
        updatedAt: now,
      };
    }
  }
  threads[id] = {
    ...original,
    id,
    project,
    title,
    description,
    recordIds,
    createdAt: original?.createdAt ?? now,
    updatedAt: now,
  };
  return { ...store, threads };
}

export function assignThreadRecord(
  store: Store,
  threadId: string,
  selection: ThreadSelection,
): Store {
  const target = store.threads?.[threadId];
  const record = store.records.find((r) => r.id === selection.id);
  if (!target || target.archived || target.project !== record?.project)
    throw new PersonalValidationError("请选择同项目的未归档分组。");
  if (target.recordIds.includes(selection.id)) return store;
  return saveThread(store, {
    ...target,
    original: target,
    members: [...target.recordIds.map((id) => ({ id })), selection],
  });
}

export function changeThread(
  store: Store,
  original: WorkThread,
  action: "archive" | "delete",
): Store {
  requireUnchanged("记录分组", store.threads?.[original.id], original);
  const threads = { ...store.threads };
  if (action === "delete") delete threads[original.id];
  else
    threads[original.id] = {
      ...original,
      archived: !original.archived,
      updatedAt: new Date().toISOString(),
    };
  return { ...store, threads };
}
