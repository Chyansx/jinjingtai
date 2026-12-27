import { useEffect, useRef, useState } from "react";
import type { Store } from "./model";
import {
  hasSearchCriteria,
  type SearchPage,
  type SearchQuery,
} from "./search-index";

export const emptySearch: SearchQuery = {
  text: "",
  project: "",
  start: "",
  end: "",
  type: "",
  evidence: false,
  historical: false,
};

type Response = {
  store: Store;
  result: SearchPage | null;
  error: string;
  anchor: string;
};

/** Keep a single worker for the current immutable library snapshot. */
export function useLocalSearch(
  store: Store,
  open: boolean,
  selection?: string,
) {
  const [query, setQuery] = useState(emptySearch);
  const [requestedPage, setRequestedPage] = useState(0);
  const [response, setResponse] = useState<Response | null>(null);
  const worker = useRef<Worker | null>(null);
  const request = useRef(0);
  const anchor = useRef("");
  const debounce = useRef(false);
  // A reader can browse another page without selecting a record. Resume
  // following when the record changes. Keep the dialog's own anchor intact.
  const [browsingFor, setBrowsingFor] = useState<string>();
  useEffect(() => setBrowsingFor(undefined), [selection]);
  const target = selection
    ? browsingFor === selection
      ? ""
      : `record:${selection}`
    : anchor.current;
  const current =
    response?.store === store &&
    (!target ||
      response.anchor === target ||
      response.error ||
      response.result?.results.some((r) => `${r.kind}:${r.id}` === target))
      ? response
      : null;
  const result = current?.result;
  const error = current?.error;
  const invalidRange = !!(query.start && query.end && query.start > query.end);
  const active = hasSearchCriteria(query);
  const pending = active && !invalidRange && !current;

  useEffect(() => {
    setResponse(null);
    return () => {
      worker.current?.terminate();
      worker.current = null;
      request.current++;
    };
  }, [store]);

  useEffect(() => {
    if ((!open && !selection) || !pending) return;
    const id = ++request.current;
    function fail(failed: Worker | null) {
      if (failed !== worker.current) return;
      failed?.terminate();
      worker.current = null;
      if (id === request.current)
        setResponse({
          store,
          result: null,
          error: "暂时无法搜索本地资料。",
          anchor: target,
        });
    }
    const timer = setTimeout(
      () => {
        try {
          const initial = !worker.current;
          const w = (worker.current ??= new Worker(
            new URL("./search.worker.ts", import.meta.url),
            { type: "module" },
          ));
          w.onerror = () => fail(w);
          w.onmessageerror = () => fail(w);
          w.onmessage = ({
            data,
          }: MessageEvent<{ requestId: number; result: SearchPage }>) => {
            if (data.requestId !== request.current || w !== worker.current)
              return;
            debounce.current = false;
            setRequestedPage(data.result.page);
            setResponse({
              store,
              result: data.result,
              error: "",
              anchor: target,
            });
          };
          w.postMessage({
            store: initial ? store : undefined,
            query,
            page: requestedPage,
            requestId: id,
            anchor: target,
          });
        } catch {
          fail(worker.current);
        }
      },
      debounce.current ? 150 : 0,
    );
    return () => {
      clearTimeout(timer);
      request.current++;
    };
  }, [open, pending, store, query, requestedPage, selection, target]);

  function changePage(page: number) {
    request.current++;
    if (selection) setBrowsingFor(selection);
    else anchor.current = "";
    debounce.current = false;
    setResponse(null);
    setRequestedPage(page);
  }
  function updateQuery(patch: Partial<SearchQuery>) {
    changePage(0);
    debounce.current = patch.text !== undefined && patch.text !== query.text;
    setQuery((q) => ({ ...q, ...patch }));
  }
  return {
    query,
    updateQuery,
    result,
    page: requestedPage,
    changePage,
    anchor,
    error,
    active,
    invalidRange,
    pending,
    retry: () => setResponse(null),
  };
}
