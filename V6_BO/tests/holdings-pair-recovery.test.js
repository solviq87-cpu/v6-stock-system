'use strict';
// SYS22: only private temporary files, synthetic declarations and child processes.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {withAccountLock}=require('../src/core/account-process-lock');
const createHoldings=require('../holdings');
const book='holdings.json',audit='.holdings_ops.json',intent='holdings.json.pending';
const row={code:'600001',name:'隔离新增',cost:10,shares:100};
const original=JSON.stringify({items:[{code:'600000',name:'隔离原件',cost:9,shares:100}],capital:8000},null,2)+'\n';
const file=(dir,name)=>path.join(dir,name);
const bytes=(dir,name)=>fs.readFileSync(file(dir,name),'utf8');
const set=(dir,name,text)=>fs.writeFileSync(file(dir,name),text,{mode:0o600});
function open(dir,io=fs,extra={}){
  return createHoldings({fs:io,path,dir,S:{stocks:[],klines:new Map()},em:{},sseSend(){},sseSendEdit(){},
    pushAll(){assert.fail('no dispatch permitted');},...extra});
}
function sandbox(t,empty=false){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-holdings-recovery-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  if(!empty){set(dir,book,original);set(dir,audit,'[]');}
  set(dir,'.holdings_push.json',JSON.stringify({rep:{},once:[]}));
  return dir;
}
function run(dir,action,target='',side=''){
  const r=spawnSync(process.execPath,[__filename,'--local-holdings-phase',dir,action,target,side],{encoding:'utf8',timeout:10000});
  if(target){assert.equal(r.signal,'SIGKILL',r.stderr);return;}
  assert.equal(r.status,0,r.stderr);
  return JSON.parse(r.stdout);
}
if(process.argv[2]==='--local-holdings-phase'){
  const [dir,action,target,side]=process.argv.slice(3);
  assert.equal(path.dirname(fs.realpathSync(dir)),fs.realpathSync(os.tmpdir()));
  assert.match(path.basename(dir),/^fayo-holdings-recovery-/);
  const io=Object.create(fs);
  io.renameSync=(from,to)=>{
    if(path.basename(to)!==target)return fs.renameSync(from,to);
    if(side==='after')fs.renameSync(from,to);
    process.kill(process.pid,'SIGKILL');
  };
  const service=open(dir,io);
  if(action==='busy'){
    assert.throws(()=>service.add(row),e=>e.lockCode==='ACCOUNT_BUSY');
  }else if(action==='add')assert.equal(service.add(row).ok,true);
  else if(action==='remove')assert.equal(service.remove('600000').ok,true);
  else assert.equal(action,'read');
  process.stdout.write(JSON.stringify({items:service.raw.items.map(x=>[x.code,x.shares]),ops:service.ops(20).map(x=>x.act)}));
}else{
  for(const action of ['add','remove'])for(const target of [intent,book,audit])for(const side of ['before','after']){
    test('SYS22 '+action+' SIGKILL '+side+' '+target+' recovers one pair across two restarts',t=>{
      const dir=sandbox(t);
      run(dir,action,target,side);
      const committed=target===audit&&side==='after';
      const initial=[['600000',100]],changed=action==='add'?[...initial,['600001',100]]:[];
      const first=run(dir,'read');
      assert.deepEqual(first,run(dir,'read'));
      assert.deepEqual(first,{items:committed?changed:initial,ops:committed?[action]:[]});
      assert.equal(fs.existsSync(file(dir,intent)),false);
      if(!committed){
        assert.equal(bytes(dir,book),original);
        assert.equal(bytes(dir,audit),'[]');
        assert.deepEqual(run(dir,action),{items:changed,ops:[action]});
      }
      if(action==='remove'){
        const service=open(dir);
        assert.equal(service.restore(service.ops(1)[0].snapshot).ok,true);
        assert.deepEqual(run(dir,'read'),{items:initial,ops:['remove','restore']});
      }
    });
  }
  test('SYS22 an interrupted first save recovers absence and two reads create no history',t=>{
    const dir=sandbox(t,true),before=fs.readdirSync(dir);
    assert.deepEqual(run(dir,'read'),{items:[],ops:[]});
    assert.deepEqual(fs.readdirSync(dir),before);
    run(dir,'add',book,'after');
    for(let i=0;i<2;i++)assert.deepEqual(run(dir,'read'),{items:[],ops:[]});
    for(const name of [intent,book,audit])assert.equal(fs.existsSync(file(dir,name)),false);
    assert.deepEqual(run(dir,'add'),{items:[['600001',100]],ops:['add']});
  });
  test('SYS22 interruption during recovery itself cannot apply the operation twice',t=>{
    const dir=sandbox(t);
    run(dir,'add',book,'after');run(dir,'read',book,'after');
    assert.equal(bytes(dir,book),original);
    assert.deepEqual(run(dir,'read'),{items:[['600000',100]],ops:[]});
    assert.deepEqual(run(dir,'add'),{items:[['600000',100],['600001',100]],ops:['add']});
  });
  test('SYS22 old interrupted stages remain separate from a new commit on the recovered book',t=>{
    const dir=sandbox(t);
    for(const name of [book,audit])set(dir,name+'.tmp','private previous stage '+name);
    run(dir,'add',audit,'before');
    assert.deepEqual(run(dir,'read'),{items:[['600000',100]],ops:[]});
    assert.deepEqual(run(dir,'add'),{items:[['600000',100],['600001',100]],ops:['add']});
    for(const name of [book,audit])assert.equal(bytes(dir,name+'.tmp'),'private previous stage '+name);
  });
  test('SYS22 after both writes a cleanup failure keeps the committed response and permits a fresh edit',t=>{
    const dir=sandbox(t),io=Object.create(fs);
    io.unlinkSync=name=>{
      if(name===file(dir,intent))throw Error('temporary cleanup unavailable');
      return fs.unlinkSync(name);
    };
    assert.equal(open(dir,io).add(row).ok,true);
    assert.equal(fs.existsSync(file(dir,intent)),true);
    const after=[bytes(dir,book),bytes(dir,audit)];
    assert.deepEqual(run(dir,'read'),{items:[['600000',100],['600001',100]],ops:['add']});
    assert.deepEqual([bytes(dir,book),bytes(dir,audit)],after);
    assert.equal(fs.existsSync(file(dir,intent)),false);
    assert.deepEqual(run(dir,'remove'),{items:[['600001',100]],ops:['add','remove']});
  });
  for(const problem of ['ledger','same-bytes-new-inode','audit','forged-marker','foreign-backup','linked-backup','missing-backup','writable-marker']){
    test('SYS22 unresolved '+problem+' remains untouched during recovery',t=>{
      const dir=sandbox(t);
      run(dir,'add',book,'after');
      const marker=bytes(dir,intent),{tx}=JSON.parse(marker);
      assert.equal(fs.statSync(file(dir,intent)).mode&0o777,0o600);
      assert.doesNotMatch(marker,/隔离|600000|600001|"items"|"capital"|"cost"|"shares"/);
      if(problem==='ledger')set(dir,book,JSON.stringify({items:[],capital:17}));
      if(problem==='same-bytes-new-inode'){
        set(dir,'replacement',bytes(dir,book));fs.renameSync(file(dir,'replacement'),file(dir,book));
      }
      if(problem==='audit')set(dir,audit,'[{"act":"other"}]');
      if(problem==='forged-marker')set(dir,intent,marker.replace(tx.backup,'../outside'));
      if(problem==='foreign-backup')set(dir,tx.backup,'{"items":[]}');
      if(problem==='linked-backup')fs.linkSync(file(dir,tx.backup),file(dir,'alias'));
      if(problem==='missing-backup')fs.unlinkSync(file(dir,tx.backup));
      if(problem==='writable-marker')fs.chmodSync(file(dir,intent),0o644);
      const snapshot=()=>[book,audit,intent].map(name=>bytes(dir,name));
      const old=snapshot();
      assert.throws(()=>open(dir),/持仓提交状态待核验/);
      assert.deepEqual(snapshot(),old);
    });
  }
  test('SYS22 stable guard serializes independent processes and rejects a stale editor',t=>{
    const dir=sandbox(t),first=open(dir),second=open(dir);
    withAccountLock(file(dir,book),()=>assert.deepEqual(run(dir,'busy'),{items:[['600000',100]],ops:[]}));
    assert.equal(first.add(row).ok,true);
    const after=[bytes(dir,book),bytes(dir,audit)];
    assert.throws(()=>second.remove('600000'),/已变化/);
    assert.throws(()=>second.purgeOps(),/已变化/);
    assert.deepEqual([bytes(dir,book),bytes(dir,audit)],after);
    assert.deepEqual(second.raw.items.map(x=>x.code),['600000']);
    assert.equal(first.purgeOps().cleared,1);
    assert.equal(bytes(dir,book),after[0]);
  });
  for(const at of [intent,book,audit]){
    test('SYS22 role change after '+at+' prevents the paired commit',t=>{
      const dir=sandbox(t),io=Object.create(fs);
      let replica=false;
      io.renameSync=(from,to)=>{
        fs.renameSync(from,to);
        if(to===file(dir,at))replica=true;
      };
      const service=open(dir,io,{isReplica:()=>replica});
      assert.throws(()=>service.add(row),/保存失败/);
      assert.equal(replica,true);assert.equal(bytes(dir,book),original);
      assert.equal(bytes(dir,audit),'[]');
      assert.equal(fs.existsSync(file(dir,intent)),false);
      assert.deepEqual(run(dir,'read'),{items:[['600000',100]],ops:[]});
    });
  }
  test('SYS22 foreign ledger published during the write cannot be rolled back by this request',t=>{
    const dir=sandbox(t),io=Object.create(fs),external='{"items":[],"capital":17}';
    io.renameSync=(from,to)=>{
      fs.renameSync(from,to);
      if(to===file(dir,book))set(dir,book,external);
    };
    assert.throws(()=>open(dir,io).add(row),/待核验/);
    assert.equal(bytes(dir,book),external);assert.equal(bytes(dir,audit),'[]');
    assert.throws(()=>open(dir),/待核验/);
    assert.equal(bytes(dir,book),external);
  });
  test('SYS22 a foreign audit replacement is not overwritten by rollback',t=>{
    const dir=sandbox(t),io=Object.create(fs),external='[{"act":"outside"}]';
    io.renameSync=(from,to)=>{
      fs.renameSync(from,to);
      if(to===file(dir,audit))set(dir,audit,external);
    };
    assert.throws(()=>open(dir,io).add(row),/待核验/);
    assert.equal(bytes(dir,audit),external);
    assert.throws(()=>open(dir),/待核验/);
    assert.equal(bytes(dir,audit),external);
  });
  test('SYS22 offline migration of both settled records needs no host-specific recovery state',t=>{
    const dir=sandbox(t),copy=sandbox(t),service=open(dir);
    service.add(row);service.remove(row.code);
    for(const name of [book,audit])fs.copyFileSync(file(dir,name),file(copy,name));
    fs.cpSync(file(dir,'.holdings_bak'),file(copy,'.holdings_bak'),{recursive:true});
    const clone=open(copy);
    assert.deepEqual(clone.raw,service.raw);assert.deepEqual(clone.ops(20),service.ops(20));
    assert.equal(clone.restore(clone.ops(1)[0].snapshot).ok,true);
    assert.deepEqual(run(copy,'read'),{items:[['600000',100],['600001',100]],ops:['add','remove','restore']});
    assert.deepEqual(run(dir,'read'),{items:[['600000',100]],ops:['add','remove']});
  });
  test('SYS22 symlinks cannot be used as intent, authority, history, or guard files',t=>{
    for(const name of [intent,book,audit,book+'.guard']){
      const dir=sandbox(t),originalFile=file(dir,'outside');
      if(fs.existsSync(file(dir,name)))fs.renameSync(file(dir,name),originalFile);
      else set(dir,'outside','{}');
      const before=bytes(dir,'outside');
      fs.symlinkSync(originalFile,file(dir,name));
      assert.throws(()=>open(dir).add(row));
      assert.equal(bytes(dir,'outside'),before);
      assert.ok(fs.lstatSync(file(dir,name)).isSymbolicLink());
    }
  });
}
