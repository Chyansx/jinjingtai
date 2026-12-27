import { useRef, type ReactNode } from "react";
import {
  ArrowDownRight,
  CheckCircle,
  PauseCircle,
  Plugs,
  WarningCircle,
} from "@phosphor-icons/react";
import type { ConnectionSession } from "../useConnectionSession";
import { Action } from "./Controls";
import type { Status, MaintenanceAction } from "../ipc-contract";
import type { connectionStatus } from "../connection-status";
import {
  connectionErrorMessage,
  sourceHealthMessage,
} from "../workspace-runtime";

export function ConnectionSettings({
  capture,
  status,
  busy,
  action,
  toggleCapture,
  refresh,
  diagnostics,
  inspectionDate,
  session,
  settings,
  advancedSettings,
  organizerNeedsAttention,
  showUnsaved,
}: {
  capture: Status | null;
  status: ReturnType<typeof connectionStatus>;
  busy: string;
  action: (name: MaintenanceAction | "connect") => void;
  toggleCapture: () => void;
  refresh: () => void;
  diagnostics: ReactNode;
  inspectionDate: string | null;
  session: ConnectionSession;
  settings: ReactNode;
  advancedSettings: ReactNode;
  organizerNeedsAttention: boolean;
  showUnsaved: () => void;
}) {
  const config = capture?.config;
  const {
    installed,
    lastStage,
    issues,
    errors,
    recentErrors,
    hasError,
    title,
  } = status;
  const metadataErrors = capture?.metadataHealth?.errors || [];
  const messages = [...new Set(errors.map(connectionErrorMessage))];
  if (hasError && !messages.length)
    messages.push(
      metadataErrors.some((error) => error.folder !== "jobs")
        ? "部分资料文件需要检查，原文件保留。"
        : `${sourceHealthMessage(capture?.sourceHealth?.error)}。已有资料仍可阅读和编辑。`,
    );
  const recentMessages = [
    ...new Set(recentErrors.map((event) => connectionErrorMessage(event.code))),
  ];
  const StateIcon = hasError
    ? WarningCircle
    : installed && config?.paused
      ? PauseCircle
      : installed && lastStage
        ? CheckCircle
        : Plugs;
  const advancedRef = useRef<HTMLDetailsElement>(null);
  const reveal = (selector: string) => {
    const advanced = advancedRef.current;
    if (!advanced) return;
    advanced.open = true;
    const target = advanced.querySelector<HTMLDetailsElement>(selector);
    if (target) target.open = true;
    requestAnimationFrame(() => {
      const summary = target?.querySelector("summary");
      // Reveal the explanation and recovery action, not just the heading.
      summary?.scrollIntoView({ block: "start" });
      summary?.focus({ preventScroll: true });
    });
  };
  const {
    checking,
    environment,
    checkError,
    waiting,
    trustDone,
    copied,
    received,
    checkEnvironment,
    toggleTrust,
    waitForReceipt,
    copyPrompt,
  } = session;
  const wizard = (
    <details
      className="connection-wizard"
      aria-label="首次接入向导"
      open={!lastStage || waiting || undefined}
    >
      <summary>
        {received
          ? "本次连接检查已收到记录"
          : lastStage
            ? "重新验证连接"
            : "完成首次连接"}
      </summary>
      <ol className="connection-steps" aria-label="Codex接入步骤">
        <li data-complete={installed}>
          <strong>保存连接</strong>
          <span>{installed ? "已保存" : "点击“设置连接”"}</span>
        </li>
        <li data-complete={trustDone}>
          <strong>授权并重启 Codex</strong>
          <span>在 Codex 中审阅并信任进境台 Hook</span>
        </li>
        <li data-complete={!!received}>
          <strong>验证接收</strong>
          <span>
            {received ? "本次检查已收到新记录" : "完成一次正常工作并收尾"}
          </span>
        </li>
      </ol>
      <div className="form-actions">
        <button
          disabled={
            checking || !!busy || !!capture?.libraryHealth.needsInitialization
          }
          onClick={checkEnvironment}
        >
          {checking ? "正在检查…" : "检查 Codex 环境"}
        </button>
        {!installed && capture?.libraryHealth.needsInitialization && (
          <button disabled={!!busy} onClick={() => action("library")}>
            选择资料库
          </button>
        )}
      </div>
      {capture?.libraryHealth.needsInitialization && (
        <p>先选择资料库，再检查环境和保存连接。</p>
      )}
      {environment && (
        <p role="status">
          {new Date(environment.checkedAt).toLocaleTimeString("zh-CN")} 检查：{" "}
          {environment.available
            ? `程序可运行${environment.version ? ` · 版本 ${environment.version}` : ""}`
            : "未能运行 Codex，请检查程序安装位置"}{" "}
          ·{" "}
          {environment.login === "signed_in"
            ? "登录状态已确认"
            : environment.login === "signed_out"
              ? "尚未登录，请先在 Codex 登录"
              : "登录状态尚未核实"}
        </p>
      )}
      {checkError && <p role="alert">{checkError}</p>}
      {installed && (
        <>
          <p>
            重启后，请在 Codex 打开新聊天。收到新的工作记录才能验证本次连接。
          </p>
          <button aria-pressed={trustDone} onClick={toggleTrust}>
            {trustDone ? "已确认信任和重启步骤" : "我已完成信任并重启"}
          </button>
          {trustDone && (
            <div className="connection-receipt">
              <p>
                选择“等待新记录”，在授权目录完成一次工作并收尾。没有新增变化也能验证连接。
              </p>
              <div className="form-actions">
                <button onClick={waitForReceipt}>
                  {" "}
                  {waiting ? "重新等待新记录" : "等待新记录"}{" "}
                </button>
                <button onClick={copyPrompt}>
                  {copied ? "已复制收尾提示" : "复制收尾提示"}
                </button>
                {waiting && <button onClick={refresh}>检查新记录</button>}
              </div>
              {waiting && (
                <p role="status">
                  {received
                    ? `已收到新记录 · ${received.outcome === "no_change" ? "本次无新增变化" : "工作记录"} · ${new Date(received.at).toLocaleString("zh-CN")}`
                    : config?.paused
                      ? "采集已暂停，请先恢复采集再完成收尾。"
                      : "等待新记录。尚未收到时，请核对 Codex 授权、工作目录和收尾步骤。"}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </details>
  );
  return (
    <section
      className="connection-settings"
      aria-labelledby="connection-heading"
    >
      <section className="settings-group connection-summary">
        <h2 id="connection-heading" className="visually-hidden">
          连接状态
        </h2>
        <div className="setting-row connection-overview">
          <StateIcon weight="duotone" aria-hidden="true" />
          <div>
            <strong className="connection-state">{title}</strong>
            {!installed && (
              <p>可以直接手写记录。连接后还可以按日整理 Codex 中的工作。</p>
            )}
            {installed && config?.paused && (
              <p>新内容暂停接收，已有记录仍可使用。</p>
            )}
            {installed && lastStage && (
              <p>
                最近收到记录　{new Date(lastStage.at).toLocaleString("zh-CN")}
              </p>
            )}
          </div>
          <Action
            ink={!installed}
            disabled={!!busy}
            onClick={installed ? toggleCapture : () => action("connect")}
          >
            {busy === "connect"
              ? "正在设置…"
              : installed
                ? config?.enabled
                  ? "暂停采集"
                  : "恢复采集"
                : "设置连接"}
          </Action>
        </div>
        {(hasError || recentErrors.length > 0) && (
          <div className="settings-alert" role="alert">
            <div>
              {messages.map((message) => (
                <p key={message}>{message}</p>
              ))}
              {!!recentErrors.length && (
                <p>最近有工作记录接收失败，已保存内容保留。</p>
              )}
            </div>
            <button
              className="text-button"
              onClick={() => reveal(".connection-diagnostics")}
            >
              查看原因
              <ArrowDownRight aria-hidden="true" />
            </button>
          </div>
        )}
        {organizerNeedsAttention && (
          <div className="settings-alert" role="alert">
            <p>有整理结果尚未保存，原内容保留。</p>
            <button
              className="text-button"
              onClick={() => {
                showUnsaved();
                reveal(".organizer-history");
              }}
            >
              查看未保存结果
              <ArrowDownRight aria-hidden="true" />
            </button>
          </div>
        )}
        {!lastStage && wizard}
      </section>
      <section
        className="settings-group common-settings"
        aria-labelledby="common-settings-heading"
      >
        <h2 id="common-settings-heading">常用设置</h2>
        <div className="setting-row">
          <div>
            <strong>采集范围</strong>
            <p>
              {!installed
                ? "保存连接后可调整"
                : config?.scopeMode === "all-workspaces"
                  ? "所有正常工作目录"
                  : `所选工作目录 · ${config?.roots.length || 0}处`}
            </p>
          </div>
          <button
            disabled={!!busy || !installed}
            onClick={() => action("scope")}
          >
            {busy === "scope" ? "正在设置…" : "调整范围"}
          </button>
        </div>
        {settings}
      </section>
      <details
        className="settings-advanced"
        ref={advancedRef}
        open={!!inspectionDate || (!!lastStage && waiting) || undefined}
      >
        <summary>
          高级与诊断<span>整理选项、目录名称、整理历史、连接检查</span>
        </summary>
        {advancedSettings}
        {lastStage && wizard}
        <details className="settings-explanation">
          <summary>采集范围与隐私</summary>
          {installed &&
            config?.scopeMode !== "all-workspaces" &&
            config?.roots.map((root) => (
              <p className="library-path" key={root}>
                {root}
              </p>
            ))}
          <p>
            只接收授权目录的工作记录。资料库、运行目录和内部整理任务不采集；人工正文、回顾和附件不自动发给模型，不补读完整历史聊天。
          </p>
        </details>
        <details
          className="connection-diagnostics"
          open={!!inspectionDate || undefined}
        >
          <summary>
            连接诊断{inspectionDate ? ` · ${inspectionDate}` : ""}
          </summary>
          <div className="setting-row">
            <div>
              {messages.map((message) => (
                <p key={message}>{message}</p>
              ))}
              {!!recentMessages.length && (
                <>
                  <strong>最近接收失败</strong>
                  {recentMessages.map((message) => (
                    <p key={message}>{message}</p>
                  ))}
                </>
              )}
              {!hasError && !recentMessages.length && (
                <p>
                  {issues.length
                    ? "部分工作需要核对，请查看接收情况。"
                    : !installed
                      ? "尚未连接，暂无采集结果。"
                      : !lastStage
                        ? "尚未收到真实工作记录。"
                        : "已收到工作记录，可在下方查看接收详情。"}
                </p>
              )}
            </div>
            <button disabled={!!busy} onClick={refresh}>
              重新检查
            </button>
          </div>
          {metadataErrors.length > 0 && (
            <details>
              <summary>需要处理的文件 · {metadataErrors.length}</summary>
              {metadataErrors.every((e) => e.folder === "jobs") && (
                <p>异常历史整理文件已保留并停用，新的整理仍可使用。</p>
              )}
              <ul>
                {metadataErrors.map((e) => (
                  <li className="library-path" key={`${e.folder}/${e.file}`}>
                    {e.folder}/{e.file}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {diagnostics}
        </details>
        <details className="settings-explanation">
          <summary>连接维护</summary>
          <p>
            重新设置保留资料库、采集范围和暂停状态；撤销只移除进境台接入，已有资料保留。
          </p>
          <div className="form-actions">
            <button
              disabled={!!busy || !installed}
              onClick={() => action("connect")}
            >
              {busy === "connect" ? "正在设置…" : "重新设置连接"}
            </button>
            <button
              disabled={!!busy || !installed}
              onClick={() => action("disconnect")}
            >
              撤销连接
            </button>
          </div>
        </details>
      </details>
    </section>
  );
}
