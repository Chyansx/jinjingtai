import { useEffect, useMemo, useRef, useState } from "react";
import type { LibrarySession } from "./useLibrarySession";
import type { Candidate, Status, PreviewMaterial } from "./ipc-contract";
import {
  api,
  connected,
  describeError,
  applicationErrorMessage,
  formatDate,
  sourceHealthMessage,
  type Drawer,
  type Page,
} from "./workspace-runtime";
import { useCapturePolling } from "./useCapturePolling";
import { useConnectionSession } from "./useConnectionSession";
import { connectionStatus } from "./connection-status";
import { createCaptureActions } from "./capture-actions";
import {
  createJobApplicationController,
  type ApplicableJob,
  type JobApplicationErrors,
} from "./job-application";

export type Notice = {
  text: string;
  undo?: () => void;
  action?: () => void;
  label?: string;
  savedOn?: Page;
  savedRecordId?: string;
  resultDate?: string;
};
export type OrganizationScope = {
  previewId: string;
  libraryId: string;
  date: string;
  materials: PreviewMaterial[];
  error?: string;
  loading?: boolean;
};
type CaptureOptions = {
  session: LibrarySession;
  drawer: Drawer | null;
  setNotice: (notice: Notice) => void;
  notify: (text: string) => void;
  chooseDate: (date: string) => void;
  inspectDay: (date: string, jobId?: string) => void;
  safely: (action: () => void) => void;
};
export function useCaptureSession({
  session,
  drawer,
  setNotice,
  notify,
  chooseDate,
  inspectDay,
  safely,
}: CaptureOptions) {
  const { read, publish, libraryId, storageError, setStorageError } = session;
  const [capture, publishCapture] = useState<Status | null>(() => {
    try {
      // A first launch with no library needs the setup prompt immediately.
      return connected && storageError ? api("status") : null;
    } catch {
      return null;
    }
  });
  const libraryFailure =
    storageError ||
    (capture?.libraryHealth?.available === false &&
      capture.libraryHealth.error) ||
    "";
  const [lastOrganized, setLastOrganized] = useState<{
    date: string;
    recordIds: string[];
  } | null>(null);
  const seenJobs = useRef<Map<string, string>>(new Map());
  const jobApplications = useRef(createJobApplicationController());
  const [jobApplyErrors, setJobApplyErrors] = useState<JobApplicationErrors>(
    {},
  );
  const needsLibraryInitialization =
    !!capture?.libraryHealth?.needsInitialization;
  const connectionHealth = useMemo(() => connectionStatus(capture), [capture]);
  const connectionSession = useConnectionSession(
    libraryId,
    connectionHealth.installed,
    capture,
  );
  const [captureError, setCaptureError] = useState(false);
  const captureLabel = captureError
    ? "采集状态读取失败"
    : !capture
      ? "正在读取采集状态"
      : connectionHealth.hasError
        ? connectionHealth.installed &&
          capture.sourceHealth?.available === false
          ? sourceHealthMessage(capture.sourceHealth.error)
          : connectionHealth.title
        : !connectionHealth.installed
          ? "未连接 Codex"
          : capture.config.paused
            ? "采集已暂停"
            : "";
  const [candidate, showCandidate] = useState<Candidate | null>(null);
  const [candidateError, setCandidateError] = useState("");
  function setCandidate(next: Candidate | null) {
    setCandidateError("");
    showCandidate(next);
  }
  const navigation = useRef({ chooseDate, inspectDay });
  navigation.current = { chooseDate, inspectDay };
  const activeEditDate =
    drawer?.mode === "edit"
      ? (session.store.records.find((item) => item.id === drawer.record.id)
          ?.date ?? drawer.record.date)
      : null;
  const waitingForEdit = useRef<string | null>(null);
  const [scope, showScope] = useState<OrganizationScope | null>(null);
  const request = useRef(0);
  function setScope(next: OrganizationScope | null) {
    if (!next) request.current++;
    showScope(next);
  }
  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );
  const active = capture?.jobs.some((job) => job.state === "running") ?? false;
  const invalidate = useCapturePolling(
    read,
    receiveStatus,
    setCaptureError,
    active,
  );
  useEffect(() => {
    if (waitingForEdit.current && waitingForEdit.current !== activeEditDate) {
      waitingForEdit.current = null;
      invalidate(true);
    }
  }, [activeEditDate]);
  function setCapture(status: Status | null) {
    invalidate();
    publishCapture(status);
    if (status) {
      setCaptureError(false);
      setJobApplyErrors(
        jobApplications.current.reconcile(libraryId, status.jobs),
      );
    }
  }
  function receiveStatus(status: Status) {
    if (!acceptCaptureLibrary(status)) return;
    setJobApplyErrors(
      jobApplications.current.reconcile(libraryId, status.jobs),
    );
    for (const job of status.jobs) {
      const previous = seenJobs.current.get(job.id);
      if (
        job.state === "complete" &&
        !job.applied &&
        libraryId &&
        !read().storageError
      ) {
        if (applyCompletedJob(job) === "editing")
          waitingForEdit.current = job.date;
      } else if (previous === "running" && job.state === "failed") {
        setNotice({
          text: `${formatDate(job.date)}整理失败：${describeError(job.error || "CODEX_UNAVAILABLE")}`,
          label: "回到这一天",
          action: () => navigation.current.chooseDate(job.date),
        });
      }
      seenJobs.current.set(job.id, job.state);
    }
    publishCapture(status);
  }
  function acceptCaptureLibrary(s: Status) {
    if (s.libraryHealth?.libraryId && s.libraryHealth.libraryId !== libraryId) {
      setScope(null);
      setCandidate(null);
      setCapture(null);
      setStorageError("LIBRARY_CHANGED");
      return false;
    }
    return true;
  }
  function applyCompletedJob(
    job: ApplicableJob & { added?: number },
    retry = false,
  ) {
    const result = jobApplications.current.apply(
      job,
      (id) => api("apply", id, libraryId),
      activeEditDate,
      retry,
    );
    setJobApplyErrors(jobApplications.current.errors);
    if (result.state === "saved") {
      const response = result.response;
      if (response.revision !== read().revision) publish(response);
      job.applied = true;
      setLastOrganized({
        date: job.date,
        recordIds: result.response.store.records
          .filter(
            (r) =>
              r.organizeJob === job.id ||
              result.response.store.workAssignments?.[r.id]?.job === job.id,
          )
          .map((r) => r.id),
      });
      job.added = response.added;
      setNotice({
        text: `${formatDate(job.date)}已整理并保存，可查看本日进展。`,
        resultDate: job.date,
        label: "查看结果",
        action: () => navigation.current.chooseDate(job.date),
      });
    } else if (result.state === "failed") {
      setNotice({
        text: `${formatDate(job.date)}整理结果未保存：${applicationErrorMessage(result.error)}。原材料保留，自动重试已停止。`,
        resultDate: job.date,
        label: "查看保存问题",
        action: () => navigation.current.inspectDay(job.date, job.id),
      });
    }
    return result.state;
  }
  function retryJobApply(id: string) {
    let s;
    try {
      s = api("status");
      setCaptureError(false);
    } catch {
      setCaptureError(true);
      notify("采集状态读取失败，尚未重试保存。");
      return;
    }
    if (!acceptCaptureLibrary(s)) {
      notify("资料库已切换，请重新读取目标资料库后再重试保存。");
      return;
    }
    setJobApplyErrors(jobApplications.current.reconcile(libraryId, s.jobs));
    const job = s.jobs.find((j: ApplicableJob) => j.id === id);
    if (!job) notify("找不到这次整理任务，尚未重试保存。");
    else if (job.applied) notify("本次整理结果已经保存。");
    else {
      const state = applyCompletedJob(job, true);
      if (state === "editing")
        notify("请先保存或关闭当天记录的编辑，再重试保存。");
      else if (state === "blocked")
        notify("部分记录需修复，整理结果暂未保存。");
      else if (state === "skipped") notify("这次整理尚未产生可保存的结果。");
    }
    setCapture(s);
  }
  async function readScope(date: string) {
    const token = ++request.current;
    const expected = read();
    const initial = { libraryId, date, materials: [], previewId: "" };
    setScope({ ...initial, loading: true });
    try {
      const { status, running, materials, personal, previewId } =
        await window.jinjingtai!.previewDay(date, libraryId, expected.revision);
      if (token !== request.current) return;
      if (read() !== expected || !acceptCaptureLibrary(status)) {
        setScope(null);
        notify("资料已更新，请重新选择整理范围。");
        return;
      }
      if (personal) publish(personal);
      setCapture(status);
      if (running || !materials.length) {
        setScope(null);
        notify(
          running
            ? "这一天正在整理，可以继续浏览，或取消后重新选择材料。"
            : "没有新的可整理材料。已保存和人工修改的内容保持原样。",
        );
        return;
      }
      setScope({
        previewId,
        libraryId,
        date,
        materials,
      });
    } catch (error) {
      if (token !== request.current) return;
      const code =
        (error as Error).message.match(/\b[A-Z][A-Z_]{3,}\b/)?.[0] ?? "";
      if (code === "LIBRARY_CHANGED") setStorageError(code);
      setScope(null);
      notify(
        code === "REVISION_CONFLICT"
          ? "资料版本已改变，请重新读取后再整理。"
          : code && !code.startsWith("STATUS_")
            ? applicationErrorMessage(code)
            : "读取整理范围失败，请检查资料库和连接后重试。",
      );
    }
  }
  function prepareDayFor(date: string) {
    if (libraryFailure || !connected) {
      notify("请先恢复资料库读取，再整理这一天。");
      return;
    }
    safely(() => {
      void readScope(date);
    });
  }
  function launchDay(ids: string[]) {
    if (!scope || !ids.length || scope.loading) return;
    if (scope.libraryId !== read().libraryId || libraryFailure) {
      setScope(null);
      notify("资料库已切换，请重新选择整理范围。");
      return;
    }
    try {
      const result = api("organize", scope.date, ids, {
        previewId: scope.previewId,
        expectedLibraryId: scope.libraryId,
      });
      if (result.id && !result.skipped)
        seenJobs.current.set(result.id, "running");
      invalidate(true);
      notify(
        result.skipped
          ? "没有新增材料，无需调用模型。"
          : result.duplicate
            ? "所选材料已有整理结果，没有重复调用模型。"
            : `${formatDate(scope.date)}正在整理，可以继续浏览和补记。`,
      );
      setScope(null);
    } catch (e) {
      if ((e as Error).message === "ORGANIZATION_SCOPE_CHANGED") {
        setScope(null);
        notify("资料或所选材料已改变，整理未启动。请重新选择整理范围。");
        return;
      }
      setScope({
        ...scope,
        error: "整理未启动：" + describeError((e as Error).message),
      });
    }
  }
  const actions = createCaptureActions({
    api,
    getLibraryId: () => read().libraryId,
    acceptStatus: acceptCaptureLibrary,
    publishStatus: setCapture,
    publishPersonal: publish,
    publishCandidate: setCandidate,
    onCandidateError: setCandidateError,
    notify,
  });
  return {
    ...actions,
    capture,
    captureError,
    captureLabel,
    connectionHealth,
    connectionSession,
    libraryFailure,
    needsLibraryInitialization,
    lastOrganized,
    dismissOrganized: () => setLastOrganized(null),
    candidate,
    candidateError,
    setCandidate,
    scope,
    setScope,
    prepareDayFor,
    launchDay,
    activeEditDate,
    jobApplyErrors,
    retryJobApply,
    resetCapture(status: Status) {
      setScope(null);
      setCapture(status);
    },
  };
}
