const { Worker, parentPort, workerData } = require("node:worker_threads");

// Keep SQLite history scans and filesystem walks out of the window thread.
// Every poll checks the real files. Skip only the transfer of an identical result.
if (workerData === "jinjingtai-status" && parentPort) {
  const S = require("../integration/store.cjs");
  parentPort.on("message", (request) => {
    try {
      if (request.type === "preview") {
        const { date, libraryId, revision } = request;
        const value = require("../integration/consolidate.cjs").previewDay(
          date,
          libraryId,
          revision,
        );
        parentPort.postMessage({ value });
        return;
      }
      const status = S.status();
      const signature = S.hash(JSON.stringify(status));
      parentPort.postMessage({
        value: request.previous === signature ? null : { signature, status },
      });
    } catch (error) {
      parentPort.postMessage({
        error: /^[A-Z_]+$/.test(error.message)
          ? error.message
          : "STATUS_READ_FAILED",
      });
    }
  });
}

let worker;
let pending;
function close() {
  const current = worker;
  worker = undefined;
  pending?.reject(Error("STATUS_READER_CLOSED"));
  pending = undefined;
  return current?.terminate();
}
function start() {
  const current = new Worker(__filename, { workerData: "jinjingtai-status" });
  current.on("message", (result) => {
    if (current !== worker) return;
    if (result.error) pending?.reject(Error(result.error));
    else pending?.resolve(result.value);
    pending = undefined;
  });
  const failed = () => {
    if (current !== worker) return;
    worker = undefined;
    pending?.reject(Error("STATUS_READ_FAILED"));
    pending = undefined;
  };
  current.on("error", failed);
  current.on("exit", failed);
  return current;
}
async function run(request) {
  // The worker serializes disk scans. Share only equivalent status polls.
  while (pending) {
    const current = pending;
    if (
      request.type === "status" &&
      current.request.type === "status" &&
      current.request.previous === request.previous
    )
      return current.promise;
    try {
      await current.promise;
    } catch (error) {
      if (error.message === "STATUS_READER_CLOSED") throw error;
      // A failed preview must not drop the following independent poll.
    }
  }
  worker ??= start();
  const task = Promise.withResolvers();
  pending = { ...task, request };
  try {
    worker.postMessage(request);
  } catch {
    close();
  }
  return task.promise;
}
function read(previous) {
  return run({ type: "status", previous });
}
function preview(date, libraryId, revision) {
  return run({ type: "preview", date, libraryId, revision });
}
module.exports = { read, preview, close };
