import { useMemo } from "react";
import { availableToRead } from "../record-reading";
import type { WorkspaceContext } from "../useWorkspace";
import { RecordRow } from "./Progress";
import { RecordDisclosure } from "./RecordDisclosure";

export function DraftHistory({
  store,
  workContext,
  openRecord,
  selectedId,
  date,
  projectId,
}: Pick<WorkspaceContext, "store" | "workContext" | "openRecord"> & {
  selectedId?: string;
} & (
    { date: string; projectId?: never } | { date?: never; projectId: string }
  )) {
  const { records, sequence } = useMemo(() => {
    const records = store.records.filter(
      (r) =>
        availableToRead(r, true) &&
        (date !== undefined ? r.date === date : r.project === projectId),
    );
    return { records, sequence: records.map((r) => r.id) };
  }, [store.records, date, projectId]);
  if (!records.length) return null;
  return (
    <RecordDisclosure
      className="remaining-progress draft-history"
      summary={<summary>整理前的原始记录 · {records.length} 条</summary>}
      count={records.length}
      selectedIndex={selectedId ? sequence.indexOf(selectedId) : -1}
    >
      {(shown) => (
        <div className="record-list">
          {records.slice(0, shown).map((r) => (
            <RecordRow
              key={r.id}
              store={store}
              context={workContext}
              record={r}
              withDate
              selectedId={selectedId}
              onOpen={(record) =>
                openRecord(record, sequence, { kind: "originals" })
              }
            />
          ))}
        </div>
      )}
    </RecordDisclosure>
  );
}
