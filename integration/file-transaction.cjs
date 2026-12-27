const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
// Copy and verify large files without holding an executable and its Base64 and
// JSON encodings in memory at once. Ordinary configuration journals stay inline.
const inlineLimit = 1024 * 1024;
function digest(file, output) {
  const hash = crypto.createHash("sha256"),
    buffer = Buffer.alloc(1024 * 1024);
  const fd = fs.openSync(file, "r");
  try {
    let count;
    while ((count = fs.readSync(fd, buffer, 0, buffer.length, null))) {
      const chunk = buffer.subarray(0, count);
      hash.update(chunk);
      if (output !== undefined) fs.writeFileSync(output, chunk);
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
}
function replace(temp, file) {
  // Windows readers can briefly deny replacement after the file is synced.
  // Retry only the rename. Never remove a live authority to make room.
  for (let retry = 0; ; retry++) {
    try {
      fs.renameSync(temp, file);
      return;
    } catch (error) {
      if (
        process.platform !== "win32" ||
        !["EPERM", "EACCES", "EBUSY"].includes(error.code) ||
        retry >= 5
      )
        throw error;
      Atomics.wait(
        new Int32Array(new SharedArrayBuffer(4)),
        0,
        0,
        10 * 2 ** retry,
      );
    }
  }
}
function write(file, bytes, exclusive = false) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + "." + crypto.randomUUID() + ".tmp",
    fd = fs.openSync(temp, "wx");
  try {
    try {
      if (typeof bytes === "function") bytes(fd);
      else fs.writeFileSync(fd, bytes);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (exclusive) {
      fs.linkSync(temp, file);
      fs.unlinkSync(temp);
    } else replace(temp, file);
  } catch (error) {
    fs.rmSync(temp, { force: true });
    throw error;
  }
}
const validToken = (token) =>
  typeof token === "string" && /^[a-f0-9-]{36}$/.test(token);
function snapshotPath(journalFile, token) {
  if (!validToken(token)) throw Error("CONNECTION_SNAPSHOT_INVALID");
  return journalFile + "." + token + ".bak";
}
function snapshot(journalFile, file) {
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat) return { file, exists: false };
  if (stat.size <= inlineLimit)
    return {
      file,
      exists: true,
      bytes: fs.readFileSync(file).toString("base64"),
    };
  const token = crypto.randomUUID();
  let sha256;
  write(snapshotPath(journalFile, token), (fd) => {
    sha256 = digest(file, fd);
    if (fs.fstatSync(fd).size !== stat.size)
      throw Error("CONNECTION_SNAPSHOT_INVALID");
  });
  return { file, exists: true, snapshot: token, sha256 };
}
function discardSnapshots(file, entries) {
  for (const entry of entries)
    if (entry.snapshot)
      fs.rmSync(snapshotPath(file, entry.snapshot), { force: true });
}
function validEntry(entry, version) {
  if (
    typeof entry?.file !== "string" ||
    !path.isAbsolute(entry.file) ||
    entry.file.includes("\0") ||
    typeof entry.exists !== "boolean"
  )
    return false;
  if (!entry.exists)
    return entry.bytes === undefined && entry.snapshot === undefined;
  if (entry.snapshot !== undefined)
    return (
      version === 2 &&
      entry.bytes === undefined &&
      validToken(entry.snapshot) &&
      typeof entry.sha256 === "string" &&
      /^[a-f0-9]{64}$/.test(entry.sha256)
    );
  // Buffer.from accepts partial Base64 and skips invalid characters. A damaged
  // inline copy must stop recovery before any earlier file is overwritten.
  const bytes = entry.bytes;
  return (
    typeof bytes === "string" &&
    bytes.length % 4 === 0 &&
    /^[a-zA-Z0-9+/]*={0,2}$/.test(bytes)
  );
}
function rollback(file, journal) {
  // Verify all external copies before restoring even the first configuration.
  for (const entry of journal.entries)
    if (
      entry.snapshot &&
      digest(snapshotPath(file, entry.snapshot)) !== entry.sha256
    )
      throw Error("CONNECTION_SNAPSHOT_INVALID");
  for (const entry of journal.entries) {
    if (entry.snapshot) {
      if (fs.existsSync(entry.file) && digest(entry.file) === entry.sha256)
        continue;
      write(entry.file, (fd) => {
        if (digest(snapshotPath(file, entry.snapshot), fd) !== entry.sha256)
          throw Error("CONNECTION_SNAPSHOT_INVALID");
      });
    } else if (entry.exists) {
      const bytes = Buffer.from(entry.bytes, "base64");
      if (
        !fs.existsSync(entry.file) ||
        !fs.readFileSync(entry.file).equals(bytes)
      )
        write(entry.file, bytes);
    } else if (fs.existsSync(entry.file)) fs.unlinkSync(entry.file);
  }
}
function recoverUnlocked(file) {
  if (!fs.existsSync(file)) return;
  let journal;
  try {
    journal = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (cause) {
    throw Error("CONNECTION_ROLLBACK_PENDING", { cause });
  }
  if (
    !journal ||
    ![undefined, 1, 2].includes(journal.version) ||
    !["pending", "committed"].includes(journal.state) ||
    (journal.pid !== undefined &&
      (!Number.isSafeInteger(journal.pid) || journal.pid <= 0)) ||
    !Array.isArray(journal.entries) ||
    !journal.entries.every((entry) => validEntry(entry, journal.version)) ||
    new Set(journal.entries.map((entry) => path.resolve(entry.file))).size !==
      journal.entries.length
  )
    throw Error("CONNECTION_ROLLBACK_PENDING");
  if (
    journal.state === "pending" &&
    journal.pid &&
    journal.pid !== process.pid
  ) {
    try {
      process.kill(journal.pid, 0);
      throw Error("CONNECTION_UPDATE_BUSY");
    } catch (error) {
      if (error.message === "CONNECTION_UPDATE_BUSY" || error.code === "EPERM")
        throw Error("CONNECTION_UPDATE_BUSY");
    }
  }
  if (journal.state === "pending") rollback(file, journal);
  fs.unlinkSync(file);
  discardSnapshots(file, journal.entries);
}
function runUnlocked(file, files, operation) {
  recoverUnlocked(file);
  const entries = [];
  const journal = { version: 1, state: "pending", pid: process.pid, entries };
  try {
    for (const target of new Set(files.map((f) => path.resolve(f))))
      entries.push(snapshot(file, target));
    if (entries.some((entry) => entry.snapshot)) journal.version = 2;
    write(file, JSON.stringify(journal));
  } catch (error) {
    discardSnapshots(file, entries);
    throw error;
  }
  let result;
  try {
    result = operation();
    write(file, JSON.stringify({ ...journal, state: "committed" }));
  } catch (error) {
    try {
      rollback(file, journal);
      fs.unlinkSync(file);
    } catch (rollbackError) {
      throw Error("CONNECTION_ROLLBACK_PENDING", { cause: rollbackError });
    }
    discardSnapshots(file, entries);
    throw error;
  }
  // A failure to retire a committed journal must never roll back the operation.
  discardSnapshots(file, entries);
  fs.unlinkSync(file);
  return result;
}
function locked(file, operation) {
  const lock = file + ".lock";
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  let fd;
  try {
    fd = fs.openSync(lock, "wx");
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const before = fs.statSync(lock);
    let owner;
    try {
      owner = JSON.parse(fs.readFileSync(lock, "utf8"));
    } catch {}
    if (Number.isInteger(owner?.pid) && owner.pid > 0) {
      try {
        process.kill(owner.pid, 0);
        throw Error("CONNECTION_UPDATE_BUSY");
      } catch (e) {
        if (e.code !== "ESRCH") throw Error("CONNECTION_UPDATE_BUSY");
      }
    } else if (Date.now() - before.mtimeMs < 10000) {
      // Another process may still be writing the owner immediately after wx.
      throw Error("CONNECTION_UPDATE_BUSY");
    }
    const current = fs.statSync(lock);
    if (
      current.ino !== before.ino ||
      current.mtimeMs !== before.mtimeMs ||
      current.size !== before.size
    )
      throw Error("CONNECTION_UPDATE_BUSY");
    fs.unlinkSync(lock);
    fd = fs.openSync(lock, "wx");
  }
  try {
    fs.writeFileSync(fd, JSON.stringify({ pid: process.pid }));
    fs.fsyncSync(fd);
    return operation();
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}
const run = (file, files, operation) =>
  locked(file, () => runUnlocked(file, files, operation));
const recover = (file) => locked(file, () => recoverUnlocked(file));
module.exports = { run, recover, digest, write };
