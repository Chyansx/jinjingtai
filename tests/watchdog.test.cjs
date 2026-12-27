const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  { spawn } = require("node:child_process");

async function scenario(mode, verify) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "jjt-watchdog 验收-"));
  const id = "watchdog-" + crypto.randomUUID();
  const directory = path.join(root, "Jinjingtai-organizer", id);
  const env = {
    ...process.env,
    TEMP: root,
    TMP: root,
    JINJINGTAI_HOME: path.join(root, "home"),
    CODEX_HOME: path.join(root, "codex"),
  };
  fs.mkdirSync(path.join(root, "jobs"));
  const file = path.join(root, "jobs", id + ".json");
  const preload = path.join(root, "query-fixture.cjs");
  const fixture = JSON.stringify({ mode, file, directory });
  if (mode !== "real")
    fs.writeFileSync(
      preload,
      `const fs=require('node:fs'),cp=require('node:child_process');
    const original=cp.execFileSync,{mode,file,directory}=${fixture};
    let count=0;
    cp.execFileSync=function(command,...args){
      if(command!=='powershell.exe')return original.call(this,command,...args);
      count++;
      if(mode==='unknown'||(mode==='transient'&&count===1))throw Object.assign(Error('injected query timeout'),{code:'ETIMEDOUT'});
      if(mode==='empty'&&count===1)return "  ";
      if(mode==='other')return 'codex exec --ephemeral -C "' + directory + '-other"';
      if(mode==='busy'){
        const lock=require('node:path').join(process.env.TEMP,'.write-lock');
        if(count===1){
          fs.mkdirSync(lock);
          fs.writeFileSync(lock+'/owner.json',JSON.stringify({pid:process.pid}));
        }else if(count===2){
          fs.unlinkSync(lock+'/owner.json');
          fs.rmdirSync(lock);
        }
        return 'codex exec --ephemeral -C "' + directory + '"';
      }
      if(mode==='cancelled'){
        const job=JSON.parse(fs.readFileSync(file,'utf8'));
        fs.writeFileSync(file,JSON.stringify({...job,state:'cancelled',unprocessed:job.materials.map(item=>item.id)}));
        return 'codex exec --ephemeral -C "' + directory + '"';
      }
      return original.call(this,command,...args);
    };`,
    );
  const child = spawn(
    process.execPath,
    [
      "-e",
      "setInterval(()=>{},1000)",
      "codex",
      "exec",
      "--ephemeral",
      "-C",
      directory,
    ],
    { env, windowsHide: true, stdio: "ignore" },
  );
  const childClosed = new Promise((resolve) => child.once("close", resolve));
  fs.writeFileSync(
    file,
    JSON.stringify({
      id,
      pid: child.pid,
      state: "running",
      // Also cover a late watcher or resuming Windows after the job deadline.
      startedAt: new Date(
        Date.now() - (mode === "real" ? 240000 : 300000),
      ).toISOString(),
      materials: [{ id: "synthetic-material" }],
    }),
  );
  const watcher = spawn(
    process.execPath,
    [
      ...(mode === "real" ? [] : ["--require", preload]),
      path.resolve(__dirname, "../integration/watchdog.cjs"),
      file,
      String(child.pid),
    ],
    {
      env,
      windowsHide: true,
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  let stderr = "",
    timeout;
  watcher.stderr.on("data", (chunk) => (stderr += chunk));
  const watcherClosed = new Promise((resolve, reject) => {
    watcher.once("error", reject);
    watcher.once("close", (code) => resolve(code));
  });
  const diagnostic = () => {
    const { state, error, watchdog } = JSON.parse(
      fs.readFileSync(file, "utf8"),
    );
    return JSON.stringify({ mode, state, error, watchdog, stderr });
  };
  try {
    await Promise.race([
      (async () => {
        const code = await watcherClosed;
        assert.equal(code, 0, diagnostic());
        const result = JSON.parse(fs.readFileSync(file, "utf8"));
        assert.deepEqual(
          result.unprocessed,
          ["synthetic-material"],
          diagnostic(),
        );
        await verify({ result, child, childClosed });
      })(),
      new Promise((_, reject) => {
        timeout = setTimeout(
          () => reject(Error("WATCHDOG_NOT_BOUNDED: " + diagnostic())),
          25000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timeout);
    child.kill();
    watcher.kill();
    await Promise.all([childClosed, watcherClosed]);
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

async function expectTimeout(mode, queryError) {
  await scenario(mode, async ({ result, child, childClosed }) => {
    assert.equal(result.error, "TIMEOUT", JSON.stringify(result.watchdog));
    await childClosed;
    assert.throws(() => process.kill(child.pid, 0), { code: "ESRCH" });
    assert(
      result.watchdog.attempts >= (queryError ? 2 : 1) &&
        result.watchdog.attempts <= 3,
    );
    if (queryError) assert.equal(result.watchdog.queryError, queryError);
  });
}

test("模拟异常前台退出：独立非AI看门程序终止到期的指定任务", () =>
  expectTimeout("real"));

test("迟到的看门程序遇到一次查询超时后重新核验，实际终止任务并确认退出", () =>
  expectTimeout("transient", "ETIMEDOUT"));

test("进程命令行暂时为空时重新核验，确认完整工作目录后才终止", () =>
  expectTimeout("empty", "PROCESS_QUERY_EMPTY"));

test("资料库正在写入时不使用过期的进程核验，下一轮重新确认", () =>
  expectTimeout("busy", "STORE_BUSY"));

test("持续无法核验进程时限定三次查询，明确报告且不终止未验证进程", async () => {
  await scenario("unknown", ({ result, child }) => {
    assert.equal(result.error, "WATCHDOG_PROCESS_UNVERIFIED");
    assert.equal(result.watchdog.attempts, 3);
    assert.equal(result.watchdog.queryError, "ETIMEDOUT");
    assert.doesNotThrow(() => process.kill(child.pid, 0));
  });
});

test("工作目录只有编号前缀相同时，保留进程和材料并报告身份变化", async () => {
  await scenario("other", ({ result, child }) => {
    assert.equal(result.error, "WATCHDOG_PROCESS_MISMATCH");
    assert.equal(result.watchdog.attempts, 1);
    assert.doesNotThrow(() => process.kill(child.pid, 0));
  });
});

test("核验进程期间已取消任务时，迟到的查询不能终止进程或改写回执", async () => {
  await scenario("cancelled", ({ result, child }) => {
    assert.equal(result.state, "cancelled");
    assert.equal(result.watchdog, undefined);
    assert.doesNotThrow(() => process.kill(child.pid, 0));
  });
});
