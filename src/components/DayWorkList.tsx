import type { WorkspaceContext } from "../useWorkspace";
import { WorkRow } from "./Progress";
import { RecordDisclosure } from "./RecordDisclosure";

const preview = 2;

export function DayWorkList({
  store,
  workContext,
  openRecord,
  selectedId,
  group: { works },
  sequence,
  calendar = false,
}: Pick<WorkspaceContext, "store" | "workContext" | "openRecord"> & {
  group: WorkspaceContext["readingDay"]["groups"][number];
  sequence: string[];
  selectedId?: string;
  calendar?: boolean;
}) {
  const rows = (start: number, count: number) => (
    <div className="record-list">
      {works.slice(start, start + count).map((work) => (
        <WorkRow
          key={work.id}
          calendar={calendar}
          store={store}
          context={workContext}
          group={work}
          selectedId={selectedId}
          onOpen={(record) => openRecord(record, sequence)}
        />
      ))}
    </div>
  );
  const remaining = works.length - preview;
  const index = selectedId
    ? works.findIndex((work) => work.records.some((r) => r.id === selectedId))
    : -1;
  return (
    <>
      {rows(0, preview)}
      {remaining > 0 && (
        <RecordDisclosure
          className={calendar ? "calendar-other" : "remaining-progress"}
          summary={<summary>其余 {remaining} 件事项</summary>}
          count={remaining}
          selectedIndex={index - preview}
        >
          {(shown) => rows(preview, shown)}
        </RecordDisclosure>
      )}
    </>
  );
}
