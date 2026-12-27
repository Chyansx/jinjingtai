import {
  currentProjectRecords,
  visibleRecords,
  type Store,
  type DayNote,
  type Continuation,
  type PeriodReview,
} from "./model.ts";
import { continuationSourceSignature } from "./personal-workspace.ts";
import { PersonalValidationError } from "./personal-errors.ts";
import { canSavePlanningDraft, type PlanningDraft } from "./planning-draft.ts";

/** A successful background operation may already have advanced the store
 * revision. Compare only the fields the open editor is about to replace. */
export function requireUnchanged<T>(label: string, current: T, original: T) {
  if (
    current !== original &&
    JSON.stringify(current) !== JSON.stringify(original)
  )
    throw new PersonalValidationError(
      label + "已在别处更新。草稿已保留，请复制需要的文字后重新打开编辑。",
    );
}

export type NoteEdit = Pick<DayNote, "lesson" | "tomorrow"> & {
  date: string;
  original: DayNote;
};

export function saveDayNote(store: Store, draft: NoteEdit): Store {
  const current = store.notes[draft.date] || { lesson: "", tomorrow: "" };
  const note = { ...current, reviewed: true };
  for (const key of ["lesson", "tomorrow"] as const) {
    if (draft[key] === draft.original[key]) continue;
    requireUnchanged(
      key === "lesson" ? "心得" : "每日下一步",
      current[key],
      draft.original[key],
    );
    note[key] = draft[key];
  }
  return { ...store, notes: { ...store.notes, [draft.date]: note } };
}

export function savePlanningDraft(store: Store, draft: PlanningDraft): Store {
  if (!canSavePlanningDraft(draft))
    throw new PersonalValidationError("只能设置未来一个月内的规划。");
  const plans = { ...store.plans };
  requireUnchanged("当天规划", plans[draft.date] ?? "", draft.original);
  if (draft.text.trim()) plans[draft.date] = draft.text.trim();
  else delete plans[draft.date];
  return { ...store, plans };
}

export type ProjectNameDraft = { name: string; original: string; id?: string };

export function saveProjectName(
  store: Store,
  draft: ProjectNameDraft,
  id: string,
): Store {
  const name = draft.name.trim();
  if (!name) throw new PersonalValidationError("写下项目名称，再保存项目。");
  const existing = store.projects.find((p) => p.id === id);
  requireUnchanged(
    "项目名称",
    existing?.name,
    draft.id ? draft.original : undefined,
  );
  const projects = existing
    ? store.projects.map((p) => (p === existing ? { ...p, name } : p))
    : [...store.projects, { id, name, subject: "", status: "", next: "" }];
  return { ...store, projects };
}

export type ContinuationValue = Omit<Continuation, "updatedAt">;
export function continuationBaseline(
  store: Store,
  project: string,
): ContinuationValue {
  return (
    store.continuations?.[project] ?? {
      text: store.projects.find((p) => p.id === project)?.next ?? "",
    }
  );
}

export type ContinuationCommand =
  | { mode: "manual"; text: string }
  | { mode: "extract"; text: string; recordId: string; sourceSignature: string }
  | { mode: "retain"; value: ContinuationValue };

/** Retaining an old attribution is different from choosing a new source. */
export function saveContinuation(
  store: Store,
  project: string,
  command: ContinuationCommand,
  original: ContinuationValue,
): Store {
  if (!store.projects.some((p) => p.id === project))
    throw new PersonalValidationError("请先为记录设置有效项目。");
  requireUnchanged(
    "项目下一步",
    continuationBaseline(store, project),
    original,
  );
  let value: ContinuationValue;
  if (command.mode === "retain") value = command.value;
  else if (command.mode === "manual") value = { text: command.text };
  else {
    const source = currentProjectRecords(store, project).find(
      (r) => r.id === command.recordId,
    );
    if (!source || !source.next.trim())
      throw new PersonalValidationError(
        "只有当前有效记录的下一步可以摘取为起点。",
      );
    if (continuationSourceSignature(source) !== command.sourceSignature)
      throw new PersonalValidationError("来源已改变，请重新核对后选择。");
    value =
      command.text === source.next
        ? {
            text: command.text,
            recordId: source.id,
            sourceNext: source.next,
            sourceSignature: command.sourceSignature,
          }
        : { text: command.text };
  }
  return {
    ...store,
    continuations: {
      ...store.continuations,
      [project]: { ...value, updatedAt: new Date().toISOString() },
    },
  };
}

/** Both whole-review editing and context citation use the same write contract. */
export function savePeriodReview(
  store: Store,
  value: Omit<PeriodReview, "updatedAt">,
  original: PeriodReview | undefined,
): Store {
  const key = value.period + ":" + value.start;
  requireUnchanged("本期回望", store.periodReviews?.[key], original);
  // Existing references are excerpts. Keep them even when the source has
  // moved or become unreadable, but recheck newly selected excerpts.
  const retained = new Set(original?.references.map((r) => r.recordId));
  const added = value.references.filter((r) => !retained.has(r.recordId));
  if (added.length) {
    const available = new Map(visibleRecords(store).map((r) => [r.id, r]));
    for (const ref of added) {
      const source = available.get(ref.recordId);
      if (
        !source ||
        source.date !== ref.date ||
        source.title !== ref.title ||
        source.date < value.start ||
        source.date > value.end
      )
        throw new PersonalValidationError(
          "新增引用的记录已改变或不可用。请移除该引用，再核对本期记录。",
        );
    }
  }
  return {
    ...store,
    periodReviews: {
      ...store.periodReviews,
      [key]: {
        ...value,
        updatedAt: new Date().toISOString(),
      },
    },
  };
}
