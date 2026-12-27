import { useMemo, useState, type KeyboardEvent } from "react";
import { Books, PlugsConnected, TextAa } from "@phosphor-icons/react";
import { ConnectionSettings } from "../components/ConnectionSettings";
import { ConnectionDiagnostics } from "../components/ConnectionDiagnostics";
import { LibraryNotice } from "../components/LibraryNotice";
import { LibrarySettings } from "../components/LibrarySettings";
import {
  OrganizerSettings,
  OrganizerAdvancedSettings,
} from "../components/OrganizerSettings";
import { OrganizerHistory } from "../components/OrganizerHistory";
import { DirectoryNames } from "../components/DirectoryNames";
import { connectionStatus } from "../connection-status";
import type { WorkspaceContext } from "../useWorkspace";
import { settingsTabs, type SettingsAction } from "../useWorkspaceSettings";
import { api, connected } from "../workspace-runtime";

const fontSizes = new Map([
  [15, "偏小"],
  [16, "标准"],
  [17, "偏大"],
]);
const tabIcons = { Codex连接: PlugsConnected, 资料与备份: Books, 阅读: TextAa };
function ReadingSettings({
  prefs,
  savePrefs,
  settingsBusy,
  preferencesIssue,
  currentLibraryId,
}: Pick<
  WorkspaceContext,
  | "prefs"
  | "savePrefs"
  | "settingsBusy"
  | "preferencesIssue"
  | "currentLibraryId"
>) {
  return (
    <>
      <div className="setting-row reading-options">
        <div>
          <h2 id="font-size-title">正文大小</h2>
          <p>
            {currentLibraryId
              ? "用于记录、回望、项目说明和编辑区。选择后自动保存。"
              : "选择资料库后即可保存阅读设置。"}
          </p>
        </div>
        <fieldset
          className="font-sizes"
          aria-labelledby="font-size-title"
          disabled={!!settingsBusy || !!preferencesIssue || !currentLibraryId}
        >
          {[...fontSizes].map(([n, label]) => (
            <label key={n} style={{ fontSize: n }}>
              <input
                type="radio"
                name="reading-size"
                value={n}
                checked={prefs.fontSize === n}
                onChange={() => savePrefs({ ...prefs, fontSize: n })}
              />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
      </div>
      <section className="reading-preview" aria-label="阅读效果预览">
        <span className="preview-caption" aria-live="polite">
          阅读预览 · {fontSizes.get(prefs.fontSize)}
        </span>
        <div className="reading-preview-row">
          <strong>沿着老照片寻找渡口</strong>
          <p>
            早上沿着河岸向西走，终于在桥下找到了照片里的四级石阶。站在最上面一级，刚好能看见对岸的钟楼。
          </p>
        </div>
      </section>
    </>
  );
}

function ConnectionPanel(context: WorkspaceContext) {
  const [unsavedRequest, setUnsavedRequest] = useState(0);
  const {
    capture,
    captureError,
    currentLibraryId,
    connectionSession,
    inspectionDate,
    inspectionJob,
    jobApplyErrors,
    retryJobApply,
    notify,
    prefs,
    savePrefs,
    preferencesIssue,
    storageError,
    settingsBusy,
    refreshSettings,
    performSettingsAction,
    toggleCapture,
    safely,
    today,
  } = context;
  const status = useMemo(
    () => connectionStatus(capture, today),
    [capture, today],
  );
  const changedLibrary = storageError === "LIBRARY_CHANGED";
  const busy = changedLibrary ? "library" : settingsBusy;
  const organizer = {
    prefs,
    save: savePrefs,
    busy: busy || preferencesIssue || (!currentLibraryId ? "library" : ""),
  };
  if (!capture && !changedLibrary)
    return (
      <div className="setting-row">
        {captureError ? (
          <>
            <p role="alert">采集状态暂时无法读取，已有资料仍保留。</p>
            <button onClick={refreshSettings}>重新读取</button>
          </>
        ) : (
          <p role="status">正在读取采集状态…</p>
        )}
      </div>
    );
  const action = (name: SettingsAction) =>
    safely(() => void performSettingsAction(name));
  return (
    <>
      {captureError && capture && (
        <div className="settings-alert" role="alert">
          <p>采集状态更新失败，下方仍显示上次读取的结果。</p>
          <button onClick={() => safely(refreshSettings)}>重新读取</button>
        </div>
      )}
      <ConnectionSettings
        session={connectionSession}
        capture={capture}
        status={status}
        busy={busy}
        action={action}
        toggleCapture={() =>
          safely(() => toggleCapture(!!capture?.config.enabled))
        }
        refresh={() =>
          safely(() => {
            if (refreshSettings()) notify("已更新采集状态。");
          })
        }
        diagnostics={
          <ConnectionDiagnostics
            key={inspectionDate}
            capture={capture}
            inspectionDate={inspectionDate}
            openCandidate={context.openCandidate}
            errors={status.historicalErrors}
          />
        }
        inspectionDate={inspectionDate}
        showUnsaved={() => setUnsavedRequest((request) => request + 1)}
        organizerNeedsAttention={
          Object.keys(jobApplyErrors).length > 0 ||
          !!capture?.jobs.some((j) => j.saveBlocked)
        }
        settings={<OrganizerSettings {...organizer} />}
        advancedSettings={
          <>
            <details className="organizer-options">
              <summary>整理选项</summary>
              <OrganizerAdvancedSettings {...organizer} />
            </details>
            <DirectoryNames {...context} />
            <OrganizerHistory
              key={inspectionJob ?? inspectionDate}
              initialJob={inspectionJob}
              unsavedRequest={unsavedRequest}
              api={api}
              capture={capture}
              libraryId={currentLibraryId}
              jobApplyErrors={jobApplyErrors}
              retryJobApply={retryJobApply}
              initialDate={inspectionDate}
            />
          </>
        }
      />
    </>
  );
}

export function SettingsPage(context: WorkspaceContext) {
  const {
    settingsTab: tab,
    setSettingsTab,
    safely,
    storageError,
    panelEditing,
    refreshSettings,
    preferencesIssue,
    refreshPreferences,
    settingsBusy,
    performSettingsAction,
    mainRef,
  } = context;
  if (!connected)
    return (
      <>
        <h1>设置</h1>
        <p>请使用桌面发行版管理本地资料。</p>
      </>
    );
  const blocked = storageError === "LIBRARY_CHANGED" && !panelEditing;
  function select(index: number) {
    const next = settingsTabs[index];
    if (next === tab) return;
    safely(() => {
      setSettingsTab(next);
      mainRef.current?.scrollTo(0, 0);
      requestAnimationFrame(() =>
        document
          .getElementById(`settings-tab-${index}`)
          ?.focus({ preventScroll: true }),
      );
    });
  }
  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = settingsTabs.length;
    const target = {
      Home: 0,
      End: count - 1,
      ArrowRight: (index + 1) % count,
      ArrowLeft: (index + count - 1) % count,
    }[event.key];
    if (target === undefined || event.altKey || event.ctrlKey || event.metaKey)
      return;
    event.preventDefault();
    select(target);
  }
  return (
    <>
      <header className="page-header settings-header">
        <h1>设置</h1>
        {!blocked && (
          <div className="settings-tabs" role="tablist" aria-label="设置分类">
            {settingsTabs.map((t, index) => {
              const Icon = tabIcons[t];
              return (
                <button
                  role="tab"
                  id={`settings-tab-${index}`}
                  aria-controls="settings-panel"
                  tabIndex={t === tab ? 0 : -1}
                  onKeyDown={(e) => move(e, index)}
                  aria-selected={t === tab}
                  key={t}
                  onClick={() => select(index)}
                >
                  <Icon size={18} aria-hidden="true" />
                  {t}
                </button>
              );
            })}
          </div>
        )}
      </header>
      {blocked ? (
        <LibraryNotice failure="LIBRARY_CHANGED" reload={refreshSettings} />
      ) : (
        <>
          <section
            id="settings-panel"
            className="settings-body"
            role="tabpanel"
            aria-labelledby={`settings-tab-${settingsTabs.indexOf(tab)}`}
          >
            {preferencesIssue && (
              <div className="settings-alert" role="alert">
                <p>{preferencesIssue}</p>
                <button onClick={refreshPreferences}>重新读取设置</button>
              </div>
            )}
            {tab === "Codex连接" ? (
              <ConnectionPanel {...context} />
            ) : tab === "资料与备份" ? (
              <LibrarySettings {...context} />
            ) : (
              <ReadingSettings {...context} />
            )}
          </section>
          <footer className="settings-footer">
            <span>进境台 · {__APP_VERSION__}</span>
            <button
              disabled={!!settingsBusy}
              onClick={() => performSettingsAction("guide")}
            >
              使用说明
            </button>
            <button
              disabled={!!settingsBusy}
              onClick={() => performSettingsAction("licenses")}
            >
              开源许可
            </button>
          </footer>
        </>
      )}
    </>
  );
}
