import { isReadableRecord, type RecordItem, type Store } from "./model.ts";

export function canRestore(record: RecordItem) {
  return (
    !!record.removed && !record.progressHidden && !record.supersededDraftBy
  );
}

export function createPersonalActions({
  read,
  commit,
  notify,
  safely,
}: {
  read: () => Store;
  commit: (store: Store) => boolean;
  notify: (text: string) => void;
  safely: (action: () => void) => void;
}) {
  function restore(matches: (record: RecordItem) => boolean, message: string) {
    const current = read();
    const selected = (record: RecordItem) =>
      canRestore(record) && matches(record);
    if (!current.records.some(selected)) {
      notify("可恢复的记录已改变，请重新核对已移除记录。");
      return false;
    }
    if (
      !commit({
        ...current,
        records: current.records.map((record) =>
          selected(record) ? { ...record, removed: false } : record,
        ),
      })
    )
      return false;
    notify(message);
    return true;
  }
  return {
    remove(record: RecordItem) {
      const current = read();
      // Only remove the exact snapshot that was visible in the reader.
      if (!isReadableRecord(record) || !current.records.includes(record)) {
        notify("当前记录已改变，请重新打开后再移除。");
        return false;
      }
      return commit({
        ...current,
        records: current.records.map((item) =>
          item === record ? { ...item, removed: true } : item,
        ),
      });
    },
    restoreRecord: (id: string) =>
      restore((record) => record.id === id, "记录已恢复。"),
    restoreDay: (date: string) =>
      restore((record) => record.date === date, "本日移除的记录已恢复"),
    toggleProjectArchive(id: string) {
      safely(() => {
        const current = read();
        if (!current.projects.some((project) => project.id === id)) return;
        commit({
          ...current,
          projects: current.projects.map((project) =>
            project.id === id
              ? { ...project, archived: !project.archived }
              : project,
          ),
        });
      });
    },
  };
}
