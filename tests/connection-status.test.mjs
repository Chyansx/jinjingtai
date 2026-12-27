import test from "node:test";
import assert from "node:assert/strict";
import { connectionStatus } from "../src/connection-status.ts";
const capture = (extra = {}) => ({
  config: {
    enabled: true,
    roots: [],
    library: "library",
    instructionFiles: ["AGENTS.md"],
  },
  libraryHealth: { available: true },
  stages: [],
  turns: [],
  errors: [],
  jobs: [],
  ...extra,
});
const stage = (binding) => ({ binding, at: "2026-10-13T10:00:00+08:00" });

test("保存连接或收到隔离候选不等于真实接通，只在绑定记录后显示已收到", () => {
  assert.equal(connectionStatus(null).title, "尚未连接");
  assert.equal(connectionStatus(capture()).title, "连接已保存，等待工作记录");
  assert.equal(
    connectionStatus(capture({ stages: [stage("pending")] })).title,
    "连接已保存，等待工作记录",
  );
  assert.equal(
    connectionStatus(capture({ stages: [stage("bound")] })).title,
    "已收到工作记录",
  );
});

test("暂停、撤销和异常状态不会被旧记录掩盖，也不虚构Hook信任状态", () => {
  const stages = [stage("bound")];
  const paused = capture({
    config: {
      enabled: false,
      paused: true,
      roots: [],
      instructionFiles: ["AGENTS.md"],
    },
    stages,
  });
  assert.equal(connectionStatus(paused).title, "采集已暂停");
  assert.equal(
    connectionStatus({
      ...paused,
      config: { ...paused.config, disconnected: true },
    }).title,
    "尚未连接",
  );
  assert.equal(
    connectionStatus({
      ...paused,
      sourceHealth: { available: false, error: "SOURCE_DB_UNAVAILABLE" },
    }).title,
    "连接需要处理",
  );
});

test("错误合并保留异常证据，隔离的历史整理任务不误报为连接失效", () => {
  const jobError = {
    code: "LOCAL_METADATA_INVALID",
    folder: "jobs",
    file: "bad.json",
  };
  const status = capture({
    errors: [jobError],
    metadataHealth: { available: false, errors: [jobError] },
  });
  assert.equal(connectionStatus(status).hasError, false);
  const sourceError = { code: "SOURCE_DB_UNAVAILABLE", folder: "stages" };
  const broken = {
    ...status,
    errors: [sourceError, sourceError],
    sourceHealth: { available: false, error: sourceError.code },
  };
  const before = structuredClone(broken);
  assert.deepEqual(connectionStatus(broken).errors, [sourceError.code]);
  assert.equal(connectionStatus(broken).title, "连接需要处理");
  assert.deepEqual(broken, before);
});

test("历史接收错误不代表当前连接失效，当前故障与未注明时间的错误仍可见", () => {
  const event = { code: "GATE_REQUIRED", at: "2026-10-01T01:00:00Z" };
  const status = capture({ stages: [stage("bound")], errors: [event, event] });
  const before = structuredClone(status);
  assert.equal(connectionStatus(status).hasError, false);
  assert.equal(connectionStatus(status).title, "已收到工作记录");
  assert.deepEqual(connectionStatus(status).historicalErrors, [event, event]);
  for (const at of [undefined, "invalid"]) {
    const current = { ...status, errors: [{ code: "DISK_WRITE_FAILED", at }] };
    assert.equal(connectionStatus(current).hasError, true);
    assert.deepEqual(connectionStatus(current).historicalErrors, []);
  }
  const current = {
    ...status,
    sourceHealth: { available: false, error: "SOURCE_DB_UNAVAILABLE" },
  };
  assert.equal(connectionStatus(current).hasError, true);
  assert.deepEqual(connectionStatus(current).errors, ["SOURCE_DB_UNAVAILABLE"]);
  assert.deepEqual(status, before);
});

test("未完成收尾与接收中断都能按日核对，正在工作的对话不触发异常", () => {
  const at = "2026-10-13T10:01:00+08:00";
  const turns = ["working", "unfinished", "interrupted", "no_change"].map(
    (state) => ({ state, at }),
  );
  const status = connectionStatus(capture({ turns }));
  assert.deepEqual(status.issues, [turns[1], turns[2]]);
  assert.equal(status.hasError, false);
});

test("本日最近接收失败保留提醒，后续收到记录后不继续催办旧错误", () => {
  const status = capture({
    stages: [stage("bound")],
    errors: [{ code: "GATE_REQUIRED", at: "2026-10-13T10:01:00+08:00" }],
  });
  assert.equal(connectionStatus(status, "2026-10-13").recentErrors.length, 1);
  assert.equal(connectionStatus(status, "2026-10-14").recentErrors.length, 0);
  status.stages.push({ binding: "bound", at: "2026-10-13T10:02:00+08:00" });
  assert.equal(connectionStatus(status, "2026-10-13").recentErrors.length, 0);
  assert.equal(connectionStatus(status).historicalErrors.length, 1);
});
