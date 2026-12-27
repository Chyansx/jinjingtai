import {
  recordCorrections,
  isReadableRecord,
  type WorkContext,
  type RecordItem,
  type Store,
  type WorkGroup,
} from "./model.ts";

/** Hidden corrections still invalidate a conclusion. Only readable authors may become links. */
export function workProgress(
  store: Store,
  group: WorkGroup,
  context?: WorkContext,
) {
  const readable = new Map<string, RecordItem>();
  let corrected = 0;
  for (const record of group.records) {
    const authors = recordCorrections(store, record, context);
    if (!authors.length) continue;
    corrected++;
    for (const author of authors) {
      if (isReadableRecord(author)) readable.set(author.id, author);
    }
  }
  return {
    corrections: [...readable.values()],
    hasCorrections: corrected > 0,
    historical: corrected === group.records.length && corrected > 0,
  };
}
