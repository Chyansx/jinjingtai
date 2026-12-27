// Keep on-demand material text and raw CLI responses out of status polling.
// Nothing here changes the stored job, or decides whether it may be applied.
const text = (value) => (typeof value === "string" ? value : undefined);
const count = (value) => Number.isSafeInteger(value) && value >= 0;
const ids = (value) =>
  Array.isArray(value) && value.every((id) => typeof id === "string");

function usage(value) {
  if (!count(value?.input_tokens) || !count(value?.output_tokens)) return null;
  const { input_tokens, output_tokens, cached_input_tokens } = value;
  return {
    input_tokens,
    output_tokens,
    ...(count(cached_input_tokens) && cached_input_tokens <= input_tokens
      ? { cached_input_tokens }
      : {}),
  };
}

function summary(job) {
  return {
    id: job.id,
    date: text(job.date) || "",
    state: job.state,
    error: text(job.error),
    model: text(job.model),
    reasoningEffort: text(job.reasoningEffort),
    startedAt: text(job.startedAt),
    applied: job.applied,
    usage: usage(job.usage),
    unprocessed: ids(job.unprocessed) ? job.unprocessed : undefined,
    skippedSources: ids(job.skippedSources) ? job.skippedSources : undefined,
  };
}

function jobStatus(job) {
  const stats = job.readStats;
  return {
    ...summary(job),
    mode: text(job.mode),
    requestChars: count(job.requestChars) ? job.requestChars : undefined,
    readStats:
      count(stats?.calls) && count(stats?.chars)
        ? { calls: stats.calls, chars: stats.chars }
        : undefined,
    added: count(job.added) ? job.added : job.result?.entries?.length,
    replaced: count(job.replaced) ? job.replaced : undefined,
  };
}

function jobHistory(job) {
  const info = summary(job);
  const materials = job.materials ?? [];
  const directory = job.directory ?? [];
  if (
    !Array.isArray(directory) ||
    !Array.isArray(materials) ||
    (job.requestText != null && typeof job.requestText !== "string") ||
    (job.unprocessed != null && !info.unprocessed) ||
    (job.skippedSources != null && !info.skippedSources) ||
    materials.some(
      (m) =>
        typeof m?.id !== "string" ||
        (m.title != null && typeof m.title !== "string") ||
        (m.summary != null && typeof m.summary !== "string"),
    )
  )
    throw Error("LOCAL_METADATA_INVALID");
  return {
    ...info,
    applied: !!job.applied,
    error: info.error || null,
    unprocessed: info.unprocessed || [],
    skippedSources: info.skippedSources || [],
    requestText: job.requestText ?? null,
    directory,
    sourceAliases: job.sourceAliases ?? {},
    materials: materials.map(({ id, title, summary, groupOnly }) => ({
      id,
      title: title ?? "标题未留存",
      summary: summary ?? "摘要未留存",
      groupOnly: !!groupOnly,
    })),
    readStats: job.readStats ?? null,
    result: job.rawResult ?? job.result ?? null,
  };
}
module.exports = { jobStatus, jobHistory };
