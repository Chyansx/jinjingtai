const test = require("node:test");
const { runIsolated } = require("./helpers/isolated-library.cjs");

const attachmentFixture = `
  const a=path.join(S.HOME,'a'),b=path.join(S.HOME,'b');
  fs.mkdirSync(a);fs.mkdirSync(b);S.selectLibrary(a);
  const identity=S.personal().libraryId;
  const input=path.join(S.HOME,'synthetic.txt');fs.writeFileSync(input,'Synthetic attachment');
  const handlers=new Map(),syncHandlers=new Map(),win={webContents:{}},Module=require('node:module'),original=Module._load;
  let prompts=0,choose=async()=>({canceled:false,filePaths:[input]});
  Module._load=function(name,...args){if(name==='electron')return {
    ipcMain:{on(name,fn){syncHandlers.set(name,fn);},handle(name,fn){handlers.set(name,fn);}},
    dialog:{async showOpenDialog(){prompts++;return choose();}},
    shell:{},app:{getPath(){return process.env.JINJINGTAI_PROFILE;}}
  };return original.call(this,name,...args);};
  try{require('./electron/integration.cjs').setup(win);}finally{Module._load=original;}
  const add=(session='editing')=>handlers.get('jinjingtai:attachment')({sender:win.webContents},identity,session);
`;
test("整理入口只接受本窗口最新预览中的材料和日期，启动后不可重放", () =>
  runIsolated(
    attachmentFixture +
      `
  (async()=>{
    const day=S.day(),page=handlers.get('jinjingtai:preview');
    const reader=require('./electron/status-reader.cjs');
    const scope={revision:0,signatures:new Map([['a','one']])};
    reader.preview=async()=>({scope,materials:[{id:'a'}]});
    const preview=()=>page({sender:win.webContents},day,identity,0);
    const first=await preview(),second=await preview();
    assert.equal('scope' in second,false);
    const start=(previewId,ids,date=day)=>{
      const event={sender:win.webContents};
      syncHandlers.get('jinjingtai:organize')(event,date,ids,{expectedLibraryId:identity,previewId,overviewOnly:true});
      return event.returnValue;
    };
    let calls=0;
    require('./integration/consolidate.cjs').start=(date,ids,options)=>{
      calls++;assert.equal(date,day);assert.deepEqual(ids,['a']);
      assert.deepEqual(options,{expectedLibraryId:identity,preview:scope,dailySummary:true});return {skipped:true};
    };
    assert.equal(start(first.previewId,['a']).error,'ORGANIZATION_SCOPE_CHANGED');
    assert.equal(start(second.previewId,['a','b']).error,'ORGANIZATION_SCOPE_CHANGED');
    assert.equal(start(second.previewId,undefined).error,'ORGANIZATION_SCOPE_CHANGED');
    assert.equal(start(second.previewId,['a'],'2000-01-01').error,'ORGANIZATION_SCOPE_CHANGED');
    assert.equal(start(second.previewId,['a']).ok,true);
    assert.equal(start(second.previewId,['a']).error,'ORGANIZATION_SCOPE_CHANGED');
    assert.equal(calls,1);
  })().catch(e=>{console.error(e);process.exitCode=1;});
  `,
  ));
test("切库后的迟到整理回执不能应用新库的同名任务", () =>
  runIsolated(
    attachmentFixture +
      `
    S.selectLibrary(b);
    const file=path.join(b,'jobs','same.json');
    S.atomic(file,{id:'same',date:S.day(),state:'complete',mode:'overview',materials:[],result:{entries:[]}});
    const before=fs.readFileSync(file);
    const apply=(id)=>{
      const event={sender:win.webContents};
      syncHandlers.get('jinjingtai:apply')(event,'same',id);
      return event.returnValue;
    };
    assert.equal(apply(identity).error,'LIBRARY_CHANGED');
    assert.equal(apply(undefined).error,'LIBRARY_CHANGED');
    assert.deepEqual(fs.readFileSync(file),before);
    assert.equal(apply(S.personal().libraryId).ok,true);
    assert.equal(S.read(file).applied,true);
  `,
  ));

