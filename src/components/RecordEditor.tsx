import type { WorkspaceContext } from "../useWorkspace";
import { useLayoutEffect, useRef } from "react";
import type { RecordItem } from "../model";
import { ProjectPicker } from "./ProjectPicker";
import { connected } from "../workspace-runtime";
export function RecordEditor({
  record: r,
  drawer,
  store,
  today,
  saveDrawer,
  commitPersonal,
  setDrawer,
  changeField,
  attach,
  openAttachment,
  formError,
}: Pick<
  WorkspaceContext,
  | "store"
  | "drawer"
  | "today"
  | "saveDrawer"
  | "commitPersonal"
  | "setDrawer"
  | "changeField"
  | "attach"
  | "openAttachment"
  | "formError"
> & { record: RecordItem }) {
  const focusChange = drawer?.mode === "add" && !!r.title.trim();
  const form = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    if (formError) {
      const field = form.current?.querySelector<HTMLElement>(
        '[aria-invalid="true"]',
      );
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: "nearest" });
    }
  }, [formError]);
  return (
    <form
      ref={form}
      id="record-form"
      noValidate
      aria-describedby={formError ? "record-error" : undefined}
      onSubmit={(e) => {
        e.preventDefault();
        saveDrawer();
      }}
    >
      <label>
        记录标题
        <textarea
          className="title-input"
          aria-invalid={!!formError && !r.title.trim()}
          aria-label="记录标题"
          autoFocus={!focusChange}
          required
          value={r.title}
          onChange={(e) => changeField("title", e.target.value)}
          placeholder="简要描述工作、发现或尝试"
        />
      </label>
      <div className="field-pair">
        <label>
          日期
          <input
            type="date"
            max={today}
            required
            value={r.date}
            aria-invalid={!!formError && (!r.date || r.date > today)}
            onChange={(e) => changeField("date", e.target.value)}
          />
        </label>
        <div className="project-field">
          项目
          <ProjectPicker
            label="记录所属项目"
            projects={store.projects}
            selected={r.project}
            commit={commitPersonal}
            choose={(id) => changeField("project", id)}
          />
        </div>
      </div>
      <label>
        变化或结果（选填）
        <textarea
          autoFocus={focusChange}
          value={r.change}
          onChange={(e) => changeField("change", e.target.value)}
          placeholder="有什么变化或发现？"
        />
      </label>
      <label>
        下一步（选填）
        <textarea
          value={r.next}
          onChange={(e) => changeField("next", e.target.value)}
          placeholder="下次从哪里继续？"
        />
      </label>
      <label>
        类型
        <select
          value={r.kind}
          onChange={(e) => changeField("kind", e.target.value)}
        >
          {[
            "已验证成果",
            "未验证实现",
            "尝试",
            "发现",
            "决策",
            "阻塞",
            "未采纳建议",
            "进展",
            "成果",
            "所得",
          ].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      {connected && (
        <section className="detail-section">
          <h3>本地附件</h3>
          {r.attachments?.map((a, n) => (
            <p key={a.id}>
              <button
                type="button"
                className="text-button"
                onClick={() => openAttachment(a.id)}
              >
                {a.name}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  setDrawer((current) =>
                    current?.record.id === r.id && current.mode !== "view"
                      ? {
                          ...current,
                          record: {
                            ...current.record,
                            attachments: current.record.attachments?.filter(
                              (attachment, i) =>
                                i !== n || attachment.id !== a.id,
                            ),
                          },
                        }
                      : current,
                  )
                }
              >
                移除
              </button>
            </p>
          ))}
          <button type="button" className="text-button" onClick={attach}>
            添加图片或附件
          </button>
        </section>
      )}
      {r.evidence && (
        <p className="form-hint">修改记录不会改变原始依据摘录。</p>
      )}
    </form>
  );
}
