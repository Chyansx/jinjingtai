const test = require("node:test");
const assert = require("node:assert/strict");
const { runIsolated } = require("./helpers/isolated-library.cjs");
const { jobStatus, jobHistory } = require("../integration/job-view.cjs");

test("状态轮询只传已知用量和读取计数，完整材料仍可按任务和库身份调阅", () =>
  runIsolated(`
    const O=require('./integration/consolidate.cjs');
    const library=path.join(S.HOME,'library');
    fs.mkdirSync(library);
    S.selectLibrary(library);
    const receipt={
      id:"synthetic", date:"2026-10-12", state:"complete", applied:true,
      requestText:"PRIVATE_INITIAL", materials:[{id:"m1",title:"PRIVATE_TITLE",summary:"PRIVATE_SUMMARY"}],
      readStats:{calls:1,chars:98,requests:[{result:"PRIVATE_LOOKUP"}]},
      rawResult:{notes:"PRIVATE_RESULT"},
      usage:{input_tokens:99,output_tokens:10,cached_input_tokens:8,extra:"PRIVATE_USAGE"}
    };
    const file=path.join(library,'jobs','synthetic.json');
    S.atomic(file,receipt);
    const before=fs.readFileSync(file);
    const status=S.status();
    assert.equal(status.jobs.length,1);
    assert(!JSON.stringify(status).includes('PRIVATE_'));
    assert.deepEqual(status.jobs[0].readStats,{calls:1,chars:98});
    assert.deepEqual(status.jobs[0].usage,{input_tokens:99,output_tokens:10,cached_input_tokens:8});
    const detail=O.history(receipt.id,S.personal().libraryId);
    assert.deepEqual(detail.readStats,receipt.readStats);
    assert.equal(detail.requestText,receipt.requestText);
    assert.equal(detail.materials[0].summary,receipt.materials[0].summary);
    assert.deepEqual(detail.result,receipt.rawResult);
    assert.throws(()=>O.history(receipt.id,"other-library"),/LIBRARY_CHANGED/);
    assert.deepEqual(fs.readFileSync(file),before);
  `));

test("旧任务不伪造实际用量，损坏的历史附件拒绝显示但不破坏状态列表", () => {
  const legacy = {
    id: "old",
    state: "cancelled",
    materials: [{ id: "old-m" }],
  };
  assert.equal(jobHistory(legacy).requestText, null);
  assert.equal(jobHistory(legacy).materials[0].title, "标题未留存");
  const broken = {
    ...legacy,
    readStats: { calls: "?", chars: 3 },
    usage: { input_tokens: 1, output_tokens: -1 },
    model: {},
    startedAt: 42,
    materials: [{ id: "old-m", title: { bad: true } }],
  };
  const status = jobStatus(broken);
  assert.equal(status.usage, null);
  assert.equal(status.readStats, undefined);
  assert.equal(status.startedAt, undefined);
  assert.throws(() => jobHistory(broken), /LOCAL_METADATA_INVALID/);
});
