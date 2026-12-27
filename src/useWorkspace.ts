import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type NoteEdit,
  type ProjectNameDraft,
  saveDayNote,
  savePlanningDraft,
  saveProjectName,
} from "./personal-commands";
import type { PersonalEditor } from "./components/usePersonalEditor";
import { captureByDay, dayState, isValidDay, savedDays } from "./day-state";
import { useCaptureSession, type Notice } from "./useCaptureSession";
import { createPlanningDraft, type PlanningDraft } from "./planning-draft";
import {
  buildWorkContext,
  isReadableRecord,
  visibleRecords,
  type RecordItem,
  type Store,
} from "./model";
import { useWorkspaceSettings } from "./useWorkspaceSettings";
import type { LibrarySession } from "./useLibrarySession";
import { useReadingLocation } from "./useReadingLocation";
import { useWorkspaceEvents } from "./useWorkspaceEvents";
import { PersonalValidationError } from "./personal-errors";
import { reviewOffset, type ReviewPeriod } from "./review-navigation";
import {
  commitRecordDraft,
  recordDraftText,
  type RecordStart,
} from "./record-reading";
import { useRecordReader } from "./useRecordReader";
import { useRecordAttachmentActions } from "./record-attachment-actions";
import { createPersonalActions } from "./personal-actions";
import { dayReading } from "./project-display";
import { saveProjectOverview, type OverviewDraft } from "./project-progress";
import type { Page } from "./workspace-runtime";
import type { SearchQuery, SearchResult } from "./search-index";
import { KEY, api, connected, readSavedLibrary } from "./workspace-runtime";
export function useWorkspace(session: LibrarySession) {
  const { store, libraryId, storageError, setStorageError, read, publish } =
    session;
  const workContext = useMemo(() => buildWorkContext(store), [store]);
  const reader = useRecordReader({
    session,
    context: workContext,
    safely,
    notify,
  });
  const {
    drawer,
    setDrawer,
    drawerDirty,
    evidence,
    setEvidence,
    setFormError,
    drawerRef,
    focusOriginRef,
    recordUse,
    closeRecordUsage,
    openRecord,
    adjacentRecord,
    drawerSequence,
    fromSearch,
  } = reader;
  const [notice, setNotice] = useState<Notice | null>(() =>
    session.openingMessage ? { text: session.openingMessage } : null,
  );
  const { resetCapture, ...captureSession } = useCaptureSession({
    session,
    drawer,
    setNotice,
    notify,
    chooseDate,
    inspectDay,
    safely,
  });
  const {
    capture,
    captureError,
    libraryFailure,
    scope,
    setScope,
    candidate,
    setCandidate,
  } = captureSession;
  const location = useReadingLocation(store, libraryId, libraryFailure);
  const {
    page,
    setPage,
    projectId,
    setProjectId,
    setProjectView,
    setPeriod,
    setOffset,
    date,
    setDate,
    today,
    calendarDate,
    setCalendarDate,
    scrollKey,
    mainRef,
    flushScroll,
  } = location;
  const [targetThread, setTargetThread] = useState({ id: "", request: 0 });
  function consumeThreadTarget(request: number) {
    setTargetThread((current) =>
      current.request === request ? { ...current, id: "" } : current,
    );
  }
  const [searchOpen, setSearchOpen] = useState(false);
  // The next quick entry follows a successfully saved addition. Never
  // overwrite the project selected for reading on the Projects page.
  const [quickProject, setQuickProject] = useState("");
  useEffect(() => {
    if (page !== "今日") setQuickProject("");
  }, [page]);
  const [searchFocus, setSearchFocus] = useState<"input" | "result">("input");
  const [focusTarget, setFocusTarget] = useState<{
    selector: string;
  } | null>(null);
  function recordUsageSaved(
    kind: "continuation" | "thread" | "review",
    reviewPeriod: "周" | "月" | "年",
    threadId: string,
  ) {
    const id = recordUse?.recordId;
    setNotice({
      savedOn: page,
      text:
        kind === "continuation"
          ? "项目下一步已保存"
          : kind === "thread"
            ? "分组关联已保存"
            : "引用已追加，原回望正文保留",
      label: kind === "review" ? "打开对应回望" : "打开项目",
      action: () =>
        safely(() => {
          const record = read().store.records.find((r) => r.id === id);
          if (!record) return;
          if (kind !== "review") {
            setQuery("");
            setProjectId(record.project);
            setPage("项目");
            if (kind === "thread") {
              setProjectView("事项主线", record.project);
              setTargetThread((target) => ({
                id: threadId,
                request: target.request + 1,
              }));
            }
          } else {
            setPeriod(reviewPeriod);
            setOffset(reviewOffset(reviewPeriod, record.date, today));
            setPage("回望");
          }
          setNotice(null);
        }),
    });
  }
  const [featureEditor, setFeatureEditor] = useState<PersonalEditor | null>(
    null,
  );
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const commitPersonal = useCallback(
    (
      update: (current: Store) => Store,
      onError?: (text: string) => void,
      planId?: string,
    ) => {
      try {
        if (read().libraryId !== libraryId)
          throw new PersonalValidationError("资料库已切换，原操作已失效。");
        return commitRef.current(update(read().store), onError, planId);
      } catch (error) {
        const message =
          error instanceof PersonalValidationError
            ? error.message
            : "保存失败：输入已保留，请检查关联记录后再保存。";
        onError ? onError(message) : notify(message);
        return false;
      }
    },
    [libraryId, read],
  );
  const safeRef = useRef(safely);
  safeRef.current = safely;
  const safelyPersonal = useCallback(
    (action: () => void) => safeRef.current(action),
    [],
  );
  const [guard, setGuard] = useState<null | (() => void)>(null);
  const [inspection, setInspection] = useState<{
    date: string;
    jobId?: string;
  } | null>(null);
  const [projectFormError, setProjectFormError] = useState("");
  const [noteEdit, setNoteEdit] = useState<NoteEdit | null>(null);
  const [projectForm, setProjectForm] = useState<ProjectNameDraft | null>(null);
  const [projectText, setProjectText] = useState<OverviewDraft | null>(null);
  const [planEdit, setPlanEdit] = useState<PlanningDraft | null>(null);
  useEffect(() => {
    const id = planEdit?.sessionId;
    if (!id) return;
    return () => {
      try {
        api("plan-close", id);
      } catch {
        /* The window may already be closing. */
      }
    };
  }, [planEdit?.sessionId]);
  const [query, setQuery] = useState("");
  const [materialReview, setMaterialReview] = useState<string | null>(null);
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const noteDirty =
    !!noteEdit &&
    (noteEdit.lesson !== noteEdit.original.lesson ||
      noteEdit.tomorrow !== noteEdit.original.tomorrow);
  const projectDirty =
    !!projectText && projectText.status !== projectText.original;
  const dirty =
    drawerDirty ||
    noteDirty ||
    projectDirty ||
    (!!planEdit && planEdit.text !== planEdit.original) ||
    (!!projectForm && projectForm.name !== projectForm.original) ||
    !!featureEditor?.dirty;
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const settings = useWorkspaceSettings({
    session,
    isDirty: () => dirtyRef.current,
    notify,
    confirmSave,
    reset: (status) => {
      setNotice(null);
      resetCapture(status);
    },
  });
  const { attach, openAttachment } = useRecordAttachmentActions(
    drawer,
    setDrawer,
    notify,
    () => read().libraryId,
  );
  const { remove, restoreRecord, restoreDay, toggleProjectArchive } =
    createPersonalActions({
      read: () => read().store,
      commit,
      notify,
      safely,
    });
  const captureDays = useMemo(
    () => captureByDay(store, capture),
    [store, capture],
  );
  const records = useMemo(() => visibleRecords(store, date), [store, date]);
  const readingDay = useMemo(
    () => dayReading(store, records, workContext),
    [store, records, workContext],
  );
  const day = dayState(
    store,
    captureError ? null : capture,
    date,
    captureDays,
    readingDay.workCount,
  );
  const recordDays = useMemo(() => savedDays(store, today), [store, today]);
  const project =
    store.projects.find((p) => p.id === projectId) || store.projects[0];
  const modalOpen = !!(
    guard ||
    projectForm ||
    scope ||
    candidate ||
    materialReview ||
    recordUse ||
    searchOpen
  );
  // Follow an idle current day once at the boundary. Never defer a jump
  // until an editor closes: the user may still be working on that date.
  const previousWorkday = useRef(today);
  useEffect(() => {
    const previous = previousWorkday.current;
    previousWorkday.current = today;
    if (
      previous >= today ||
      modalOpen ||
      drawer ||
      noteEdit ||
      planEdit ||
      libraryFailure ||
      document.querySelector(":popover-open")
    )
      return;
    if (date === previous) setDate(today);
    if (calendarDate === previous) setCalendarDate(today);
  }, [
    today,
    date,
    calendarDate,
    modalOpen,
    drawer,
    noteEdit,
    planEdit,
    libraryFailure,
  ]);
  useEffect(() => {
    setProjectFormError("");
  }, [projectForm?.id, !!projectForm]);
  useEffect(() => {
    if (modalOpen) return;
    if (drawer?.mode === "view")
      drawerRef.current?.focus({ preventScroll: true });
    else if (!drawer && focusOriginRef.current) {
      const origin = focusOriginRef.current;
      if (origin.isConnected) origin.focus({ preventScroll: true });
      else if (
        origin.closest(".quick-compose, .compose-again, [data-saved-record]")
      )
        mainRef.current
          ?.querySelector<HTMLInputElement>(".quick-compose input")
          ?.focus({ preventScroll: true });
      focusOriginRef.current = null;
    }
  }, [drawer?.record.id, drawer?.mode, modalOpen]);
  useEffect(() => {
    try {
      if (!connected && !localStorage.getItem(KEY))
        localStorage.setItem(KEY, JSON.stringify(store));
    } catch {
      /* The prototype can still render its in-memory sample. */
    }
  }, []);
  useEffect(() => {
    if (!focusTarget) return;
    const frame = requestAnimationFrame(() => {
      const element = mainRef.current?.querySelector<HTMLElement>(
        focusTarget.selector,
      );
      setFocusTarget(null);
      if (!element) return;
      if (element.tabIndex < 0) element.tabIndex = -1;
      if (
        element.matches(".connection-summary, .settings-alert, .setting-row")
      ) {
        mainRef.current?.scrollTo(0, 0);
      } else {
        element.scrollIntoView({ block: "start" });
      }
      element.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusTarget, scrollKey, libraryId]);
  const savedRecord = notice?.savedRecordId
    ? workContext.recordsById.get(notice.savedRecordId)
    : undefined;
  // A previous save must never read as confirmation of a new draft. A
  // successful association has its own destination while its editor unmounts.
  const editing =
    (!!drawer && drawer.mode !== "view") ||
    !!noteEdit ||
    !!projectText ||
    !!planEdit ||
    !!projectForm ||
    !!featureEditor;
  const dismissReceipt =
    !!notice?.savedOn &&
    (notice.savedOn !== page ||
      !!libraryFailure ||
      (editing && !notice.action) ||
      (!!notice.savedRecordId &&
        (!!drawer ||
          !savedRecord ||
          savedRecord.date !== date ||
          !isReadableRecord(savedRecord))));
  useEffect(() => {
    if (dismissReceipt) setNotice(null);
  }, [dismissReceipt]);
  // A receipt carries only an ID. Resolve content and reading order in the
  // current library, even if another save has refreshed the snapshot.
  function viewSavedRecord() {
    if (!savedRecord || dismissReceipt) return;
    setNotice(null);
    openRecord(savedRecord, readingDay.sequence);
  }
  function notify(text: string, undo?: () => void) {
    setNotice({ text, undo });
  }
  function confirmSave(text: string, savedRecordId?: string) {
    setNotice({ text, savedOn: page, savedRecordId });
  }
  function commit(
    next: Store,
    onError?: (message: string) => void,
    planId?: string,
  ): boolean {
    const current = read();
    if (
      libraryFailure ||
      current.storageError ||
      current.libraryId !== libraryId
    ) {
      const message = "资料库尚未恢复读取，输入已保留，请先检查资料库。";
      onError ? onError(message) : notify(message);
      return false;
    }
    try {
      if (connected)
        publish(api("save", next, current.revision, libraryId, planId));
      else {
        localStorage.setItem(KEY, JSON.stringify(next));
        publish({ store: next, revision: current.revision + 1, libraryId });
      }
      return true;
    } catch (error) {
      let code = (error as Error).message;
      let message = "保存失败。输入已保留，请检查磁盘位置和写入权限后重试。";
      if (code === "REVISION_CONFLICT") {
        message =
          "保存失败。资料已在别处更新，当前输入已保留。请先复制草稿，再重新读取资料库。";
        try {
          if (
            session.refreshConflict(
              readSavedLibrary,
              page === "项目" ? project?.id : undefined,
            )
          )
            message =
              "保存失败。已读取最新资料，当前输入已保留。请核对后再次保存。";
        } catch (refreshError) {
          code = (refreshError as Error).message;
        }
      }
      if (code === "LIBRARY_CHANGED") {
        setStorageError(code);
        message =
          "资料库已切换，保存已停止。请保留输入，重新读取目标资料库后再编辑。";
      }
      onError ? onError(message) : notify(message);
      return false;
    }
  }
  function inspectDay(forDate: string | null = date, jobId?: string) {
    safely(() => {
      if (jobId) setNotice(null);
      if (page !== "设置") location.rememberSource();
      setInspection(forDate ? { date: forDate, jobId } : null);
      settings.setSettingsTab("Codex连接");
      setPage("设置");
      setFocusTarget({
        selector: jobId
          ? `[data-history-job="${CSS.escape(jobId)}"]`
          : forDate
            ? ".connection-diagnostics > summary"
            : ".connection-summary, .settings-alert, .setting-row",
      });
    });
  }
  function safely(action: () => void) {
    if (dirtyRef.current) setGuard(() => action);
    else {
      clearEditors();
      action();
    }
  }
  function clearEditors(discard = true) {
    dirtyRef.current = false;
    reader.clearReader();
    setNoteEdit(null);
    setProjectText(null);
    setProjectForm(null);
    setPlanEdit(null);
    setSearchOpen(false);
    if (discard) featureEditor?.discard();
  }
  function go(next: Page, currentDay = false) {
    safely(() => {
      location.resetTrail();
      if (currentDay && next === "今日") setDate(today);
      if (next === "设置") {
        settings.setSettingsTab("Codex连接");
        setInspection(null);
      }
      setPage(next);
    });
  }
  function chooseDate(next: string, followLink = false) {
    safely(() => {
      if (page !== "今日" || followLink) location.rememberSource();
      setDate(next);
      setPage("今日");
    });
  }
  function returnToSource() {
    if (!location.returnLabel) return;
    safely(() => {
      location.restoreSource();
      if (location.returnLabel === "搜索结果") {
        setSearchFocus("result");
        setSearchOpen(true);
      }
    });
  }
  function cancelRecordEdit() {
    if (drawer?.mode === "edit")
      openRecord(drawer.record, drawerSequence, reader.readingSource);
    else closeDrawer();
  }
  function closeDrawer() {
    safely(() => {
      if (fromSearch) {
        setSearchFocus("result");
        setSearchOpen(true);
      }
    });
  }
  function launchSearch() {
    safely(() => {
      setSearchFocus("input");
      setSearchOpen(true);
    });
  }
  function closeSearch() {
    focusOriginRef.current = searchButtonRef.current;
    setSearchOpen(false);
  }
  function showProject(project: string, threadId?: string) {
    setQuery("");
    setProjectId(project);
    if (threadId) {
      setProjectView("事项主线", project);
      setTargetThread((target) => ({
        id: threadId,
        request: target.request + 1,
      }));
    }
    setPage("项目");
  }
  function openProject(project: string, threadId?: string) {
    safely(() => {
      if (drawer && fromSearch) location.rememberSource(true);
      else if (page !== "项目" || project !== projectId)
        location.rememberSource();
      showProject(project, threadId);
    });
  }
  function openSearchResult(
    result: SearchResult,
    sequence: string[],
    query: SearchQuery,
    rememberAnchor: () => void,
  ) {
    safely(() => {
      rememberAnchor();
      setSearchOpen(false);
      if (result.kind !== "record") location.rememberSource(true);
      const destinations: Partial<Record<SearchResult["kind"], string>> = {
        project: result.matchedFields?.includes("项目说明")
          ? ".project-overview"
          : ".project-name",
        continuation: ".continuation-panel",
        note: ".review-notes",
        plan: ".future-plan, .calendar-past-plan",
        review: ".period-review-panel",
      };
      const selector = destinations[result.kind];
      if (selector) setFocusTarget({ selector });
      if (result.kind === "record") {
        const r = read().store.records.find(
          (r) => r.id === (result.recordId || result.id),
        );
        if (r) {
          openRecord(r, sequence, {
            kind: "search",
            text: query.text,
            evidence: query.evidence,
          });
        }
      } else if (result.kind === "note") {
        setDate(result.date);
        setPage("今日");
      } else if (result.kind === "plan") {
        setCalendarDate(result.date);
        setPage("日历");
      } else if (result.kind === "review") {
        const period: ReviewPeriod = result.period || "月";
        setPeriod(period);
        setOffset(reviewOffset(period, result.start || result.date, today));
        setPage("回望");
      } else {
        showProject(
          result.project || result.id,
          result.kind === "thread" ? result.id : undefined,
        );
      }
    });
  }
  function addRecord(
    forDate = date,
    forProject = project?.id,
    start?: RecordStart,
  ) {
    if (libraryFailure) {
      notify("请先恢复资料库读取，再添加记录。");
      return;
    }
    const target = store.projects.find((p) => p.id === forProject) ?? project;
    if (!target) {
      notify("请先新建一个项目，再添加记录。");
      return;
    }
    safely(() => {
      const r: RecordItem = {
        id: crypto.randomUUID(),
        date: forDate,
        project: target.id,
        title: "",
        change: "",
        next: "",
        kind: "进展",
        confirmed: true,
        manual: true,
      };
      reader.beginRecord(r, start);
    });
  }
  function saveDrawer(): boolean {
    if (!drawer || drawer.mode === "view") return true;
    if (!drawer.record.title.trim()) {
      setFormError("写下做了什么，再保存这条记录。");
      return false;
    }
    if (!isValidDay(drawer.record.date, today)) {
      setFormError("请选择今天或更早的日期。");
      return false;
    }
    const current = read().store;
    if (
      drawer.mode === "add" &&
      !current.projects.some((p) => p.id === drawer.record.project)
    ) {
      setFormError("项目已变更，请重新选择。草稿已保留。", true);
      return false;
    }
    const updated = commitRecordDraft(current, drawer);
    if (!updated) {
      setFormError(
        "原记录已改变或不再可读。请先复制草稿，再取消本次编辑并核对原记录。",
        true,
      );
      return false;
    }
    if (
      updated !== current &&
      !commit(updated, (message) => setFormError(message, true))
    )
      return false;
    const saved = read().store.records.find((x) => x.id === drawer.record.id);
    if (!saved) {
      setFormError(
        "暂时无法核对保存结果。请先复制草稿，再重新读取资料库。",
        true,
      );
      return false;
    }
    if (drawer.inline) reader.clearReader();
    else setDrawer({ mode: "view", record: saved });
    if (page === "今日" && drawer.mode === "add")
      setQuickProject(saved.project);
    // A recent entry or a search result can be edited from a different day.
    // Keep that source day in place when the user returns to the list.
    if (
      page === "今日" &&
      !fromSearch &&
      (drawer.mode === "add" || drawer.original.date === date)
    )
      setDate(saved.date);
    if (!fromSearch && page === "项目") setProjectId(saved.project);
    if (!fromSearch && page === "日历") {
      setCalendarDate(saved.date);
    }
    if (updated !== current)
      confirmSave(
        drawer.mode === "add" ? "补记已保存" : "修改已保存",
        drawer.inline ? saved.id : undefined,
      );
    return true;
  }
  function saveNote(): boolean {
    if (!noteEdit) return true;
    if (!commitPersonal((current) => saveDayNote(current, noteEdit)))
      return false;
    setNoteEdit(null);
    confirmSave("回顾已保存");
    return true;
  }
  function editProjectText(id: string) {
    safely(() => {
      const p = read().store.projects.find((p) => p.id === id);
      if (p)
        setProjectText({ projectId: id, status: p.status, original: p.status });
    });
  }
  function saveProjectText(): boolean {
    if (!projectText) return true;
    const next = saveProjectOverview(read().store, projectText);
    if (!next) {
      notify("项目说明已在别处更新，当前草稿已保留。请核对后再保存。");
      return false;
    }
    if (!commit(next)) return false;
    setProjectText(null);
    confirmSave("项目说明已保存");
    return true;
  }
  function saveProjectForm(): boolean {
    if (!projectForm) return true;
    const id = projectForm.id || crypto.randomUUID();
    if (
      !commitPersonal(
        (current) => saveProjectName(current, projectForm, id),
        setProjectFormError,
      )
    )
      return false;
    setProjectFormError("");
    setQuery("");
    setProjectId(id);
    setProjectForm(null);
    return true;
  }
  function draftText() {
    if (drawerDirty && drawer) return recordDraftText(drawer.record);
    if (noteEdit)
      return [
        noteEdit.lesson && "心得\n" + noteEdit.lesson,
        noteEdit.tomorrow && "下一步\n" + noteEdit.tomorrow,
      ]
        .filter(Boolean)
        .join("\n\n");
    return (
      projectText?.status ??
      projectForm?.name ??
      planEdit?.text ??
      featureEditor?.draftText() ??
      ""
    );
  }
  function saveAndLeave() {
    const action = guard;
    if (
      (drawerDirty && !saveDrawer()) ||
      (noteEdit && !saveNote()) ||
      (projectText && !saveProjectText()) ||
      (projectForm && !saveProjectForm()) ||
      (planEdit && !savePlan()) ||
      (featureEditor?.dirty && !featureEditor.save())
    ) {
      setGuard(null);
      return;
    }
    setGuard(null);
    clearEditors(false);
    action?.();
  }
  useWorkspaceEvents({
    dirty,
    modalOpen,
    guardOpen: !!guard,
    back:
      reader.returnToRecord ??
      (drawer
        ? closeDrawer
        : location.returnLabel
          ? returnToSource
          : undefined),
    previewId: scope?.previewId,
    close: () =>
      safely(() => {
        flushScroll.current();
        window.jinjingtai?.close();
      }),
    escape() {
      if (guard) setGuard(null);
      else if (recordUse) safely(closeRecordUsage);
      else if (searchOpen) closeSearch();
      else if (scope) setScope(null);
      else if (candidate) setCandidate(null);
      else if (materialReview) setMaterialReview(null);
      else if (projectForm) safely(() => {});
      else if (evidence) setEvidence(false);
      else if (drawer) closeDrawer();
      else if (noteEdit || projectText || planEdit || featureEditor)
        safely(() => {});
      else return false;
      return true;
    },
    save() {
      if (guard || scope || candidate || materialReview || searchOpen)
        return false;
      if (projectForm) saveProjectForm();
      else if (drawer && drawer.mode !== "view") saveDrawer();
      else if (noteEdit) saveNote();
      else if (planEdit) savePlan();
      else if (projectText) saveProjectText();
      else if (featureEditor) featureEditor.save();
      else return false;
      return true;
    },
    navigate: adjacentRecord,
  });
  function removeRecord() {
    if (drawer?.mode !== "view" || !remove(drawer.record)) return;
    const id = drawer.record.id;
    closeDrawer();
    notify("记录已移除", () => {
      if (read().libraryId !== libraryId) {
        notify("资料库已切换，原资料库的撤销操作已失效。");
        return;
      }
      restoreRecord(id);
    });
  }
  function beginNote() {
    safely(() => {
      const original = read().store.notes[date] || { lesson: "", tomorrow: "" };
      setNoteEdit({
        date,
        original,
        lesson: original.lesson,
        tomorrow: original.tomorrow,
      });
    });
  }

  function editPlan(forDate: string) {
    safely(() => {
      const draft = createPlanningDraft(
        forDate,
        today,
        read().store.plans?.[forDate],
      );
      if (!draft) {
        notify("只能新建或编辑未来一个月内的规划。");
        return;
      }
      try {
        const sessionId = connected
          ? api("plan-open", forDate, libraryId)
          : undefined;
        setPlanEdit({ ...draft, sessionId });
      } catch (error) {
        if ((error as Error).message === "LIBRARY_CHANGED")
          setStorageError("LIBRARY_CHANGED");
        else notify("暂时无法编辑规划，请检查日期和资料库。");
      }
    });
  }
  function savePlan(): boolean {
    if (!planEdit) return true;
    if (
      !commitPersonal(
        (current) => savePlanningDraft(current, planEdit),
        undefined,
        planEdit.sessionId,
      )
    )
      return false;
    setPlanEdit(null);
    confirmSave("规划已保存");
    return true;
  }

  return {
    ...location,
    ...captureSession,
    currentLibraryId: libraryId,
    ...reader,
    recordUsageSaved,
    targetThreadId: targetThread.id,
    targetThreadRequest: targetThread.request,
    consumeThreadTarget,
    launchSearch,
    searchFocus,
    commitPersonal,
    safelyPersonal,
    registerEditor: setFeatureEditor,
    quickProject,
    setQuickProject,
    panelEditing: !!featureEditor || !!projectText,
    searchOpen,
    searchButtonRef,
    closeSearch,
    openSearchResult,
    closeDrawer,
    openProject,
    store,
    storageError,
    ...settings,
    guard,
    setGuard,
    notice: dismissReceipt ? null : notice,
    viewSavedRecord,
    setNotice,
    inspectionDate: inspection?.date ?? null,
    inspectionJob: inspection?.jobId,
    noteEdit,
    setNoteEdit,
    projectForm,
    setProjectForm,
    projectFormError,
    setProjectFormError,
    projectText,
    editProjectText,
    setProjectText,
    planEdit,
    setPlanEdit,
    query,
    setQuery,
    materialReview,
    setMaterialReview,
    modalOpen,
    noteDirty,
    projectDirty,
    dirty,
    records,
    day,
    captureDays,
    workContext,
    recordDays,
    project,
    notify,
    prepareDay: () => captureSession.prepareDayFor(date),
    inspectDay,
    openAttachment,
    attach,
    safely,
    clearEditors,
    go,
    returnToSource,
    chooseDate,
    cancelRecordEdit,
    addRecord,
    saveDrawer,
    saveNote,
    saveProjectText,
    saveProjectForm,
    draftText,
    saveAndLeave,
    removeRecord,
    restoreRecord,
    restoreDay,
    toggleProjectArchive,
    readingDay,
    beginNote,
    savePlan,
    editPlan,
  };
}
export type WorkspaceContext = ReturnType<typeof useWorkspace>;
