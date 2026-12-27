import { useEffect, useRef, useState } from "react";
import type { MaintenanceAction, Status } from "./ipc-contract";
import type { LibrarySession } from "./useLibrarySession";
import { defaultPreferences, type Preferences } from "./preferences";
import {
  api,
  connected,
  connectionErrorMessage,
  readSavedLibrary,
  storageErrors,
} from "./workspace-runtime";

export const settingsTabs = ["Codex连接", "资料与备份", "阅读"] as const;
export type SettingsAction = MaintenanceAction | "connect";
type SettingsOptions = {
  session: LibrarySession;
  isDirty: () => boolean;
  notify: (text: string) => void;
  confirmSave: (text: string) => void;
  reset: (status: Status) => void;
};
const loadError =
  "阅读和整理设置暂时无法读取。原设置文件已保留，当前使用默认字号预览。";
function readPreferences(libraryId: string) {
  try {
    return {
      prefs:
        connected && libraryId
          ? api("preferences", libraryId)
          : defaultPreferences,
      preferencesIssue: "",
    };
  } catch {
    return { prefs: defaultPreferences, preferencesIssue: loadError };
  }
}
const maintenanceErrors: Record<string, string> = {
  BACKUP_LIBRARY_READ_ONLY: "请把备份中的资料库复制到普通文件夹，再打开副本。",
  BACKUP_DESTINATION_INSIDE_LIBRARY:
    "请选择资料库和程序数据目录以外的文件夹保存备份。",
  BACKUP_FAILED: "备份未完成，请检查保存位置的剩余空间和写入权限。原资料保留。",
  OPEN_FAILED: "无法打开，请检查文件的默认打开程序。",
  FILE_MISSING: "找不到目标文件或文件夹，请检查保存位置。",
};

export function useWorkspaceSettings({
  session,
  isDirty,
  notify,
  confirmSave,
  reset,
}: SettingsOptions) {
  const { libraryId, read, setStorageError } = session;
  const [settingsTab, setSettingsTab] =
    useState<(typeof settingsTabs)[number]>("Codex连接");
  const [{ prefs, preferencesIssue }, setPreferences] = useState(() =>
    readPreferences(libraryId),
  );
  const [settingsBusy, setBusy] = useState<SettingsAction | "">("");
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const current = () => mounted.current && read().libraryId === libraryId;
  function libraryChanged() {
    if (!current()) return false;
    setStorageError("LIBRARY_CHANGED");
    notify("资料库已切换，设置尚未保存。请保留输入，再重新读取资料库。");
    return false;
  }
  function savePrefs(value: Preferences) {
    if (!current() || read().storageError === "LIBRARY_CHANGED")
      return libraryChanged();
    if (preferencesIssue) {
      notify(preferencesIssue);
      return false;
    }
    try {
      const saved = connected
        ? api("preferences-save", value, libraryId, prefs)
        : value;
      setPreferences({ prefs: saved, preferencesIssue: "" });
      confirmSave("设置已保存");
      return true;
    } catch (error) {
      const code = (error as Error).message;
      if (code === "LIBRARY_CHANGED") return libraryChanged();
      if (code === "PREFERENCES_CHANGED") {
        const message =
          "设置已在别处更新。请重新读取设置，再核对并保存。当前输入会保留。";
        setPreferences({ prefs, preferencesIssue: message });
        notify(message);
      } else notify("设置未保存，请检查输入或资料库写入权限。");
      return false;
    }
  }
  function refreshPreferences() {
    try {
      setPreferences({
        prefs: api("preferences", libraryId),
        preferencesIssue: "",
      });
      notify("已读取最新设置，未保存的目录名称仍可编辑。");
    } catch (error) {
      if ((error as Error).message === "LIBRARY_CHANGED") libraryChanged();
      else notify("设置仍无法读取，请检查资料库中的 preferences.json 文件。");
    }
  }
  function reload(message?: string) {
    if (!current()) return false;
    if (isDirty()) {
      notify("请先保存修改，或保留输入并放弃修改，再重新读取资料库。");
      return false;
    }
    let status: Status;
    try {
      status = api("status");
    } catch {
      notify("采集状态暂时无法更新，原资料保留。");
      return false;
    }
    try {
      const response = readSavedLibrary();
      if (
        status.libraryHealth.libraryId &&
        status.libraryHealth.libraryId !== response.libraryId
      )
        throw Error("LIBRARY_CHANGED");
      session.reload(response, message);
      if (response.libraryId === libraryId) {
        reset(status);
        setPreferences(readPreferences(libraryId));
        if (message) notify(message);
      }
      return true;
    } catch (error) {
      setStorageError((error as Error).message);
      notify("刷新失败，原资料保留。");
      return false;
    }
  }
  async function performSettingsAction(name: SettingsAction) {
    if (pending.current || !current()) return;
    pending.current = true;
    setBusy(name);
    try {
      const result =
        name === "connect"
          ? await window.jinjingtai!.connect(libraryId)
          : await window.jinjingtai!.maintenance(name, libraryId);
      if (!current() || result.cancelled) return;
      if (name === "backup") notify("资料库备份已完成，已打开保存位置。");
      else if (name === "library")
        reload(
          libraryId
            ? "已打开另一资料库，原资料及采集范围保留。"
            : "资料库已就绪，可以开始记录。",
        );
      else if (name === "disconnect")
        reload("连接已撤销，已有资料仍可阅读和编辑。");
      else if (name === "connect" || name === "scope")
        reload(
          result.needsTrust
            ? "设置已保存。请在 Codex 中审阅并信任新增 Hook，再重启 Codex。"
            : name === "scope"
              ? "采集范围已更新。"
              : "连接设置已保存。",
        );
    } catch (error) {
      if (!current()) return;
      const raw = (error as Error).message;
      const code = raw.match(/\b[A-Z][A-Z_]{3,}\b/)?.[0] || raw;
      if (code === "LIBRARY_CHANGED") setStorageError(code);
      notify(
        maintenanceErrors[code] ||
          storageErrors[code] ||
          connectionErrorMessage(raw),
      );
    } finally {
      pending.current = false;
      if (current()) setBusy("");
    }
  }
  function toggleCapture(paused: boolean) {
    try {
      api("pause", paused, libraryId);
      reload(paused ? "采集已暂停，已有资料仍可使用。" : "采集已恢复。");
    } catch (error) {
      if ((error as Error).message === "LIBRARY_CHANGED") libraryChanged();
      else notify("采集状态未能更新，请检查连接。");
    }
  }
  return {
    prefs,
    preferencesIssue,
    refreshPreferences,
    savePrefs,
    settingsTab,
    setSettingsTab,
    settingsBusy,
    performSettingsAction,
    toggleCapture,
    refreshSettings: () => reload(),
    initializeLibrary: () => performSettingsAction("library"),
    initializingLibrary: settingsBusy === "library",
  };
}