test("附件请求正常写入原库；取消、缺身份与非法发送者不写入", () =>
  runIsolated(
    attachmentFixture +
      `
  (async()=>{
    const files=await add();assert.equal(files.length,1);
    assert.equal(fs.readFileSync(path.join(a,'attachments',files[0].id),'utf8'),'Synthetic attachment');
    const before=fs.readdirSync(path.join(a,'attachments'));
    choose=async()=>({canceled:true,filePaths:[]});assert.deepEqual(await add(),[]);
    const count=prompts;
    await assert.rejects(handlers.get('jinjingtai:attachment')({sender:win.webContents}),/LIBRARY_CHANGED/);
    await assert.rejects(handlers.get('jinjingtai:attachment')({sender:{}},identity),/INVALID_SENDER/);
    assert.equal(prompts,count);assert.deepEqual(fs.readdirSync(path.join(a,'attachments')),before);
  })().catch(e=>{console.error(e);process.exitCode=1;});
`,
  ));
test("选择结束前关闭编辑不复制附件，旧请求和其他窗口不能取消新选择", () =>
  runIsolated(
    attachmentFixture +
      `
  (async()=>{
    const folder=path.join(a,'attachments');
    const cancel=(session,sender=win.webContents)=>syncHandlers.get('jinjingtai:cancel-attachment')({sender},session);
    const first=Promise.withResolvers(),second=Promise.withResolvers();
    const choice={canceled:false,filePaths:[input]};
    await assert.rejects(add(''),/INVALID_EDIT_SESSION/);
    assert.equal(prompts,0);
    choose=()=>first.promise;
    const old=add('old');
    cancel('old');
    choose=()=>second.promise;
    const next=add('new');
    cancel('old');
    cancel('new',{});
    first.resolve(choice);
    assert.deepEqual(await old,[]);
    assert(!fs.existsSync(folder));
    second.resolve(choice);
    const files=await next;
    assert.equal(files.length,1);
    assert.deepEqual(fs.readdirSync(folder),[files[0].id]);
    const another=add('cancelled');
    cancel('cancelled');
    assert.deepEqual(await another,[]);
  })().catch(e=>{console.error(e);process.exitCode=1;});
  `,
  ));
test("跨过工作日边界的有效规划可按原日期保存一次，失败保留会话，过期规划不能新建、改写或删除", () =>
  runIsolated(
    attachmentFixture +
      `
  const call=(name,...args)=>{
    const event={sender:win.webContents};
    syncHandlers.get('jinjingtai:'+name)(event,...args);
    return event.returnValue;
  };
  Date.now=()=>Date.parse('2028-01-31T03:59:59+08:00');
  assert.equal(call('plan-open','2028-03-01',identity).error,'PLAN_DATE_OUT_OF_RANGE');
  assert.equal(call('plan-open','2028-02-29',identity).ok,true);
  const date='2028-01-31', key=call('plan-open',date,identity).value;
  const p=S.personal(),store={...p.store,plans:{[date]:'当日计划'}};
  Date.now=()=>Date.parse('2028-01-31T04:00:00+08:00');
  assert.equal(call('plan-open',date,identity).error,'PLAN_DATE_OUT_OF_RANGE');
  assert.equal(call('save',store,p.revision,identity).error,'PLAN_DATE_OUT_OF_RANGE');
  assert.equal(call('save',store,p.revision+1,identity,key).error,'REVISION_CONFLICT');
  assert.equal(call('save',store,p.revision,identity,key).ok,true);
  const saved=S.personal();
  assert.equal(saved.store.plans[date],'当日计划');
  assert.equal(call('save',p.store,saved.revision,identity,key).error,'PLAN_SESSION_EXPIRED');
  assert.equal(call('save',p.store,saved.revision,identity).error,'PLAN_DATE_OUT_OF_RANGE');
  const next=call('plan-open','2028-02-01',identity).value;
  assert.equal(call('save',p.store,saved.revision,identity,next).error,'PLAN_DATE_OUT_OF_RANGE');
  call('plan-close',next);
  assert.equal(call('save',saved.store,saved.revision,identity,next).error,'PLAN_SESSION_EXPIRED');
  assert.deepEqual(S.personal(),saved);
  `,
  ));

