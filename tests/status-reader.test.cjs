const test = require("node:test");
const { runIsolated } = require("./helpers/isolated-library.cjs");

test("预览后同库正文、来源内容及可见范围有变时拒绝启动，补记仅扫描一次并在读取前核对", () =>
  runIsolated(`
    const O=require('./integration/consolidate.cjs'), source=require('./integration/source.cjs');
    const library=path.join(S.HOME,'a');fs.mkdirSync(library);S.selectLibrary(library);
    const p=S.personal(),date=S.day(),at=new Date().toISOString(),id=S.hash('stage');
    const stage={id,date,at,digest:'d',outcome:'change',source:{cwd:path.dirname(S.HOME),call:'c',session:'s',turn:'t'},
      items:[{title:'原始条目',summary:'首次',kind:'implementation'},{title:'新增',summary:'新材料',kind:'implementation'}]};
    const file=path.join(library,'stages',id+'.json');
    S.atomic(file,stage);S.atomic(path.join(library,'bindings',id+'.json'),{stage:id,digest:'d',call:'c'});
    let scans=0,reads=0;
    const turns=['a','b'].map(turn=>({session:'s',turn,cwd:stage.source.cwd,completed:true,at}));
    source.turns=()=>{scans++;return turns;};
    source.recoverTurn=()=>{reads++;throw Error("UNEXPECTED_READ");};
    const preview=O.previewDay(date,p.libraryId,p.revision).scope;
    const start=ids=>O.start(date,ids,{expectedLibraryId:p.libraryId,preview,dailySummary:true});
    assert.throws(()=>start([id,id]),/ORGANIZATION_SCOPE_CHANGED/);
    turns[1].cwd=path.join(S.HOME,'different');
    assert.throws(()=>start(['recovery:s:a','recovery:s:b']),/ORGANIZATION_SCOPE_CHANGED/);
    assert.equal(scans,2);assert.equal(reads,0);
    const changed=structuredClone(stage);changed.items[0].summary='不同的内容';
    S.atomic(file,changed);assert.throws(()=>start([id]),/ORGANIZATION_SCOPE_CHANGED/);
    S.atomic(file,stage);
    const snapshot=S.captureSnapshot;
    S.captureSnapshot=()=>{const v=snapshot();v.hidden.add(id+':1');return v;};
    assert.throws(()=>start([id]),/ORGANIZATION_SCOPE_CHANGED/);
    S.captureSnapshot=snapshot;
    S.savePersonal({...p.store,notes:{[date]:{lesson:'隔离手写内容',tomorrow:''}}},p.revision,p.libraryId);
    assert.throws(()=>start([id]),/ORGANIZATION_SCOPE_CHANGED/);
    assert.deepEqual(S.list('jobs'),[]);
  `));

test("后台范围预览与轮询串行，复用一次来源扫描并排除人工修改，失败后仍能读取和切库", () =>
  runIsolated(`
    const reader=require('./electron/status-reader.cjs');
    const O=require('./integration/consolidate.cjs');
    const source=require('./integration/source.cjs');
    const a=path.join(S.HOME,'a'),b=path.join(S.HOME,'b');
    fs.mkdirSync(a);fs.mkdirSync(b);S.selectLibrary(a);
    const p=S.personal(),date=S.day(),at=new Date().toISOString(),id=S.hash('stage');
    const stage={id,date,at,digest:'d',outcome:'change',source:{cwd:path.dirname(S.HOME),call:'c',session:'s',turn:'t'},
      items:[{title:'原始条目',summary:'已修改',kind:'implementation'},{title:'新增',summary:'新材料',kind:'implementation'}]};
    S.atomic(path.join(a,'stages',id+'.json'),stage);
    S.atomic(path.join(a,'bindings',id+'.json'),{stage:id,digest:'d',call:'c'});
    const saved=S.savePersonal({...p.store,records:[{id:'r',manual:true,sourceIds:[id+':0'],date,project:'unassigned',title:'手写内容',kind:'进展',change:'人工修改',next:''}]},p.revision,p.libraryId);
    const rawTurns=source.turns;let calls=0;
    source.turns=()=>{calls++;return rawTurns();};
    const expected=O.previewDay(date,p.libraryId,saved.revision);
    assert.equal(calls,1);
    assert.equal(expected.personal,null);
    assert.deepEqual(expected.materials[0].items.map(i=>i.title),['新增']);
    assert.equal(JSON.stringify(expected).includes('人工修改'),false);
    (async()=>{
      try {
        const [status,preview,updated]=await Promise.all([
          reader.read(null),reader.preview(date,p.libraryId,saved.revision),reader.preview(date,p.libraryId,p.revision)
        ]);
        assert.deepEqual(preview,expected);
        assert.deepEqual(status.status,expected.status);
        assert.deepEqual(updated.personal,saved);
        assert.equal(S.list('jobs').length,0);
        S.selectLibrary(b);
        const stale=reader.preview(date,p.libraryId,p.revision);
        const next=reader.read(status.signature);
        await assert.rejects(stale,/LIBRARY_CHANGED/);
        assert.equal((await next).status.libraryHealth.libraryId,S.personal().libraryId);
        await assert.rejects(reader.preview(date,undefined,0),/LIBRARY_CHANGED/);
        assert.deepEqual((await reader.read(null)).status,S.status());
        S.selectLibrary(a);assert.deepEqual(S.personal(),saved);
      } finally {await reader.close();}
    })().catch(e=>{console.error(e);process.exitCode=1;});
  `));

test("后台刷新跳过不变的回传，仍发现文件变化、重开窗口、切库和资料损坏", () =>
  runIsolated(`
    const reader = require('./electron/status-reader.cjs');
    const a = path.join(S.HOME,'a'), b = path.join(S.HOME,'b');
    fs.mkdirSync(a);fs.mkdirSync(b);S.selectLibrary(a);
    (async()=>{
      try {
        const first=await reader.read(null);
        assert.deepEqual(first.status,S.status());
        const [unchanged,reopened]=await Promise.all([reader.read(first.signature),reader.read(null)]);
        assert.equal(unchanged,null);
        assert.deepEqual(reopened,first);
        const file=path.join(a,'events','test.json');
        S.atomic(file,{type:'error',at:'2026-12-25T15:00:00Z',code:'SYNTHETIC'});
        const added=await reader.read(first.signature);
        assert.deepEqual(added.status,S.status());
        assert.equal(added.status.errors[0].code,'SYNTHETIC');
        fs.unlinkSync(file);
        assert.deepEqual(await reader.read(added.signature),first);
        S.selectLibrary(b);
        const other=await reader.read(first.signature);
        assert.notEqual(other.status.libraryHealth.libraryId,first.status.libraryHealth.libraryId);
        fs.writeFileSync(path.join(b,'personal.json'),'{');
        const bad=await reader.read(other.signature);
        assert.equal(bad.status.libraryHealth.error,'PERSONAL_DATA_UNREADABLE');
        assert.equal(fs.readFileSync(path.join(b,'personal.json'),'utf8'),'{');
        await reader.close();
        S.selectLibrary(a);
        assert.deepEqual((await reader.read(null)).status,S.status());
      } finally {
        await reader.close();
      }
    })().catch(e=>{console.error(e);process.exitCode=1;});
  `));
