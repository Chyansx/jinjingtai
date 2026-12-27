const test = require("node:test");
const { runIsolated } = require("./helpers/isolated-library.cjs");

const fixture = `
  const T=require('./integration/file-transaction.cjs');
  const journal=path.join(S.HOME,'journal.json');
  const binary=path.join(S.HOME,'runtime.bin'),config=path.join(S.HOME,'config.toml');
  const bytes=require('node:crypto').randomBytes(3*1024*1024+7);
  fs.writeFileSync(binary,bytes);fs.writeFileSync(config,"original");
  const clean=()=>assert.deepEqual(fs.readdirSync(S.HOME).sort(),['config.toml','runtime.bin']);
`;

test("大文件中断后验证副本再恢复，损坏副本不覆盖任何现场，修复后可继续", () =>
  runIsolated(
    fixture +
      `
    const child=spawnSync(process.execPath,['-e',\`
      const [journal,config,binary]=process.argv.slice(1),fs=require('node:fs');
      require('./integration/file-transaction.cjs').run(journal,[config,binary],()=>{
        fs.writeFileSync(config,'changed');fs.writeFileSync(binary,'partial');process.exit(23);
      });
    \`,journal,config,binary],{env:process.env,windowsHide:true});
    assert.equal(child.status,23);
    assert(fs.statSync(journal).size<4096);
    const snapshot=path.join(S.HOME,fs.readdirSync(S.HOME).find(name=>name.endsWith('.bak')));
    assert.deepEqual(fs.readFileSync(snapshot),bytes);
    fs.writeFileSync(snapshot,'bad copy');
    assert.throws(()=>T.recover(journal),/CONNECTION_SNAPSHOT_INVALID/);
    assert.equal(fs.readFileSync(config,'utf8'),'changed');
    assert.equal(fs.readFileSync(binary,'utf8'),'partial');
    assert(fs.existsSync(journal));
    fs.writeFileSync(snapshot,bytes);
    T.recover(journal);clean();
    assert.deepEqual(fs.readFileSync(binary),bytes);
    assert.equal(fs.readFileSync(config,'utf8'),'original');
  `,
  ));

test("连接回滚和提交都清理临时文件，已提交的更改不会因日志清理中断而回退", () =>
  runIsolated(
    fixture +
      `
    assert.throws(()=>T.run(journal,[binary,config],()=>{
      fs.writeFileSync(binary,'partial');fs.unlinkSync(config);throw Error('FAILED');
    }),/FAILED/);
    assert.deepEqual(fs.readFileSync(binary),bytes);
    assert.equal(fs.readFileSync(config,'utf8'),'original');clean();
    const unlink=fs.unlinkSync;
    fs.unlinkSync=(file)=>{if(file===journal)throw Error('RETIRE_FAILED');return unlink(file)};
    try{
      assert.throws(()=>T.run(journal,[binary,config],()=>{
        fs.writeFileSync(binary,'new');fs.writeFileSync(config,'updated');
      }),/RETIRE_FAILED/);
    } finally {fs.unlinkSync=unlink}
    T.recover(journal);clean();
    assert.equal(fs.readFileSync(binary,'utf8'),'new');
    assert.equal(fs.readFileSync(config,'utf8'),'updated');
  `,
  ));

test("本地写入失败既不替换原文件，也不遗留包含正文的临时文件", () =>
  runIsolated(
    fixture +
      `
    const rename=fs.renameSync;
    fs.renameSync=()=>{throw Error('WRITE_FAILED')};
    try { assert.throws(()=>S.atomic(config,{private:'draft'}),/WRITE_FAILED/); }
    finally { fs.renameSync=rename; }
    assert.throws(()=>S.atomic(config,{private:'draft'},true),/EEXIST/);
    assert.equal(fs.readFileSync(config,'utf8'),'original');clean();
  `,
  ));

test("中断日志缺失标记、内容损坏或目标重复时，先保留整批现场和原始日志", () =>
  runIsolated(
    fixture +
      `
    const first={file:config,exists:true,bytes:Buffer.from('old').toString('base64')};
    for(const invalid of [
      {file:binary}, {file:binary,exists:false,bytes:'YQ=='},
      {file:binary,exists:true,bytes:'@@=='}, {file:binary,exists:true,bytes:'ab'},
      {file:binary,exists:true,snapshot:'bad'}, {file:'relative',exists:false},
      {file:config,exists:false}, null,
    ]){
      const raw=JSON.stringify({version:1,state:'pending',entries:[first,invalid]});
      fs.writeFileSync(journal,raw);
      assert.throws(()=>T.recover(journal),/CONNECTION_ROLLBACK_PENDING/);
      assert.equal(fs.readFileSync(journal,'utf8'),raw);
      assert.equal(fs.readFileSync(config,'utf8'),'original');
      assert.deepEqual(fs.readFileSync(binary),bytes);
    }
    fs.writeFileSync(journal,'{"state":');
    assert.throws(()=>T.recover(journal),/CONNECTION_ROLLBACK_PENDING/);
    assert.equal(fs.readFileSync(journal,'utf8'),'{"state":');
    fs.writeFileSync(journal,JSON.stringify({state:'pending',entries:[first,{file:binary,exists:true,bytes:''}]}));
    T.recover(journal);clean();
    assert.equal(fs.readFileSync(config,'utf8'),'old');
    assert.equal(fs.statSync(binary).size,0);
  `,
  ));
