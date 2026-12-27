const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const S = require("./store.cjs");
const running = new Map();
const Input = require("./organizer-input.cjs");
const Prompt = require("./organizer-prompt.cjs");
const Reader = require("./material-reader.cjs");
const WorkspacePath = require("./workspace-path.cjs");
const OrganizerErrors = require("./organizer-errors.cjs");
const { validMetadata } = require("./metadata-schema.cjs");
const JobState = require("./job-state.cjs");
const { jobHistory } = require("./job-view.cjs");
function allowedActivity(item) {
  return (
    !item?.type ||
    ["agent_message", "reasoning", "error"].includes(item.type) ||
    (item.type === "mcp_tool_call" &&
      item.server === "jinjingtai_materials" &&
      item.tool === "read_material")
  );
}
const toml = (v) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? "{" +
      Object.entries(v)
        .map(([k, x]) => JSON.stringify(k) + " = " + toml(x))
        .join(", ") +
      "}"
    : JSON.stringify(v);
const labels = {
  verified: "已验证成果",
  implementation: "未验证实现",
  attempt: "尝试",
  finding: "发现",
  decision: "决策",
  blocker: "阻塞",
  proposal: "未采纳建议",
};
function candidates(snapshot, date, selected) {
  const { personal, excluded, hidden, stages, isBound } = snapshot;
  if (personal.authorityIssues?.length)
    throw Error("PERSONAL_RECORDS_ISOLATED");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error("INVALID_DATE");
  S.requireHealthy("stages", "excluded", "visibility", "bindings");
  const ids = selected && new Set(selected);
  return stages
    .filter(
      (s) =>
        s.date === date &&
        (!ids || ids.has(s.id)) &&
        isBound(s) &&
        s.outcome === "change" &&
        !excluded.has(s.id) &&
        s.items.some((i, n) => !hidden.has(s.id + ":" + n)),
    )
    .sort((a, b) => a.at.localeCompare(b.at));
}
function preview(date, expectedLibraryId) {
  const snapshot = S.captureSnapshot();
  return previewMaterials(snapshot, date, expectedLibraryId);
}
// Only the window process retains these signatures. A stage may have some
// hidden items, so checking just its ID could silently add or drop material.
function stageSignature(stage, hidden) {
  return S.hash([
    stage,
    stage.items.map((_, n) => hidden.has(stage.id + ":" + n)),
  ]);
}
function recoverySignature(turn) {
  return S.hash([turn.cwd, turn.at, turn.completed]);
}
function previewSignatures(snapshot, materials, turns) {
  const wanted = new Set(materials.map((m) => m.id));
  const signatures = new Map();
  for (const stage of snapshot.stages)
    if (wanted.has(stage.id))
      signatures.set(stage.id, stageSignature(stage, snapshot.hidden));
  for (const turn of turns) {
    const id = "recovery:" + turn.session + ":" + turn.turn;
    if (wanted.has(id)) signatures.set(id, recoverySignature(turn));
  }
  return { revision: snapshot.personal.revision, signatures };
}
// The dialog and its warnings must describe the same scan. This read-only
// path never starts the organizer or imports an old browser profile.
function previewDay(date, libraryId, revision) {
  const snapshot = S.captureSnapshot();
  if (!libraryId || snapshot.personal.libraryId !== libraryId)
    throw Error("LIBRARY_CHANGED");
  const scanned = require("./source.cjs").turns();
  const status = S.status(snapshot, scanned);
  if (
    !status.libraryHealth.available ||
    status.libraryHealth.libraryId !== libraryId
  )
    throw Error(status.libraryHealth.error || "LIBRARY_CHANGED");
  const running = status.jobs.some(
    (job) => job.date === date && job.state === "running",
  );
  const materials = running
    ? []
    : previewMaterials(snapshot, date, libraryId, scanned)
        .map((stage) => ({
          ...stage,
          items: stage.items.filter((item) => !item.protected),
        }))
        .filter((stage) => stage.items.length);
  S.assertSelection(libraryId);
  return {
    status,
    materials,
    scope: previewSignatures(snapshot, materials, scanned),
    running,
    personal:
      snapshot.personal.revision === revision ? null : snapshot.personal,
  };
}
function previewMaterials(snapshot, date, expectedLibraryId, scanned) {
  const { personal: p, stages, hidden } = snapshot;
  if (expectedLibraryId !== undefined && p.libraryId !== expectedLibraryId)
    throw Error("LIBRARY_CHANGED");
  const selected = candidates(snapshot, date);
  const projectOf = require("./preferences.cjs").createProjectResolver(
    p.store.projects,
    snapshot.target,
  );
  const used = new Set(),
    protectedIds = new Set(),
    groupable = new Set();
  for (const r of p.store.records) {
    const target =
      r.removed || r.manual || r.humanEdited ? protectedIds : groupable;
    for (const id of r.sourceIds || []) {
      used.add(id);
      target.add(id);
    }
  }
  const out = selected.map((s) => ({
    id: s.id,
    cwd: s.source.cwd,
    project: projectOf(s.source.cwd),
    at: s.at,
    items: s.items
      .map((i, n) => ({
        id: s.id + ":" + n,
        title: i.title,
        kind: i.kind,
        used: used.has(s.id + ":" + n),
        protected: protectedIds.has(s.id + ":" + n),
        groupOnly: groupable.has(s.id + ":" + n),
      }))
      .filter((i) => !hidden.has(i.id)),
  }));
  const recorded = new Set(
    stages.map((s) => JSON.stringify([s.source.session, s.source.turn])),
  );
  for (const t of scanned ?? require("./source.cjs").turns()) {
    const id = "recovery:" + t.session + ":" + t.turn;
    if (
      S.day(t.at) === date &&
      t.completed &&
      !recorded.has(JSON.stringify([t.session, t.turn])) &&
      !used.has(id)
    )
      out.push({
        id,
        cwd: t.cwd,
        project: projectOf(t.cwd),
        at: t.at,
        recovery: true,
        items: [
          {
            id,
            title: "漏记/中断：仅补整理必要测试与产物片段",
            kind: "待核准",
            used: false,
          },
        ],
      });
  }
  return out;
}
function resultSchema(
  overviewOnly = false,
  projects = 0,
  workMode = false,
  allowedSources = [],
) {
  const source = {
    type: "string",
    ...(allowedSources.length ? { enum: allowedSources } : {}),
  };
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      highlights: {
        type: "array",
        maxItems: 3,
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            text: { type: "string" },
            sources: { type: "array", items: source },
          },
          required: ["text", "sources"],
        },
      },
      entries: {
        type: "array",
        ...(overviewOnly
          ? { maxItems: 0 }
          : projects
            ? { maxItems: workMode ? 160 : projects * 3 }
            : {}),
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            ...(workMode
              ? {
                  work: {
                    type: "object",
                    additionalProperties: false,
                    properties: {
                      title: { type: "string" },
                      summary: { type: "string" },
                    },
                    required: ["title", "summary"],
                  },
                }
              : {}),
            title: { type: "string" },
            summary: { type: "string" },
            next: { type: "string" },
            sources: { type: "array", items: source },
          },
          required: workMode
            ? ["work", "title", "summary", "next", "sources"]
            : ["title", "summary", "next", "sources"],
        },
      },
      unprocessed: { type: "array", items: source },
    },
    required: ["highlights", "entries", "unprocessed"],
  };
}
function workKey(workspace, title) {
  return JSON.stringify([workspace || "", title]);
}
// Work titles are unique only inside the workspace of this frozen job.
// Keep the directory and saved work assignments on the same source groups.
function indexJob(job) {
  const materials = new Map((job.materials || []).map((m) => [m.id, m]));
  const groups = new Map();
  const workBySource = new Map();
  const entryBySource = new Map();
  for (const entry of job.result?.entries || []) {
    for (const id of entry.sources) entryBySource.set(id, entry);
    if (!entry.work) continue;
    const workspace = materials.get(entry.sources[0])?.workspace;
    const key = workKey(workspace, entry.work.title);
    const group = groups.get(key) || { ...entry.work, sources: [] };
    groups.set(key, group);
    for (const id of entry.sources) {
      group.sources.push(id);
      workBySource.set(id, group);
    }
  }
  return { materials, groups, workBySource, entryBySource };
}
function start(date, selected, options = {}) {
  return S.withLock(() => startLocked(date, selected, options));
}
function startLocked(date, selected, options) {
  const snapshot = S.captureSnapshot();
  const p = snapshot.personal;
  if (options.expectedLibraryId && p.libraryId !== options.expectedLibraryId)
    throw Error("LIBRARY_CHANGED");
  const overviewOnly = options?.overviewOnly === true;
  const dailySummary = options?.dailySummary === true && !overviewOnly;
  const materials = candidates(snapshot, date, selected);
  const recoveryIds = overviewOnly
    ? []
    : (selected || []).filter((id) => id.startsWith("recovery:"));
  const turns = new Map();
  if (recoveryIds.length) {
    const requested = new Set(recoveryIds);
    for (const t of require("./source.cjs").turns()) {
      const id = "recovery:" + t.session + ":" + t.turn;
      if (requested.has(id)) turns.set(id, t);
    }
  }
  if (options.preview) {
    const { revision, signatures } = options.preview;
    if (
      p.revision !== revision ||
      !selected?.length ||
      new Set(selected).size !== selected.length ||
      materials.length + turns.size !== selected.length ||
      materials.some(
        (stage) =>
          signatures.get(stage.id) !== stageSignature(stage, snapshot.hidden),
      ) ||
      [...turns].some(
        ([id, t]) => signatures.get(id) !== recoverySignature(t),
      ) ||
      (turns.size &&
        snapshot.stages.some((s) =>
          turns.has("recovery:" + s.source.session + ":" + s.source.turn),
        ))
    )
      throw Error("ORGANIZATION_SCOPE_CHANGED");
  }
  const used = new Set(p.store.records.flatMap((r) => r.sourceIds || []));
  const removed = new Set(
    p.store.records
      .filter(
        (r) =>
          r.removed ||
          (overviewOnly && r.humanEdited) ||
          (dailySummary && (r.manual || r.humanEdited)),
      )
      .flatMap((r) => r.sourceIds || []),
  );
  for (const id of snapshot.hidden) removed.add(id);
  // Memory is derived from machine-produced job results only. Never read a
  // record's editable title/body (including previously human-edited text).
  const directory = {};
  const jobs = S.list("jobs");
  const previousJobs = new Map(
    jobs.filter((j) => j.state === "complete").map((j) => [j.id, j]),
  );
  const applied = [...previousJobs.values()].filter(
    (j) => j.applied && j.date === date,
  );
  const indexes = new Map();
  const indexOf = (job) => {
    if (!indexes.has(job.id)) indexes.set(job.id, indexJob(job));
    return indexes.get(job.id);
  };
  const unitOf = (r) => {
    const assignment = p.store.workAssignments?.[r.id];
    const first = r.sourceIds[0];
    const entryOf = (job) => {
      const { entryBySource } = indexOf(job);
      const entry = entryBySource.get(first);
      return entry && r.sourceIds.every((id) => entryBySource.get(id) === entry)
        ? entry
        : null;
    };
    const job =
      previousJobs.get(assignment?.job || r.organizeJob) ||
      applied.findLast(entryOf);
    const entry = job && entryOf(job);
    const work = entry?.work;
    if (!work) return r.id;
    const { workBySource, materials } = indexOf(job);
    const group = workBySource.get(first);
    // Keep existing task fingerprints stable. Two workspace aliases may share
    // one project and a title, but cannot share a frozen directory entry.
    const key = [job.id, r.project, work.title];
    let unit = S.hash(key);
    if (directory[unit] && directory[unit].sourceIds !== group.sources)
      unit = S.hash([...key, materials.get(first)?.workspace || ""]);
    if (!directory[unit]) {
      directory[unit] = {
        title: work.title,
        summary: work.summary,
        sourceIds: group.sources,
      };
    }
    return unit;
  };
  // A record may have been moved to another date. Match by selected source,
  // never by editable record date, and resolve the original job only once.
  const selectedSources = new Set(
    materials.flatMap((s) => s.items.map((_, index) => s.id + ":" + index)),
  );
  const groupingUnits = new Map();
  for (const r of p.store.records) {
    if (
      r.manual ||
      r.humanEdited ||
      r.removed ||
      r.supersededDraftBy ||
      !r.sourceIds?.some((id) => selectedSources.has(id))
    )
      continue;
    const unit = unitOf(r);
    for (const id of r.sourceIds) groupingUnits.set(id, unit);
  }
  const groupingIds = new Set(groupingUnits.keys());
  // The model projection is built solely from captured stages. Human text never enters it.
  const collected = Input.collectStages(materials, {
    dailySummary,
    groupingIds,
    groupingUnits,
  });
  const items = collected.items.filter(
    (i) =>
      !removed.has(i.id) && (overviewOnly || dailySummary || !used.has(i.id)),
  );
  for (const id of recoveryIds)
    if (!used.has(id)) {
      const [, session, turn] = id.split(":");
      const actual = turns.get(id);
      if (!actual?.completed || S.day(actual.at) !== date)
        throw Error("RECOVERY_DATE_MISMATCH");
      const material = require("./source.cjs").recoverTurn(session, turn);
      items.push({ ...material, sourceAt: actual.at });
    }
  if (options.groupExistingOnly === true) {
    for (let n = items.length - 1; n >= 0; n--)
      if (!items[n].groupOnly) items.splice(n, 1);
  }
  if (!items.length) return { skipped: true, date, reason: "NO_NEW_MATERIAL" };
  const allowedDirectoryIds = new Set(items.map((i) => i.id));
  if (
    dailySummary &&
    items.every((i) => used.has(i.id)) &&
    !p.store.records.some(
      (r) =>
        !r.supersededDraftBy &&
        !r.manual &&
        !r.humanEdited &&
        !r.removed &&
        !r.work &&
        !p.store.workAssignments?.[r.id] &&
        r.sourceIds?.some((id) => allowedDirectoryIds.has(id)),
    )
  )
    return { skipped: true, date, reason: "NO_NEW_MATERIAL" };
  for (const [unit, previous] of Object.entries(directory))
    if (!previous.sourceIds.every((id) => allowedDirectoryIds.has(id)))
      delete directory[unit];
  const input = Input.project(items, {
    aliases: true,
    compact: true,
    onDemand: true,
    directory,
  });
  Input.check(input);
  const evidenceRefs = new Set(items.flatMap((i) => i.evidenceRefs || []));
  const evidenceCatalog = Object.fromEntries(
    Object.entries(collected.evidenceCatalog).filter(([id]) =>
      evidenceRefs.has(id),
    ),
  );
  const fingerprint = S.hash([
    "short-stage-v5-directory",
    dailySummary ? "daily-work-v3" : "meaningful-progress-v5-compact",
    overviewOnly,
    date,
    items,
  ]);
  const active = jobs.find(
    (j) =>
      j.fingerprint === fingerprint &&
      ["running", "complete"].includes(j.state),
  );
  // Invalid historical jobs stay quarantined by store.list and are reported in
  // status. They cannot be applied, but do not contaminate a new frozen scope.
  if (active) return { id: active.id, date, duplicate: true };
  const organizer = require("./organizer-settings.cjs").resolve(
    require("./preferences.cjs").load(),
  );
  // Windows sandbox denies directory traversal through a denied ancestor.
  // Keep the permitted job outside HOME/library, both of which remain denied.
  const id = crypto.randomUUID(),
    dir = path.join(S.ORGANIZER_ROOT, id);
  fs.mkdirSync(dir, { recursive: true });
  const job = {
    id,
    date,
    fingerprint,
    policy: dailySummary ? "daily-work-v3" : "daily-compact-v1",
    mode: overviewOnly ? "overview" : "drafts",
    state: "running",
    startedAt: new Date().toISOString(),
    materials: items,
    evidenceCatalog,
    inputVersion: "short-stage-v5-directory",
    sourceAliases: input.sourceAliases,
    projectAliases: input.projectAliases,
    groupAliases: input.groupAliases,
    historicalAliases: input.historicalAliases,
    inputStats: {
      ...input.stats,
      localSnapshotChars: JSON.stringify(evidenceCatalog).length,
    },
    unprocessed: [],
    processStarts: 1,
    ownerPid: process.pid,
    model: organizer.organizerModel,
    reasoningEffort: organizer.organizerEffort,
    modelRequests: null,
    transportRetries: "not observable",
    retries: 0,
  };
  const actualPrompt = Prompt.build(date, input, {
    overviewOnly,
    dailySummary,
  });
  job.requestChars = actualPrompt.length;
  job.requestText = actualPrompt;
  job.directory =
    input.payload?.projects?.flatMap((p) =>
      (p.directory || []).map((d) => ({ ...d, project: p.id })),
    ) || [];
  const jobFile = path.join(S.library(), "jobs", id + ".json");
  S.atomic(
    path.join(dir, "schema.json"),
    resultSchema(
      overviewOnly,
      new Set(items.map((i) => i.workspace || "")).size,
      dailySummary,
      input.materials.map((i) => i.id),
    ),
  );
  S.atomic(jobFile, job);
  const c = S.config();
  fs.copyFileSync(
    path.join(__dirname, "material-reader.cjs"),
    path.join(dir, "reader.cjs"),
  );
  S.atomic(
    path.join(dir, "capsule.json"),
    Reader.capsule(items, input, evidenceCatalog, Date.now() + 240000),
  );
  // Only the frozen selection reader; no shell/image/browser/subagents or project instructions.
  // Existing Codex login is used in place; no credential file is read or exported by this app.
  const overrides = {
    "features.plugins": false,
    "features.remote_plugin": false,
    "features.workspace_dependencies": false,
    "features.tool_suggest": false,
    "features.unbounded_connection_retries": false,
    "features.hooks": false,
    "features.apps": false,
    "features.shell_tool": false,
    "features.code_mode": false,
    "features.code_mode_host": true,
    "features.browser_use": false,
    "features.computer_use": false,
    "features.image_generation": false,
    "features.view_image": false,
    "features.multi_agent": false,
    "features.memories": false,
    "features.skill_search": false,
    "features.sleep_tool": false,
    project_doc_max_bytes: 0,
    web_search: "disabled",
    model_provider: "openai",
    model: organizer.organizerModel,
    model_reasoning_effort: organizer.organizerEffort,
  };
  overrides["mcp_servers.jinjingtai_materials"] = {
    command: c.runtimeNode,
    args: [path.join(dir, "reader.cjs"), path.join(dir, "capsule.json")],
    enabled_tools: ["read_material"],
    startup_timeout_sec: 10,
    tool_timeout_sec: 10,
  };
  overrides["skills.include_instructions"] = false;
  overrides["skills.bundled.enabled"] = false;
  overrides["cloud.skills.enabled"] = false;
  overrides.default_permissions = "jinjingtai-organizer";
  overrides["permissions.jinjingtai-organizer.filesystem"] = {
    ":root": "read",
    ":minimal": "read",
    [S.HOME]: "deny",
    [S.library()]: "deny",
    ...(c.codexHome ? { [c.codexHome]: "deny" } : {}),
    ...Object.fromEntries(
      [
        ...c.roots,
        ...(c.legacyDataRoots || []),
        ...materials.map((s) => s.source.cwd),
        ...items.map((i) => i.workspace).filter(Boolean),
      ].map((r) => [WorkspacePath.absolute(r), "deny"]),
    ),
    [dir]: "read",
  };
  overrides["permissions.jinjingtai-organizer.network.enabled"] = false;
  const args = [
    "--no-daemon",
    "exec",
    "--ignore-user-config",
    "--ignore-rules",
    "--ephemeral",
    "--skip-git-repo-check",
    "-C",
    dir,
    "--json",
    "--output-schema",
    path.join(dir, "schema.json"),
    "-o",
    path.join(dir, "result.json"),
  ];
  for (const [k, v] of Object.entries(overrides))
    args.push("-c", k + "=" + toml(v));
  args.push("-");
  const child = spawn(require("./connection.cjs").resolveCodex(c.codex), args, {
    windowsHide: true,
    env: {
      ...process.env,
      CODEX_HOME: c.codexHome || require("./connection.cjs").codexHome(),
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  running.set(id, child);
  if (child.pid) {
    job.pid = child.pid;
    S.atomic(jobFile, job);
    if (c.runtimeNode) {
      const watchdog = spawn(
        c.runtimeNode,
        [path.join(__dirname, "watchdog.cjs"), jobFile, String(child.pid)],
        { windowsHide: true, detached: true, stdio: "ignore" },
      );
      watchdog.on("error", () => {});
      watchdog.unref();
    }
  }
  child.stdin.on("error", () => {});
  child.stdin.end(actualPrompt);
  let output = "",
    stderr = "";
  let cancelled = false;
  let finished = false;
  child.stdout.on("data", (chunk) => {
    output += chunk;
    if (output.length > 2000000) child.kill();
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
    if (stderr.length > 100000) stderr = stderr.slice(-100000);
  });
  const timer = setTimeout(() => {
    cancelled = true;
    child.kill();
  }, 240000);
  async function finish(code, spawnError) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    running.delete(id);
    const current = S.read(jobFile);
    if (current.state !== "running") {
      try {
        fs.unlinkSync(path.join(dir, "capsule.json"));
      } catch {}
      return;
    }
    const events = output
      .trim()
      .split("\n")
      .flatMap((x) => {
        try {
          return [JSON.parse(x)];
        } catch {
          return [];
        }
      });
    const usage =
      events.findLast((e) => e.type === "turn.completed")?.usage || null;
    const readStats = S.read(path.join(dir, "lookup-state.json"), {
      calls: 0,
      chars: 0,
      requests: [],
    });
    const networkRetriesObserved = Math.max(
      0,
      ...[...stderr.matchAll(/retries=(\d+)/g)].map((m) => Number(m[1])),
    );
    const diagnostic = {
      exitCode: code,
      itemTypes: [...new Set(events.map((e) => e.item?.type).filter(Boolean))],
      networkRetriesObserved,
      stderr: stderr
        .slice(-3000)
        .replace(/Bearer\s+\S+|sk-[\w-]+/g, "[redacted]"),
    };
    let rawResult = null;
    try {
      if (spawnError || code !== 0 || cancelled)
        throw Error(
          cancelled ? "TIMEOUT" : OrganizerErrors.classify(spawnError, stderr),
        );
      rawResult = S.read(path.join(dir, "result.json"));
      if (!rawResult) throw Error("NO_RESULT");
      const result = Input.restore(rawResult, input.sourceAliases);
      validateResult(result, items, overviewOnly, true, dailySummary);
      // Any unexpected tool activity invalidates this isolated整理 run.
      if (events.some((e) => !allowedActivity(e.item)))
        throw Error("UNEXPECTED_TOOL_ACTIVITY");
      const calls = events.filter(
        (e) => e.type === "item.completed" && e.item?.type === "mcp_tool_call",
      );
      if (
        calls.length !== readStats.calls ||
        readStats.calls > Reader.LIMITS.calls ||
        readStats.chars > Reader.LIMITS.totalChars
      )
        throw Error("INVALID_READ_AUDIT");
      await JobState.finishEventually(jobFile, {
        state: "complete",
        result,
        rawResult,
        usage,
        readStats,
        diagnostic,
        unprocessed: result.unprocessed,
        completedAt: new Date().toISOString(),
      });
    } catch (e) {
      await JobState.finishEventually(jobFile, {
        state: "failed",
        rawResult,
        usage,
        readStats,
        diagnostic,
        error: /^[A-Z_]+$/.test(e.message) ? e.message : "INVALID_RESULT",
        unprocessed: items.map((i) => i.id),
      });
    }
    // Remove the read capability after the bounded job; immutable materials remain in the local job.
    try {
      fs.unlinkSync(path.join(dir, "capsule.json"));
    } catch {}
  }
  const reportFailure = (e) =>
    S.diagnostic("organizer-receipt-" + id + ".json", {
      id,
      error: /^[A-Z_]+$/.test(e.message)
        ? e.message
        : "JOB_RECEIPT_WRITE_FAILED",
      at: new Date().toISOString(),
    });
  child.once("error", (e) => finish(null, e).catch(reportFailure));
  child.once("close", (code) => finish(code).catch(reportFailure));
  return { id, date };
}
function validateResult(
  result,
  items,
  overviewOnly = false,
  compact = false,
  workMode = false,
) {
  const allowed = new Map(items.map((i) => [i.id, i]));
  if (allowed.size !== items.length) throw Error("INVALID_CITATION");
  const seen = new Set();
  const projectCounts = new Map(),
    works = new Map(),
    unitWorks = new Map();
  if (!Array.isArray(result.entries) || !Array.isArray(result.unprocessed))
    throw Error("INVALID_RESULT");
  if (
    result.highlights !== undefined &&
    (!Array.isArray(result.highlights) || result.highlights.length > 3)
  )
    throw Error("INVALID_HIGHLIGHTS");
  for (const h of result.highlights || []) {
    if (
      typeof h.text !== "string" ||
      !h.text.trim() ||
      !Array.isArray(h.sources) ||
      !h.sources.length ||
      h.sources.some((id) => !allowed.has(id))
    )
      throw Error("INVALID_HIGHLIGHTS");
    // Highlights are an overview, not a typed accomplishment. Mixed source
    // states are allowed here; individual entries retain homogeneous kinds.
    if (overviewOnly)
      for (const id of h.sources) {
        if (seen.has(id)) throw Error("INVALID_CITATION");
        seen.add(id);
      }
  }
  if (overviewOnly && result.entries.length)
    throw Error("OVERVIEW_CHANGED_RECORDS");
  for (const e of result.entries) {
    if (
      typeof e.title !== "string" ||
      !e.title.trim() ||
      typeof e.summary !== "string" ||
      !e.summary.trim() ||
      typeof e.next !== "string" ||
      !Array.isArray(e.sources) ||
      !e.sources.length
    )
      throw Error("INVALID_ENTRY");
    for (const id of e.sources) {
      if (!allowed.has(id) || seen.has(id)) throw Error("INVALID_CITATION");
      seen.add(id);
    }
    const refs = e.sources.map((id) => allowed.get(id));
    const first = refs[0];
    const workspace = first.workspace || "";
    // Prevent verified/unverified/proposed/adopted material being merged into one claimed outcome.
    if (refs.some((item) => item.kind !== first.kind))
      throw Error("MIXED_EVIDENCE_STATUS");
    if (refs.some((item) => (item.workspace || "") !== workspace))
      throw Error("MIXED_PROJECTS");
    let countAsNew = true;
    if (workMode) {
      if (refs.some((item) => !!item.groupOnly !== !!first.groupOnly))
        throw Error("MIXED_GROUPING_MODE");
      if (
        !e.work ||
        typeof e.work.title !== "string" ||
        !e.work.title.trim() ||
        e.work.title.length > 80 ||
        typeof e.work.summary !== "string" ||
        !e.work.summary.trim() ||
        e.work.summary.length > 700
      )
        throw Error("INVALID_WORK");
      const key = workKey(workspace, e.work.title);
      countAsNew = !works.has(key);
      if (!countAsNew && works.get(key) !== e.work.summary)
        throw Error("INCONSISTENT_WORK");
      works.set(key, e.work.summary);
    }
    if (compact && countAsNew) {
      const count = (projectCounts.get(workspace) || 0) + 1;
      projectCounts.set(workspace, count);
      if (count > 3) throw Error("TOO_MANY_DAILY_ENTRIES");
    }
    const siblings = new Set(e.sources);
    if (
      refs.some((item) =>
        item.relations?.some(
          (r) => r.type !== "supplements" && siblings.has(r.target),
        ),
      )
    )
      throw Error("RELATION_MERGE_NOT_ALLOWED");
    if (workMode)
      for (const m of refs) {
        if (!m.groupingUnit) continue;
        const key = workKey(workspace, e.work.title);
        if (
          unitWorks.has(m.groupingUnit) &&
          unitWorks.get(m.groupingUnit) !== key
        )
          throw Error("SPLIT_CONFIRMED_SCOPE");
        unitWorks.set(m.groupingUnit, key);
      }
  }
  for (const id of result.unprocessed) {
    if (!allowed.has(id) || seen.has(id)) throw Error("INVALID_COVERAGE");
    seen.add(id);
  }
  if (seen.size !== allowed.size) throw Error("INCOMPLETE_COVERAGE");
}
function readJob(id, target = S.library()) {
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]+$/.test(id))
    throw Error("LOCAL_METADATA_INVALID");
  const job = S.read(path.join(target, "jobs", id + ".json"));
  if (job && !validMetadata("jobs", job, id + ".json"))
    throw Error("LOCAL_METADATA_INVALID");
  return job;
}
function history(id, expectedLibraryId) {
  const j = readJob(id, S.assertLibrary(expectedLibraryId));
  if (!j) throw Error("JOB_MISSING");
  return jobHistory(j);
}
function apply(id) {
  return S.withLock(() => {
    const { personal: p, hidden, excluded } = S.captureSnapshot();
    if (p.authorityIssues?.length) throw Error("PERSONAL_RECORDS_ISOLATED");
    const j = readJob(id);
    if (!j || j.state !== "complete") throw Error("JOB_NOT_COMPLETE");
    if (j.applied) return { ...p, added: 0, date: j.date };
    const policy = require("./job-policy.cjs").flags(j.policy);
    if (policy.validate)
      validateResult(
        j.result,
        j.materials,
        j.mode === "overview",
        true,
        policy.work,
      );
    if (j.mode === "overview") {
      S.atomic(path.join(S.library(), "jobs", id + ".json"), {
        ...j,
        applied: true,
      });
      return { ...p, added: 0, date: j.date };
    }
    const store = structuredClone(p.store),
      dailySummary = policy.replace;
    const projectOf = require("./preferences.cjs").createProjectResolver(
      store.projects,
    );
    const protectedRecords = store.records.filter(
      (r) => r.removed || r.confirmed || r.manual || r.humanEdited,
    );
    const used = new Set(
      (dailySummary ? protectedRecords : store.records).flatMap(
        (r) => r.sourceIds || [],
      ),
    );
    const activeDrafts = dailySummary
      ? store.records.filter(
          (r) =>
            r.organizeJob !== j.id &&
            !r.supersededDraftBy &&
            !r.removed &&
            !r.confirmed &&
            !r.manual &&
            !r.humanEdited,
        )
      : [];
    S.requireHealthy("stages", "excluded", "visibility", "bindings");
    for (const material of j.materials)
      if (excluded.has(material.id.split(":")[0])) hidden.add(material.id);
    const covered = new Set(
      j.result.entries
        .filter((e) => !e.sources.some((s) => used.has(s) || hidden.has(s)))
        .flatMap((e) => e.sources),
    );
    // A partial selection cannot replace half an existing outcome or duplicate it.
    const partial = new Set(
      activeDrafts
        .filter(
          (r) =>
            r.sourceIds?.some((s) => covered.has(s)) &&
            !r.sourceIds.every((s) => covered.has(s)),
        )
        .flatMap((r) => r.sourceIds),
    );
    const accepted = new Set(),
      skippedSources = new Set();
    // Only original stage IDs, never personal text, determine existing-record grouping.
    const groupedSources = new Set();
    const { materials, groups, workBySource } = indexJob(j);
    const hiddenGroups = new Set(
      [...groups.values()].filter((w) => w.sources.some((s) => hidden.has(s))),
    );
    let grouped = 0;
    if (j.policy === "daily-work-v3") {
      const assignments = { ...store.workAssignments };
      for (const r of store.records) {
        if (
          r.date !== j.date ||
          r.manual ||
          r.humanEdited ||
          r.removed ||
          r.progressHidden ||
          r.supersededDraftBy ||
          !r.sourceIds?.length
        )
          continue;
        const group = workBySource.get(r.sourceIds[0]);
        if (
          !group ||
          hiddenGroups.has(group) ||
          !r.sourceIds.every((s) => workBySource.get(s) === group)
        )
          continue;
        assignments[r.id] = { ...group, job: j.id };
        r.sourceIds.forEach((s) => groupedSources.add(s));
        grouped++;
      }
      store.workAssignments = assignments;
    }
    // Compute completeness before adding new records changes the set of used IDs.
    const incomplete = new Set(hiddenGroups);
    for (const group of groups.values()) {
      if (
        group.sources.some(
          (s) => (used.has(s) && !groupedSources.has(s)) || partial.has(s),
        )
      )
        incomplete.add(group);
    }
    const recordIds = new Set(store.records.map((r) => r.id));
    const projectIds = new Set(store.projects.map((p) => p.id));
    let added = 0;
    for (const entry of j.result.entries) {
      if (
        entry.sources.some(
          (s) => used.has(s) || hidden.has(s) || partial.has(s),
        )
      ) {
        entry.sources
          .filter((s) => !groupedSources.has(s))
          .forEach((s) => skippedSources.add(s));
        continue;
      }
      const group = workBySource.get(entry.sources[0]);
      const workComplete = !incomplete.has(group);
      const refs = entry.sources.map((id) => materials.get(id));
      const sourceLinks = entry.sources
        .map((id) => {
          const [stageId] = id.split(":");
          const stage =
            /^[a-f0-9]{64}$/.test(stageId) &&
            S.read(path.join(S.library(), "stages", stageId + ".json"), null);
          if (stage) return { id: stageId, ...stage.source };
          const material = materials.get(id);
          return material?.coverage
            ? {
                id,
                session: material.coverage.session,
                turn: material.coverage.turn,
              }
            : null;
        })
        .filter(Boolean);
      const cwd = refs[0].workspace,
        info = cwd ? projectOf(cwd) : null,
        project = info?.id || "unassigned";
      if (cwd && !projectIds.has(project)) {
        projectIds.add(project);
        store.projects.push({
          id: project,
          name: info.name,
          workspace: cwd,
          subject: "",
          status: "",
          next: "",
        });
      }
      const recordId =
        "ai-" +
        S.hash([
          ...(dailySummary ? [j.id] : []),
          ...entry.sources.slice().sort(),
        ]);
      if (recordIds.has(recordId)) {
        entry.sources.forEach((s) => accepted.add(s));
        continue;
      }
      recordIds.add(recordId);
      store.records.push({
        id: recordId,
        date: j.date,
        project,
        title: entry.title,
        change: entry.summary,
        next: entry.next,
        kind: labels[refs[0].kind],
        confirmed: false,
        manual: false,
        ...(dailySummary ? { dailySummary: true, organizeJob: j.id } : {}),
        ...(entry.work && (workComplete || j.policy === "daily-work-v3")
          ? {
              work: {
                ...entry.work,
                summary: workComplete ? entry.work.summary : "",
                ...(j.policy === "daily-work-v3"
                  ? { sources: group.sources }
                  : {}),
              },
            }
          : {}),
        sourceIds: entry.sources,
        sourceLinks,
        sourceAt: refs
          .map((r) => r.sourceAt || "")
          .sort()
          .at(-1),
        relations: refs.flatMap((r) => r.relations),
        evidence: refs
          .map(
            (r) =>
              r.id +
              "\n" +
              r.title +
              "\n" +
              r.summary +
              "\n" +
              r.evidence.join("\n"),
          )
          .join("\n\n"),
      });
      entry.sources.forEach((s) => accepted.add(s));
      entry.sources.forEach((s) => used.add(s));
      added++;
    }
    let replaced = 0;
    for (const r of activeDrafts)
      if (r.sourceIds?.length && r.sourceIds.every((s) => accepted.has(s))) {
        r.supersededDraftBy = j.id;
        replaced++;
      }
    // Authority commit precedes job receipt. Reapplying after a crash is idempotent.
    const saved = S.savePersonalLocked(store, p.revision, p.libraryId);
    S.atomic(path.join(S.library(), "jobs", id + ".json"), {
      ...j,
      applied: true,
      added,
      replaced,
      grouped,
      skippedSources: [...skippedSources],
    });
    return { ...saved, added, replaced, grouped, date: j.date };
  });
}
function cancel(id) {
  const j = readJob(id),
    file = path.join(S.library(), "jobs", id + ".json");
  if (!j || j.state !== "running") return;
  JobState.finish(file, {
    state: "cancelled",
    unprocessed: j.materials.map((i) => i.id),
  });
  running.get(id)?.kill();
}
function recover() {
  for (const j of S.list("jobs"))
    if (j.state === "running" && !running.has(j.id)) {
      // Another frontend may still own the task. A watcher handles its timeout.
      const pid = j.ownerPid || j.pid;
      if (Number.isInteger(pid) && pid > 0) {
        try {
          process.kill(pid, 0);
          continue;
        } catch (e) {
          if (e.code !== "ESRCH") continue;
        }
      }
      JobState.finish(path.join(S.library(), "jobs", j.id + ".json"), {
        state: "failed",
        error: "INTERRUPTED",
        unprocessed: j.materials.map((i) => i.id),
      });
    }
}
function shutdown() {
  for (const id of running.keys()) cancel(id);
}
module.exports = {
  history,
  preview,
  previewDay,
  start,
  apply,
  cancel,
  recover,
  validateResult,
  shutdown,
  allowedActivity,
};
