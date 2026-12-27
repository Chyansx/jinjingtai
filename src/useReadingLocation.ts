import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { isValidDay } from "./day-state";
import { TODAY, workingDay, periodRange, type Store } from "./model";
import { preferredProject } from "./project-display";
import {
  anchoredOffset,
  defaultProjectReading,
  readingLocation,
  workdayDelay,
  type ProjectReading,
} from "./reading-location";
import {
  KEY,
  api,
  connected,
  readViewDate,
  type Page,
} from "./workspace-runtime";

function useWorkday() {
  const [today, setToday] = useState(() => (connected ? workingDay() : TODAY));
  useEffect(() => {
    if (!connected) return;
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      const now = Date.now();
      setToday(workingDay(now));
      timer = window.setTimeout(refresh, workdayDelay(now));
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return today;
}

function preference(key: string) {
  try {
    return localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

type ReturnTarget =
  | { page: "搜索结果" }
  | {
      page: Page;
      date: string;
      projectId: string;
      position: number;
      link?: string;
    };

// The workspace is keyed by library. A switch unmounts its listeners, pending
// scroll writes and nested panels together, before restoring the next library.
export function useReadingLocation(
  store: Store,
  libraryId: string,
  libraryFailure: string,
) {
  const today = useWorkday();
  const owner = libraryId || (connected ? "unavailable" : "prototype");
  const locationKey = KEY + "-location-" + owner;
  const projectKey = KEY + "-project-" + owner;
  const navKey = KEY + "-compact-nav-" + owner;
  const [compactNavigation, changeNavigation] = useState(
    () => preference(navKey) === "true",
  );
  function setCompactNavigation(value: boolean) {
    changeNavigation(value);
    try {
      localStorage.setItem(navKey, String(value));
    } catch {
      // The current window can still change its layout.
    }
  }
  const [location] = useState(() => {
    try {
      return readingLocation(
        JSON.parse(preference(locationKey) || "{}"),
        today,
      );
    } catch {
      return readingLocation({}, today);
    }
  });
  const [page, selectPage] = useState<Page>(location.page);
  const [readerWidth, setReaderWidth] = useState(location.readerWidth);
  const [workbenchView, setWorkbenchView] = useState(location.workbenchView);
  function setPage(next: Page) {
    if (next === "今日" || next === "日历") setWorkbenchView(next);
    selectPage(next);
  }
  const [date, setDate] = useState(
    () => location.date ?? readViewDate(today, libraryId),
  );
  const [calendarDate, setCalendarDate] = useState(
    location.calendarDate ?? (connected ? date : "2026-10-03"),
  );
  const month = calendarDate.slice(0, 7);
  const [projectId, setProjectId] = useState(() =>
    preferredProject(store, preference(projectKey)),
  );
  const [projectReading, setProjectReading] = useState(location.projectReading);
  // Keep the search in each list when a date or project link is followed.
  // Queries belong to the open library window and never enter preferences.
  const [projectSearches, setProjectSearches] = useState(
    new Map<string, string>(),
  );
  const [reviewFilters, setReviewFilters] = useState({
    project: "",
    month: "",
    search: "",
    newestFirst: false,
  });
  const reading = projectReading[projectId] ?? defaultProjectReading;
  const projectView = reading.view ?? "全部历程";
  function updateProjectReading(
    update: Partial<ProjectReading>,
    id = projectId,
  ) {
    setProjectReading((current) => ({
      ...current,
      [id]: { ...(current[id] ?? defaultProjectReading), ...update },
    }));
  }
  function setProjectView(view: string, id = projectId) {
    updateProjectReading({ view: view === "事项主线" ? view : "全部历程" }, id);
  }
  function updateThreadReading(
    id: string,
    patch: { open?: boolean; limit?: number },
  ) {
    setProjectReading((current) => {
      const previous = current[projectId] ?? defaultProjectReading;
      const thread = previous.threads?.[id] || { open: false, limit: 50 };
      const next = { ...thread, ...patch };
      if (next.open === thread.open && next.limit === thread.limit)
        return current;
      return {
        ...current,
        [projectId]: {
          ...previous,
          threads: { ...previous.threads, [id]: next },
        },
      };
    });
  }
  const [period, setPeriod] = useState(location.period);
  const [selection, selectPeriod] = useState({
    anchor: today,
    offset: location.offset,
  });
  const offset = anchoredOffset(period, selection, today);
  function setOffset(next: number) {
    selectPeriod({ anchor: today, offset: Math.min(0, next) });
  }
  const [reviewReading, setReviewReading] = useState(location.reviewReading);
  const reviewStart = useMemo(
    () => periodRange(period, offset, today)[0],
    [period, offset, today],
  );
  const reviewKey = period + ":" + reviewStart;
  const reviewLimit = reviewReading[reviewKey] ?? 200;
  function setReviewLimit(limit: number) {
    setReviewReading((current) => ({
      ...current,
      [reviewKey]: Math.max(200, limit),
    }));
  }
  const mainRef = useRef<HTMLDivElement>(null);
  // Keep only navigation identities, never stale store objects, DOM nodes,
  // queries or drafts. Opening a different library discards the trail.
  const [trail, setTrail] = useState<ReturnTarget[]>([]);
  const previous = trail.at(-1);
  const restoring = useRef<Exclude<ReturnTarget, { page: "搜索结果" }> | null>(
    null,
  );
  function rememberSource(search = false) {
    if (search) {
      setTrail([{ page: "搜索结果" }]);
      return;
    }
    const source: ReturnTarget = {
      page,
      date: page === "日历" ? calendarDate : date,
      projectId,
      position: mainRef.current?.scrollTop ?? 0,
      link:
        document.activeElement?.getAttribute("data-reading-link") ?? undefined,
    };
    setTrail((current) => [...current.slice(-11), source]);
  }
  function restoreSource() {
    if (!previous) return;
    setTrail((current) => current.slice(0, -1));
    if (previous.page === "搜索结果") return;
    restoring.current = previous;
    if (previous.page === "今日") setDate(previous.date);
    if (previous.page === "日历") setCalendarDate(previous.date);
    if (
      previous.page === "项目" &&
      store.projects.some((p) => p.id === previous.projectId)
    )
      setProjectId(previous.projectId);
    setPage(previous.page);
  }
  const positions = useRef(location.positions);
  const scrollTimer = useRef<number | null>(null);
  const scrollKey = `${page}:${page === "今日" ? date : page === "项目" ? `${projectId}:${projectView}` : page === "回望" ? reviewKey : month}`;
  useLayoutEffect(() => {
    const legacyKey =
      page === "项目" && projectView === "全部历程"
        ? "项目:" + projectId
        : page === "回望"
          ? "回望:" + period + ":" + offset
          : "";
    if (mainRef.current)
      mainRef.current.scrollTop =
        positions.current[scrollKey] ?? positions.current[legacyKey] ?? 0;
  }, [scrollKey, libraryFailure]);
  useLayoutEffect(() => {
    const source = restoring.current;
    const pane = mainRef.current;
    restoring.current = null;
    if (!source || !pane || libraryFailure || page !== source.page) return;
    pane.scrollTop = source.position;
    const origin = source.link
      ? pane.querySelector<HTMLElement>(
          `[data-reading-link="${CSS.escape(source.link)}"]`,
        )
      : null;
    const target =
      origin ??
      (page === "日历"
        ? pane.querySelector<HTMLElement>(".calendar-day.chosen")
        : null);
    if (!target) return;
    for (
      let parent = target.parentElement;
      parent && parent !== pane;
      parent = parent.parentElement
    )
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }, [trail, page, libraryFailure]);

  useEffect(() => {
    if (libraryFailure) return;
    if (!store.projects.some((p) => p.id === projectId)) {
      setProjectId(preferredProject(store));
      return;
    }
    try {
      localStorage.setItem(projectKey, projectId);
    } catch {
      /* Nonessential reading preference. */
    }
  }, [projectId, store.projects, projectKey, libraryFailure]);
  useEffect(() => {
    if (!isValidDay(date, today) || libraryFailure) return;
    try {
      if (connected) api("view-state-save", date, libraryId);
      else localStorage.setItem(KEY + "-view-date", date);
    } catch {
      /* Nonessential reading preference. */
    }
  }, [date, today, libraryFailure, libraryId]);
  function persistLocation() {
    if (scrollTimer.current !== null) {
      window.clearTimeout(scrollTimer.current);
      scrollTimer.current = null;
    }
    if (libraryFailure) return;
    try {
      localStorage.setItem(
        locationKey,
        JSON.stringify({
          page,
          readerWidth,
          workbenchView,
          projectReading,
          reviewReading,
          period,
          offset,
          reviewStart: offset < 0 ? reviewStart : undefined,
          workday: today,
          date,
          calendarDate,
          month,
          positions: positions.current,
        }),
      );
    } catch {
      /* Reading remains available with localStorage disabled. */
    }
  }
  function rememberScroll(top: number, key = scrollKey) {
    if (libraryFailure || positions.current[key] === top) return;
    positions.current[key] = top;
    // Scroll events can arrive every frame. Persist once after the last one,
    // or immediately on navigation, reload or a normal desktop close.
    if (scrollTimer.current !== null) window.clearTimeout(scrollTimer.current);
    scrollTimer.current = window.setTimeout(persistLocation, 150);
  }
  const flushScroll = useRef(() => {});
  flushScroll.current = () => {
    if (scrollTimer.current !== null) persistLocation();
  };
  useEffect(() => {
    const flush = () => flushScroll.current();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);
  useEffect(persistLocation, [
    page,
    readerWidth,
    workbenchView,
    projectId,
    projectReading,
    reviewReading,
    period,
    offset,
    reviewStart,
    today,
    date,
    calendarDate,
    month,
    libraryId,
    libraryFailure,
  ]);
  return {
    mainRef,
    readerWidth,
    setReaderWidth,
    returnLabel:
      previous?.page === "今日"
        ? page === "今日"
          ? "原日期"
          : "工作台"
        : previous?.page,
    rememberSource,
    restoreSource,
    resetTrail: () => setTrail([]),
    compactNavigation,
    setCompactNavigation,
    scrollKey,
    rememberScroll,
    positions,
    flushScroll,
    mainPage: page === "今日" || page === "日历" ? ("工作台" as const) : page,
    page,
    setPage,
    today,
    date,
    setDate,
    calendarDate,
    setCalendarDate,
    month,
    workbenchView,
    projectId,
    setProjectId,
    projectReading: reading,
    projectSearch: projectSearches.get(projectId) || "",
    setProjectSearch: (text: string) =>
      setProjectSearches((previous) => {
        const next = new Map(previous);
        if (text) next.set(projectId, text);
        else next.delete(projectId);
        return next;
      }),
    reviewFilters,
    setReviewFilters,
    projectView,
    updateProjectReading,
    setProjectView,
    updateThreadReading,
    period,
    setPeriod,
    offset,
    setOffset,
    reviewLimit,
    setReviewLimit,
  };
}
