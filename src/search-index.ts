import type { Store } from "./model.ts";
import { matchSpans, searchTokens } from "./text-match.ts";
import { historicalRecordIds, isReadableRecord, workingDay } from "./model.ts";
export type SearchKind =
  "record" | "note" | "plan" | "project" | "continuation" | "review" | "thread";
export type SearchQuery = {
  text: string;
  project?: string;
  start?: string;
  end?: string;
  type?: SearchKind | "all" | "";
  evidence?: boolean;
  historical?: boolean;
};
export type SearchResult = {
  kind: SearchKind;
  id: string;
  project: string;
  date: string;
  title: string;
  snippet: string;
  historical?: boolean;
  matchedFields?: string[];
  recordId?: string;
  period?: "周" | "月" | "年";
  start?: string;
};
export type SearchDocument = SearchResult & {
  fields: { label: string; text: string }[];
  text: string;
  evidence: string;
  historical: boolean;
};
export const SEARCH_PAGE_SIZE = 50;
/** Only a keyword or a positive scope starts a search. Visibility options
 * never expose the entire library by themselves. */
export function hasSearchCriteria(query: SearchQuery) {
  return !!(
    query.text.trim() ||
    query.project ||
    query.start ||
    query.end ||
    (query.type && query.type !== "all")
  );
}
export type SearchPage = {
  results: SearchResult[];
  total: number;
  page: number;
  recordIds: string[];
};
export const searchKinds: Record<SearchKind, string> = {
  record: "记录",
  note: "心得与下一步",
  plan: "手写规划",
  project: "项目说明",
  continuation: "项目下一步",
  review: "周期回望",
  thread: "记录分组",
};
function savedDay(time?: string): string {
  const timestamp = time ? Date.parse(time) : NaN;
  return Number.isFinite(timestamp) ? workingDay(timestamp) : "";
}
export function buildSearchIndex(store: Store): SearchDocument[] {
  const documents: SearchDocument[] = [];
  const displaced = historicalRecordIds(store);
  const add = (
    result: Omit<SearchResult, "snippet">,
    content: string | SearchDocument["fields"],
    evidence = "",
    historical = false,
  ) => {
    const fields =
      typeof content === "string"
        ? [{ label: searchKinds[result.kind], text: content }]
        : content;
    const text = fields
      .map((f) => f.text)
      .filter(Boolean)
      .join("\n");
    documents.push({
      ...result,
      snippet: "",
      text: text.toLocaleLowerCase(),
      evidence,
      historical,
      fields,
    });
  };
  for (const r of store.records) {
    if (!isReadableRecord(r)) continue;
    add(
      {
        kind: "record",
        id: r.id,
        recordId: r.id,
        project: r.project,
        date: r.date,
        title: r.title,
      },
      [
        { label: "标题", text: r.title },
        { label: "摘要", text: r.summary || "" },
        { label: "变化", text: r.change },
        { label: "下一步", text: r.next || "" },
      ],
      r.evidence || "",
      displaced.has(r.id),
    );
  }
  for (const [date, n] of Object.entries(store.notes)) {
    if (!n.lesson?.trim() && !n.tomorrow?.trim()) continue;
    add(
      {
        kind: "note",
        id: date,
        project: "",
        date,
        title: date + " 心得与下一步",
      },
      [
        { label: "心得", text: n.lesson || "" },
        { label: "下一步", text: n.tomorrow || "" },
      ],
    );
  }
  for (const [date, text] of Object.entries(store.plans || {})) {
    if (!text.trim()) continue;
    add(
      { kind: "plan", id: date, project: "", date, title: date + " 规划" },
      text,
    );
  }
  for (const p of store.projects) {
    add(
      {
        kind: "project",
        id: p.id,
        project: p.id,
        date: savedDay(p.overviewEditedAt),
        title: p.name,
      },
      [
        { label: "标题", text: p.name },
        { label: "主题", text: p.subject || "" },
        { label: "项目说明", text: p.status || "" },
      ],
    );
    const continuation = store.continuations?.[p.id];
    const text = continuation?.text ?? p.next;
    if (text)
      add(
        {
          kind: "continuation",
          id: p.id,
          project: p.id,
          date: savedDay(
            continuation ? continuation.updatedAt : p.overviewEditedAt,
          ),
          title: p.name + " · 项目下一步",
        },
        text,
      );
  }
  for (const [id, r] of Object.entries(store.periodReviews || {}))
    add(
      {
        kind: "review",
        id,
        project: "",
        date: r.start,
        title: r.start + " " + r.period + "回望",
        period: r.period,
        start: r.start,
      },
      r.text,
    );
  for (const t of Object.values(store.threads || {}))
    add(
      {
        kind: "thread",
        id: t.id,
        project: t.project,
        date: savedDay(t.updatedAt),
        title: t.title,
      },
      [
        { label: "标题", text: t.title },
        { label: "分组说明", text: t.description || "" },
      ],
    );
  return documents.sort(
    (a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title),
  );
}
function matchDocuments(
  documents: SearchDocument[],
  query: SearchQuery,
  tokens: string[],
) {
  if (!hasSearchCriteria(query)) return [];
  return documents.filter((doc) => {
    if (
      (!query.historical && doc.historical) ||
      (query.project && doc.project !== query.project) ||
      (query.type && query.type !== "all" && doc.kind !== query.type) ||
      ((query.start || query.end) && !doc.date) ||
      (query.start && doc.date < query.start) ||
      (query.end && doc.date > query.end)
    )
      return false;
    let evidence: string | undefined;
    return tokens.every(
      (token) =>
        doc.text.includes(token) ||
        (query.evidence &&
          (evidence ??= doc.evidence.toLocaleLowerCase()).includes(token)),
    );
  });
}
function describeMatch(
  doc: SearchDocument,
  query: SearchQuery,
  tokens: string[],
): SearchResult {
  const fields = doc.fields;
  const searchedFields =
    query.evidence && doc.evidence
      ? [...fields, { label: "已保存依据", text: doc.evidence }]
      : fields;
  const contexts: string[] = [];
  const matchedFields: string[] = [];
  if (!tokens.length) {
    const body = fields.find((f) => f.label !== "标题" && f.text.trim());
    if (body) {
      const text = body.text.trim();
      // Only build short previews on the visible page. Do not split a pair.
      const length = /[\uDC00-\uDFFF]/.test(text.charAt(84)) ? 85 : 84;
      contexts.push(
        body.label +
          "：" +
          text.slice(0, length).replace(/\s+/g, " ") +
          (text.length > length ? "…" : ""),
      );
    }
  } else {
    for (const field of searchedFields) {
      const windows = matchSpans(field.text, tokens, "snippet");
      if (!windows.length) continue;
      matchedFields.push(field.label);
      // The renderer highlights the full title above its context.
      if (field.label === "标题") continue;
      contexts.push(
        field.label +
          "：" +
          windows
            .map(
              (window) =>
                (window.start ? "…" : "") +
                field.text
                  .slice(window.start, window.end)
                  .replace(/\n/g, " · ") +
                (window.end < field.text.length ? "…" : ""),
            )
            .join(" … "),
      );
    }
  }
  const {
    text: ignoredText,
    evidence: ignoredEvidence,
    fields: ignoredFields,
    ...result
  } = doc;
  return {
    ...result,
    historical: doc.historical,
    matchedFields,
    snippet: contexts.join(" ｜ "),
  };
}
export function searchDocuments(
  documents: SearchDocument[],
  query: SearchQuery,
) {
  const tokens = searchTokens(query.text);
  return matchDocuments(documents, query, tokens).map((doc) =>
    describeMatch(doc, query, tokens),
  );
}
/** One immutable query per result set. Paging only formats visible snippets. */
export function prepareSearch(documents: SearchDocument[], query: SearchQuery) {
  const tokens = searchTokens(query.text);
  const matches = matchDocuments(documents, query, tokens);
  const recordIds = matches
    .filter((d) => d.kind === "record")
    .map((d) => d.recordId || d.id);
  return (requested: number, anchor = ""): SearchPage => {
    const position = anchor
      ? matches.findIndex((d) => `${d.kind}:${d.id}` === anchor)
      : -1;
    const page =
      position >= 0
        ? Math.floor(position / SEARCH_PAGE_SIZE)
        : Math.max(
            0,
            Math.min(
              requested,
              Math.ceil(matches.length / SEARCH_PAGE_SIZE) - 1,
            ),
          );
    const start = page * SEARCH_PAGE_SIZE;
    return {
      page,
      total: matches.length,
      results: matches
        .slice(start, start + SEARCH_PAGE_SIZE)
        .map((doc) => describeMatch(doc, query, tokens)),
      recordIds,
    };
  };
}
export function searchPage(
  documents: SearchDocument[],
  query: SearchQuery,
  requested: number,
  anchor = "",
): SearchPage {
  return prepareSearch(documents, query)(requested, anchor);
}
