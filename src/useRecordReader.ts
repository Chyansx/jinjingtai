import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { RecordItem, WorkContext } from "./model";
import {
  availableToRead,
  readingSequence,
  recordDirty,
  restoreRecordReading,
  type ReadingSource,
  type RecordReadingContext,
  type RecordStart,
} from "./record-reading";
import type { LibrarySession } from "./useLibrarySession";
import type { Drawer } from "./workspace-runtime";
import { recordListFor } from "./record-navigation";

type ReaderOptions = {
  session: LibrarySession;
  context: WorkContext;
  safely: (action: () => void) => void;
  notify: (text: string) => void;
};

type ReadingOrigin = {
  ids: string[];
  source?: ReadingSource;
};

// A link follows an ID in the same library. Never save a copy of the record
// in navigation history: a correction may have been edited or hidden meanwhile.
type ReadingVisit = {
  id: string;
  origin: ReadingOrigin;
  scrollTop: number;
  evidence: boolean;
};

export function useRecordReader({
  session,
  context,
  safely,
  notify,
}: ReaderOptions) {
  const { store, read, libraryId } = session;
  const [panel, setDrawer] = useState<Drawer | null>(null);
  const [drawerExpanded, setDrawerExpanded] = useState(false);
  const [origin, setOrigin] = useState<ReadingOrigin>({ ids: [] });
  const originals = origin.source?.kind === "originals";
  const [visits, setVisits] = useState<ReadingVisit[]>([]);
  const returning = useRef<ReadingVisit | null>(null);
  const [recordUse, setRecordUse] = useState<RecordReadingContext | null>(null);
  const [evidence, setEvidence] = useState(false);
  const [error, setError] = useState<{
    message: string;
    recoverable: boolean;
  } | null>(null);
  const focusOriginRef = useRef<HTMLElement | null>(null);
  const anchor = useRef<{
    pane: HTMLElement;
    row: HTMLElement;
    offset: number;
  } | null>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const followSelection = useRef(false);
  const { recordsById } = context;
  const reading = useMemo(
    () => readingSequence(recordsById, origin.ids, originals),
    [recordsById, origin.ids, originals],
  );

  // A view follows the current snapshot. An edit belongs to its original
  // baseline, including when another day is organized in the background.
  const drawer = useMemo<Drawer | null>(() => {
    if (panel?.mode !== "view") return panel;
    const record = recordsById.get(panel.record.id);
    return availableToRead(record, originals) ? { mode: "view", record } : null;
  }, [panel, recordsById, originals]);
  const index = drawer ? (reading.positions.get(drawer.record.id) ?? -1) : -1;
  useLayoutEffect(() => {
    const saved = returning.current;
    returning.current = null;
    if (saved && saved.id === drawer?.record.id && contentRef.current)
      contentRef.current.scrollTop = saved.scrollTop;
  }, [drawer?.record.id, drawer?.mode]);
  // Wrapping changes the list height when the reader takes part of the window.
  // Anchor the clicked row in its own scroll pane, including the calendar body.
  useLayoutEffect(() => {
    const saved = anchor.current;
    if (!saved) return;
    if (!drawer && !recordUse) anchor.current = null;
    const { pane, row, offset } = saved;
    if (!row.isConnected || !pane.contains(row) || !row.getClientRects().length)
      return;
    const top =
      row.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    const clearance = drawer
      ? parseFloat(getComputedStyle(pane).scrollPaddingTop) || 0
      : 0;
    const target = Math.min(
      Math.max(clearance, offset),
      Math.max(0, pane.clientHeight - 48),
    );
    if (
      pane.scrollTop ||
      top < clearance ||
      top + 48 > pane.clientHeight ||
      !drawer
    )
      pane.scrollTop += top - target;
  }, [drawer?.mode, drawerExpanded, recordUse]);
  // Reveal only the selected row in the list that started the sequence.
  // Entries on later pages remain readable without rendering those pages.
  useLayoutEffect(() => {
    if (!followSelection.current || drawerExpanded) return;
    followSelection.current = false;
    if (!drawer || drawer.mode !== "view" || visits.length) return;
    const list = anchor.current && recordListFor(anchor.current.row);
    const target = list?.querySelector<HTMLElement>(
      `[data-record-id="${CSS.escape(drawer.record.id)}"]`,
    );
    if (!target || !list?.isConnected) return;
    for (
      let parent = target.parentElement;
      parent && parent !== list;
      parent = parent.parentElement
    ) {
      if (
        parent instanceof HTMLDetailsElement &&
        parent.matches(".work-group, .remaining-progress, .calendar-other")
      )
        parent.open = true;
    }
    target.scrollIntoView({ block: "nearest" });
  }, [drawer?.record.id, drawer?.mode, drawerExpanded, visits]);
  useEffect(() => {
    if (panel && !drawer) {
      clearReader();
      notify("当前记录已更新或不再可读，请从列表重新打开。");
    }
  }, [panel, drawer]);
  function clearReader() {
    followSelection.current = false;
    setDrawer(null);
    setRecordUse(null);
    setEvidence(false);
    setError(null);
  }
  function latest(id: string) {
    const current = read();
    if (current.libraryId !== libraryId) return;
    return current.store === store
      ? recordsById.get(id)
      : current.store.records.find((r) => r.id === id);
  }
  function openRecord(
    record: RecordItem,
    ids = [record.id],
    source?: ReadingSource,
  ) {
    const focus = document.activeElement;
    safely(() => {
      const current = latest(record.id);
      if (!availableToRead(current, source?.kind === "originals")) {
        notify("所选记录已更新或不再可读。");
        return;
      }
      const row = focus instanceof HTMLElement ? focus : null;
      const pane = row?.closest<HTMLElement>(
        ".calendar-summary-body, .reading-pane",
      );
      if (pane && row && pane.contains(row) && row.getClientRects().length) {
        focusOriginRef.current = row;
        anchor.current = {
          pane,
          row,
          offset:
            row.getBoundingClientRect().top - pane.getBoundingClientRect().top,
        };
      } else if (!drawer && !recordUse) {
        anchor.current = null;
        focusOriginRef.current = row;
      }
      if (!drawer) {
        setDrawerExpanded(false);
      }
      if (drawer?.mode !== "edit" || drawer.record.id !== record.id)
        setVisits([]);
      setOrigin({
        ids: ids.includes(record.id) ? ids : [record.id],
        source,
      });
      setDrawer({ mode: "view", record: current });
    });
  }
  function returnFromRelation(position = visits.length - 1) {
    if (drawer?.mode !== "view") return;
    for (let i = position; i >= 0; i--) {
      const saved = visits[i];
      const record = latest(saved.id);
      if (!availableToRead(record, saved.origin.source?.kind === "originals"))
        continue;
      returning.current = saved;
      setVisits(visits.slice(0, i));
      setOrigin(saved.origin);
      setEvidence(saved.evidence);
      setDrawer({ mode: "view", record });
      if (i < position) notify("已跳过无法读取的关联记录。");
      return;
    }
    setVisits([]);
    notify("原记录已更新或不再可读。");
  }
  function openRelatedRecord(target: RecordItem) {
    if (drawer?.mode !== "view" || target.id === drawer.record.id) return;
    const current = latest(target.id);
    if (!availableToRead(current)) {
      notify("所选记录已更新或不再可读。");
      return;
    }
    const previous = visits.findIndex((item) => item.id === target.id);
    if (previous >= 0) {
      returnFromRelation(previous);
      return;
    }
    const visit = {
      id: drawer.record.id,
      origin,
      scrollTop: contentRef.current?.scrollTop || 0,
      evidence,
    };
    setVisits([...visits, visit]);
    setOrigin({
      ids: [target.id],
      source: origin.source?.kind === "search" ? origin.source : undefined,
    });
    setEvidence(false);
    setDrawer({ mode: "view", record: current });
  }
  function adjacentRecord(delta: number) {
    if (drawer?.mode !== "view" || index < 0) return;
    const next = reading.sequence[index + delta];
    const record = next && latest(next);
    if (!record || !availableToRead(record, originals)) return;
    followSelection.current = true;
    setEvidence(false);
    setDrawer({ mode: "view", record });
  }
  function openRecordUsage(recordId: string) {
    safely(() => {
      if (!availableToRead(latest(recordId))) return;
      setRecordUse({
        recordId,
        library: libraryId,
        sequence: reading.sequence,
        source: origin.source,
        expanded: drawerExpanded,
      });
    });
  }
  function closeRecordUsage() {
    const previous = restoreRecordReading(read().store, libraryId, recordUse);
    setRecordUse(null);
    if (!previous) return;
    setOrigin({
      ids: previous.sequence,
      source: previous.source,
    });
    setDrawerExpanded(previous.expanded);
    setDrawer({ mode: "view", record: previous.record });
  }
  function beginRecord(record: RecordItem, start?: RecordStart) {
    anchor.current = null;
    setVisits([]);
    setOrigin({ ids: [record.id] });
    setDrawerExpanded(false);
    focusOriginRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setDrawer({
      mode: "add",
      editSession: crypto.randomUUID(),
      inline: start?.inline,
      record: start
        ? {
            ...record,
            title: start.title,
            change: start.inline ? "" : start.change,
          }
        : record,
      original: record,
    });
  }
  function editRecord() {
    if (drawer?.mode !== "view" || originals) return;
    const record = latest(drawer.record.id);
    if (!availableToRead(record)) return;
    setDrawer({
      mode: "edit",
      editSession: crypto.randomUUID(),
      record,
      original: record,
    });
    setEvidence(false);
    setError(null);
  }
  function changeField(
    field: "date" | "title" | "kind" | "project" | "change" | "next",
    value: string,
  ) {
    setDrawer((d) =>
      d && d.mode !== "view"
        ? { ...d, record: { ...d.record, [field]: value } }
        : d,
    );
    setError(null);
  }
  return {
    drawer,
    setDrawer,
    drawerRef,
    contentRef,
    focusOriginRef,
    drawerExpanded,
    setDrawerExpanded,
    drawerSequence: reading.sequence,
    drawerIndex: index,
    drawerDirty: recordDirty(drawer),
    evidence,
    setEvidence,
    formError: error?.message ?? "",
    canCopyDraft: !!error?.recoverable,
    setFormError: (message: string, recoverable = false) =>
      setError({ message, recoverable }),
    recordUse,
    openRecordUsage,
    closeRecordUsage,
    dismissRecordUsage: () => setRecordUse(null),
    fromSearch: origin.source?.kind === "search",
    searchSelection:
      drawer && origin.source?.kind === "search"
        ? (visits[0]?.id ?? drawer.record.id)
        : undefined,
    readingSource: origin.source,
    openRecord,
    adjacentRecord,
    openRelatedRecord,
    returnToRecord:
      drawer?.mode === "view" && visits.length
        ? () => returnFromRelation()
        : undefined,
    clearReader,
    editRecord,
    beginRecord,
    changeField,
  };
}