test("跨库请求不能读取同名来源、查阅整理材料或写入其他库的阅读日期", () =>
  runIsolated(
    attachmentFixture +
      `
  const call=(method,...args)=>{
    const event={sender:win.webContents};
    syncHandlers.get('jinjingtai:'+method)(event,...args);return event.returnValue;
  };
  const id='a'.repeat(64),job=require('node:crypto').randomUUID();
  S.selectLibrary(b);
  const current=S.personal().libraryId;
  S.atomic(path.join(b,'stages',id+'.json'),{id,at:new Date().toISOString(),date:S.day(),outcome:'change',digest:'d',
    items:[{title:'新库',summary:'来源',kind:'finding'}],source:{cwd:S.HOME,session:'s',turn:'t'}});
  S.atomic(path.join(b,'jobs',job+'.json'),{id:job,state:'complete',applied:true,date:S.day(),materials:[{id:'m',title:'新库'}],unprocessed:['m']});
  for(const [method,args] of [
    ['candidate',[id]],['job-materials',[job]],['source-info',[[id+':0']]],
    ['open-source',[id]],['view-state-save',[S.day()]],['workspace-list',[]],
    ['view-state',[]],['preferences',[]],['pause',[true]]
  ]){
    assert.equal(call(method,...args,identity).error,'LIBRARY_CHANGED',method);
    assert.equal(call(method,...args).error,'LIBRARY_CHANGED',method);
  }
  assert(!fs.existsSync(path.join(S.HOME,'desktop-view.json')));
  assert.equal(call('source-info',[id+':0',id+':1'],current).value.length,1);
  assert.equal(call('candidate',id,current).value.items[0].title,'新库');
  assert.equal(call('job-materials',job,current).value.items[0].title,'新库');
  assert.equal(call('view-state-save',S.day(),current).ok,true);
  assert.deepEqual(call('view-state',current).value,{date:S.day(),workday:S.day()});
`,
  ));

test("系统对话框打开时外部切库会阻止备份、切库和连接设置落到新库", () =>
  runIsolated(
    attachmentFixture +
      `
  (async()=>{
    const target=path.join(S.HOME,'target');
    fs.mkdirSync(target);
    const action=(name,id=identity)=>handlers.get('jinjingtai:maintenance')({sender:win.webContents},name,id);
    choose=async()=>{ S.selectLibrary(b);return {canceled:false,filePaths:[target]}; };
    for(const name of ['library','backup']){
      S.selectLibrary(a);
      await assert.rejects(action(name), /LIBRARY_CHANGED/);
      assert.equal(S.canonical(S.library()),S.canonical(b));
      assert.deepEqual(fs.readdirSync(target),[]);
    }
    const count=prompts;
    for(const name of ['library','scope','disconnect','backup','open-library'])
      await assert.rejects(action(name),/LIBRARY_CHANGED/);
    await assert.rejects(action('library',''), /LIBRARY_CHANGED/);
    await assert.rejects(handlers.get('jinjingtai:connect')({sender:win.webContents},identity),/LIBRARY_CHANGED/);
    const preview=handlers.get('jinjingtai:preview');
    await assert.rejects(preview({sender:win.webContents},S.day(),identity,0),/LIBRARY_CHANGED/);
    await assert.rejects(preview({sender:win.webContents},S.day()),/LIBRARY_CHANGED/);
    await assert.rejects(preview({sender:{}},S.day(),identity,0),/INVALID_SENDER/);
    assert.equal(prompts,count);
    assert.throws(()=>require('./integration/preferences.cjs').backup(target,identity),/LIBRARY_CHANGED/);
  })().catch(e=>{console.error(e);process.exitCode=1;});
`,
  ));

