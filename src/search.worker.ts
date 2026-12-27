import { buildSearchIndex, prepareSearch } from "./search-index.ts";
import type { SearchDocument, SearchQuery } from "./search-index.ts";
import type { Store } from "./model.ts";
let documents: SearchDocument[] = [];
let previous = "";
let readPage: ReturnType<typeof prepareSearch> | undefined;
// Each worker serves one immutable store, and is discarded on any store change.
self.onmessage = (
  event: MessageEvent<{
    store?: Store;
    query: SearchQuery;
    requestId: number;
    page: number;
    anchor: string;
  }>,
) => {
  const { store, query, requestId, page, anchor } = event.data;
  if (store) documents = buildSearchIndex(store);
  const key = JSON.stringify(query);
  if (store || !readPage || previous !== key) {
    previous = key;
    readPage = prepareSearch(documents, query);
  }
  self.postMessage({
    requestId,
    result: readPage(page, anchor),
  });
};
