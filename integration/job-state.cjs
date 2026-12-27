const path = require("node:path");
const S = require("./store.cjs");
const { validMetadata } = require("./metadata-schema.cjs");
// Recheck under the same library lock used by apply(). A delayed exit or
// process query must never take action on a completed or cancelled job.
function withRunningJob(file, pid, action) {
  const library = S.canonical(path.dirname(path.dirname(file)));
  if (path.basename(path.dirname(file)) !== "jobs")
    throw Error("INVALID_JOB_PATH");
  return S.withLibraryLock(() => {
    const current = S.read(file, null);
    if (
      !validMetadata("jobs", current, path.basename(file)) ||
      current.state !== "running" ||
      current.applied ||
      (pid !== undefined && current.pid !== pid)
    )
      return false;
    return action(current);
  }, library);
}
function finish(file, patch, pid) {
  return withRunningJob(file, pid, (current) => {
    const next = { ...current, ...patch, applied: false };
    if (!validMetadata("jobs", next, path.basename(file)))
      throw Error("LOCAL_METADATA_INVALID");
    S.atomic(file, next);
    return true;
  });
}
async function finishEventually(file, patch, pid) {
  for (let attempt = 0; ; attempt++) {
    try {
      return finish(file, patch, pid);
    } catch (e) {
      if (e.message !== "STORE_BUSY" || attempt >= 5) throw e;
      await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)));
    }
  }
}
module.exports = { withRunningJob, finish, finishEventually };