test("附件去重核对内容，超限和写入中断不留下半份附件", () =>
  runIsolated(
    attachmentFixture +
      `
  (async()=>{
    const dir=path.join(a,'attachments'),large=path.join(S.HOME,'large.txt');
    fs.writeFileSync(large,'');fs.truncateSync(large,20*1024*1024+1);
    choose=async()=>({canceled:false,filePaths:[input,large]});
    await assert.rejects(add(),/ATTACHMENT_TOO_LARGE/);
    assert(!fs.existsSync(dir));
    choose=async()=>({canceled:false,filePaths:[input]});
    const write=fs.writeFileSync;
    fs.writeFileSync=(fd,bytes,...args)=>{
      if(Buffer.isBuffer(bytes)&&bytes.toString()==='Synthetic attachment')throw Error('WRITE_FAILED');
      return write(fd,bytes,...args);
    };
    try {await assert.rejects(add(),/WRITE_FAILED/)} finally {fs.writeFileSync=write}
    assert.deepEqual(fs.readdirSync(dir),[]);
    const first=await add();assert.deepEqual(await add(),first);
    const destination=path.join(dir,first[0].id);
    fs.writeFileSync(destination,'Synthetic attachmenX');
    await assert.rejects(add(),/ATTACHMENT_MISMATCH/);
    assert.equal(fs.readFileSync(destination,'utf8'),'Synthetic attachmenX');
    assert.deepEqual(fs.readdirSync(dir),[first[0].id]);
  })().catch(e=>{console.error(e);process.exitCode=1;});
`,
  ));
test("附件选择等待期间真实子进程切库，原库和新库均不接收迟到文件", () =>
  runIsolated(
    attachmentFixture +
      `
  (async()=>{
    const beforeA=fs.readFileSync(path.join(a,'personal.json'));
    choose=async()=>{
      const child=spawnSync(process.execPath,['-e',"require('./integration/store.cjs').selectLibrary(process.argv[1])",b],{env:process.env,encoding:'utf8',windowsHide:true});
      assert.equal(child.status,0,child.stderr);
      return {canceled:false,filePaths:[input]};
    };
    await assert.rejects(add(),/LIBRARY_CHANGED/);
    assert(!fs.existsSync(path.join(a,'attachments')));assert(!fs.existsSync(path.join(b,'attachments')));
    assert(fs.readFileSync(path.join(a,'personal.json')).equals(beforeA));
    const count=prompts;await assert.rejects(add(),/LIBRARY_CHANGED/);assert.equal(prompts,count);
  })().catch(e=>{console.error(e);process.exitCode=1;});
`,
  ));
test("采集写操作拒绝旧资料库身份，不取消新库任务或写入可见性和候选决定", () =>
  runIsolated(
    attachmentFixture +
      `
  S.selectLibrary(b);
  for(const [method,args] of [
    ['cancel',['job',identity]],
    ['visibility',['a'.repeat(64),true,identity]],
    ['candidate-review',['a'.repeat(64),'discard',identity]]
  ]){
    const event={sender:win.webContents};syncHandlers.get('jinjingtai:'+method)(event,...args);
    assert.deepEqual(event.returnValue,{ok:false,error:'LIBRARY_CHANGED'});
  }
  assert(!fs.existsSync(path.join(b,'visibility')));assert(!fs.existsSync(path.join(b,'excluded')));
`,
  ));
