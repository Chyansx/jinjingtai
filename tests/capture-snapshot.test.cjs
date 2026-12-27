const test = require("node:test");
const { runIsolated } = require("./helpers/isolated-library.cjs");

test("整理范围与状态核对相同的绑定，外部改写、损坏、删除和修复在下次读取生效", () =>
  runIsolated(`
    const O = require('./integration/consolidate.cjs');
    const library=path.join(S.HOME,'library'), cwd=path.dirname(S.HOME);
    S.atomic(path.join(S.HOME,'connection.json'),{enabled:false,library,roots:[cwd]});
    const id=S.hash('s'), date=S.day(), at=new Date().toISOString();
    const stage={id,date,at,digest:'d',outcome:'change',
      source:{cwd,call:'c',session:'s',turn:'t'},
      items:[{kind:'implementation',title:'正文',summary:'未验证'}]};
    const file=(folder,name=id)=>path.join(library,folder,name+'.json');
    S.atomic(file('stages'),stage);
    S.atomic(file('bindings'),{stage:id,digest:'d',call:'wrong'});
    S.atomic(file('bindings','other'),{stage:id,digest:'wrong',call:'c'});
    assert.equal(S.status().stages[0].binding,'pending');
    assert.deepEqual(O.preview(date),[]);
    S.atomic(file('bindings'),{stage:id,digest:'d',call:'c'});
    const snapshot=S.captureSnapshot();
    assert.equal(snapshot.isBound(snapshot.stages[0]),true);
    snapshot.stages[0].items[0].title='不应回流';
    assert.equal(O.preview(date)[0].items[0].title,'正文');
    S.atomic(file('visibility'),{sourceIds:[id+':0'],hidden:true});
    assert.equal(S.status().stages[0].items[0].hidden,true);
    assert.deepEqual(O.preview(date),[]);
    fs.unlinkSync(file('visibility'));
    assert.equal(O.preview(date).length,1);
    fs.writeFileSync(file('bindings'),'{');
    assert.equal(S.status().metadataHealth.available,false);
    assert.throws(()=>O.preview(date),/LOCAL_METADATA_INVALID/);
    fs.unlinkSync(file('bindings'));
    assert.equal(S.status().metadataHealth.available,true);
    assert.deepEqual(O.preview(date),[]);
    S.atomic(file('stages'),{...stage,source:{...stage.source,proof:'codex-live-history'}});
    assert.equal(O.preview(date).length,1);
    S.atomic(file('excluded'),{id});
    assert.deepEqual(S.status().stages,[]);
    assert.deepEqual(O.preview(date),[]);
    fs.unlinkSync(path.join(library,'personal.json'));
    assert.equal(S.status().libraryHealth.available,false);
    assert.throws(()=>S.captureSnapshot(),/PERSONAL_DATA_MISSING/);
  `));

test("分组仍检查所有同 ID 的有效记录，保留失效引用和隔离记录", () => {
  const { projectPersonal } = require("../integration/personal-schema.cjs");
  const assert = require("node:assert/strict");
  const record = {
    id: "one",
    date: "2026-12-24",
    project: "p",
    title: "记录",
    change: "正文",
    next: "",
    kind: "发现",
  };
  const data = {
    revision: 1,
    store: {
      version: 1,
      projects: [],
      notes: {},
      records: [record, null, { id: "invalid", project: "q" }],
      threads: {
        t: {
          id: "t",
          project: "p",
          title: "分组",
          description: "",
          createdAt: "",
          updatedAt: "",
          recordIds: ["one", "missing", "invalid"],
        },
      },
    },
  };
  assert.deepEqual(projectPersonal(data).store.records, [record]);
  data.store.records.push({ ...record, project: "q" });
  assert.throws(() => projectPersonal(data), /PERSONAL_DATA_INVALID/);
});

test("重建索引区分三类绑定，损坏的绑定和写入失败都保留旧索引", () =>
  runIsolated(`
    const {DatabaseSync}=require('node:sqlite');
    const library=path.join(S.HOME,'library');
    fs.mkdirSync(library); S.selectLibrary(library);
    const date=S.day(),at=new Date().toISOString(),items=[{kind:'implementation',title:'标题',summary:'内容'}];
    const stage={date,at,digest:'d',outcome:'change',source:{session:'s',turn:'t',cwd:S.HOME,call:'c'},items};
    const file=(folder,id)=>path.join(library,folder,id+'.json');
    for(const id of ['a','b','c']) {
      S.atomic(file('stages',id),{...stage,id,source:{...stage.source,...(id==='c'?{proof:'codex-live-history'}:{})}});
    }
    S.atomic(file('bindings','a'),{stage:'a',digest:'d',call:'c'});
    S.atomic(file('bindings','b'),{stage:'b',digest:'wrong',call:'c'});
    const status=S.status();
    status.stages[0].items[0].title='改动';
    const all=S.list('stages');
    all[0].items[0].title='改动';
    assert.equal(S.status().stages[0].items[0].title,'标题');
    assert.equal(S.rebuildIndex().count,3);
    const index=path.join(library,'index.sqlite'),before=fs.readFileSync(index);
    const db=new DatabaseSync(index,{readOnly:true});
    try {
      assert.deepEqual(db.prepare('SELECT id,binding FROM stages ORDER BY id').all().map(r=>[r.id,r.binding]),
        [['a','bound'],['b','pending'],['c','bound']]);
    } finally { db.close() }
    fs.writeFileSync(file('bindings','b'),'{');
    assert.throws(()=>S.rebuildIndex(),/LOCAL_METADATA_INVALID/);
    assert.deepEqual(fs.readFileSync(index),before);
    fs.unlinkSync(file('bindings','b'));
    S.atomic(file('stages','duplicate'),{...stage,id:'a'});
    assert.throws(()=>S.rebuildIndex(),/UNIQUE/);
    assert.deepEqual(fs.readFileSync(index),before);
    assert.equal(fs.readdirSync(library).some(name=>name.endsWith('.tmp')),false);
  `));
