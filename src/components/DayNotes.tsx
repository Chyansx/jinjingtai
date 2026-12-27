import { PencilSimple } from "@phosphor-icons/react";
import { Action } from "./Controls";
import type { DayNote } from "../model";
import type { NoteEdit } from "../personal-commands";

export function DayNotes({
  notes,
  edit,
  onBegin,
  onChange,
  onCancel,
  onSave,
}: {
  notes: DayNote;
  edit: NoteEdit | null;
  onBegin: () => void;
  onChange: (edit: NoteEdit) => void;
  onCancel: () => void;
  onSave: () => boolean;
}) {
  return (
    <section className="review-notes">
      {!edit && (
        <div className="notes-toolbar">
          <button className="text-button" onClick={onBegin}>
            <PencilSimple />
            编辑心得
          </button>
        </div>
      )}
      <div className="day-notes">
        {(["lesson", "tomorrow"] as const)
          .filter((key) => edit || notes[key]?.trim())
          .map((key) => (
            <section key={key}>
              <h3>{key === "lesson" ? "心得" : "下一步"}</h3>
              {edit ? (
                <textarea
                  aria-label={key === "lesson" ? "每日心得" : "每日下一步"}
                  autoFocus={key === "lesson"}
                  value={edit[key]}
                  onChange={(event) =>
                    onChange({ ...edit, [key]: event.target.value })
                  }
                />
              ) : notes[key] ? (
                <p>{notes[key]}</p>
              ) : null}
            </section>
          ))}
      </div>
      {edit && (
        <div className="form-actions">
          <span>Ctrl + Enter 保存</span>
          <button className="text-button" onClick={onCancel}>
            取消
          </button>
          <Action ink onClick={onSave}>
            保存
          </Action>
        </div>
      )}
    </section>
  );
}