test("偏好读取使用一个快照，坏 JSON 继续报错而非默认成功", () =>
  runIsolated(`
  const P=require('./integration/preferences.cjs');const library=path.join(S.HOME,'library');fs.mkdirSync(library);S.selectLibrary(library);
  const file=path.join(library,'preferences.json');S.atomic(file,{fontSize:15,workspaceNames:{first:'A'}});
  const read=S.read;let reads=0;
  S.read=(file,fallback)=>{
    const value=read(file,fallback);
    if(path.basename(file)==='preferences.json'){
      reads++;S.atomic(file,{fontSize:17,workspaceNames:{second:'B'}});
    }
    return value;
  };
  let loaded;try{loaded=P.load();}finally{S.read=read;}
  assert.equal(reads,1);assert.equal(loaded.fontSize,15);assert.deepEqual(loaded.workspaceNames,{first:'A'});
  assert.equal(P.load().fontSize,17);
  fs.writeFileSync(file,'{broken');assert.throws(()=>P.load(),SyntaxError);
`));
test("项目解析仅在本次请求复用设置和目录解析，新请求及时读取新别名且保留人工名称", () =>
  runIsolated(`
  const P=require('./integration/preferences.cjs');const library=path.join(S.HOME,'library'),work=path.join(S.HOME,'work');
  fs.mkdirSync(library);fs.mkdirSync(work);S.selectLibrary(library);
  P.save({...P.load(),workspaceNames:{[work]:'Before'}},S.personal().libraryId);
  const read=S.read,workspace=S.workspace;let reads=0,paths=0;
  S.read=(file,fallback)=>{if(path.basename(file)==='preferences.json')reads++;return read(file,fallback);};
  S.workspace=cwd=>{paths++;return workspace(cwd);};
  let info;
  try{
    const resolve=P.createProjectResolver();info=resolve(work);
    assert.equal(resolve(work).name,'Before');assert.equal(reads,1);assert.equal(paths,1);
    S.atomic(path.join(library,'preferences.json'),{...P.load(),workspaceNames:{[workspace(work)]:'After'}});
    assert.equal(resolve(work).name,'Before');
  }finally{S.read=read;S.workspace=workspace;}
  assert.equal(P.createProjectResolver()(work).name,'After');
  assert.equal(P.createProjectResolver([{id:info.id,name:'Human name'}])(work).name,'Human name');
`));

test("正确库身份允许采集动作，参数与目录授权校验仍生效", () =>
  runIsolated(
    attachmentFixture +
      `
  const work=path.join(path.dirname(S.HOME),'authorized-work');fs.mkdirSync(work);
  S.atomic(path.join(S.HOME,'connection.json'),{version:1,enabled:true,roots:[work],library:S.library()});
  const id='a'.repeat(64),stage={id,digest:id,date:S.day(),at:new Date().toISOString(),outcome:'change',source:{cwd:work,session:'synthetic',turn:'1',call:'call'},items:[{kind:'finding',title:'Synthetic',summary:'Synthetic summary'}]};
  S.atomic(path.join(a,'stages',id+'.json'),stage);
  const call=(method,...args)=>{const event={sender:win.webContents};syncHandlers.get('jinjingtai:'+method)(event,...args);return event.returnValue;};
  assert.equal(call('candidate-review',id,'accept',identity).ok,true);assert.equal(S.bound(stage),true);
  const hidden=call('visibility',id,true,identity);assert.equal(hidden.ok,true);assert.equal(hidden.value.libraryId,identity);
  assert(S.hiddenSourceIds().has(id+':0'));
  assert.equal(call('visibility',id,false,identity).ok,true);assert(!S.hiddenSourceIds().has(id+':0'));
  assert.equal(call('candidate-review',id,'discard',identity).ok,true);assert(fs.existsSync(path.join(a,'excluded',id+'.json')));
  S.atomic(path.join(a,'jobs','synthetic-job.json'),{id:'synthetic-job',state:'running',materials:[{id:'material'}]});
  assert.equal(call('cancel','synthetic-job',identity).ok,true);
  assert.equal(S.read(path.join(a,'jobs','synthetic-job.json')).state,'cancelled');
  assert.equal(call('visibility',id,'not-boolean',identity).error,'INVALID_ID');
  assert.equal(call('candidate-review',id,'unknown',identity).error,'INVALID_DECISION');
  const unauthorized='b'.repeat(64);S.atomic(path.join(a,'stages',unauthorized+'.json'),{...stage,id:unauthorized,source:{...stage.source,cwd:b}});
  assert.equal(call('candidate-review',unauthorized,'accept',identity).error,'INTERNAL_TASK');
  assert(!fs.existsSync(path.join(a,'bindings',unauthorized+'.json')));
`,
  ));
