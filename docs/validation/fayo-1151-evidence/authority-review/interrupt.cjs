'use strict';
// SYS22 / REPORT09. From V6_BO, run with Node 22 in an isolated Linux namespace.
// Kill only a fresh synthetic writer fork. Verify original account, settings,
// owner and update-backup readers. No services, live identities or network.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const fromApp=name=>require(path.resolve(name));
const {openAccessStore}=fromApp('src/server/access-settings');
const {openUserConfigStore}=fromApp('src/server/user-config-store');
const {createPaperApplicationService}=fromApp('src/core/paper-application-service');
const {treeManifest}=fromApp('deploy/windows-host/safe-updater');
const now=Date.parse('2026-12-21T09:50:00+08:00'), day='2026-12-21';
const paper=file=>createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:()=>true}});
const meta={
  settings:{file:'config.json', init(file){openUserConfigStore(file,file).persist({favoriteWorkspaces:['home']},0);},
    change(file){openUserConfigStore(file,file).persist({favoriteWorkspaces:['research']},1);},
    check(file,applied){
      const config=openUserConfigStore(file,file);
      assert.equal(config.verify(),applied?2:1);
      assert.deepEqual(config.initial.favoriteWorkspaces,[applied?'research':'home']);
    }},
  owner:{file:'access.json',init(file){
    const data={salt:'local-only',hash:'synthetic',devices:{testDevice:{role:'edit',lastActive:now}}};
    openAccessStore(file,path.dirname(file)).writePrivateSettings(file,JSON.stringify(data));
  },change(file){
    const store=openAccessStore(file,path.dirname(file));
    store.writePrivateSettings(file,JSON.stringify({...store.initial,devices:{}}));
  },check(file,applied){
    const store=openAccessStore(file,path.dirname(file));
    assert.equal(store.initial.hash,'synthetic');
    assert.deepEqual(Object.keys(store.initial.devices),applied?[]:['testDevice']);
  }},
  paper:{file:'pool.json',init(file){
    const app=paper(file);app.initialize(100000);
    app.submit({orderId:'local',symbol:'600000',side:'buy',quantity:200,limitPrice:10,tradeDate:day});
  },change(file){
    paper(file).fill('local','only-once',{symbol:'600000',source:'simulated',tradeDate:day,
      timestamp:now,volumeUnit:'shares',volume:10000,price:10,upperLimit:11,lowerLimit:9,suspended:false,tradable:true});
  },check(file,applied){
    const app=paper(file),snapshot=app.read();
    assert.equal(snapshot.account.events.length,applied?1:0);
    assert.equal(snapshot.account.cash,applied?98995:100000);
    assert.equal(snapshot.orders.local.state.filledQuantity,applied?100:0);
    assert.equal(app.reconcile().internallyConsistent,true);
  }}
};
function backup(dir){
  try { treeManifest(dir);return 'readable'; }
  catch(e) { if(e.code!=='unsafe-backup-entry')throw e;return e.code; }
}
function aliases(dir){
  return fs.readdirSync(dir).filter(n=>fs.statSync(path.join(dir,n)).nlink>1).length;
}
function crash(dir,kind,stage){
  const child=spawnSync(process.execPath,[__filename,'crash',dir,kind,stage],
    {encoding:'utf8',timeout:10000});
  assert.equal(child.signal,'SIGKILL',child.stderr);
}
function run(dir,kind,stage,repetitions){
  const item=meta[kind],file=path.join(dir,item.file),applied=stage==='after';
  item.init(file);
  assert.equal(backup(dir),'readable');
  const original=fs.readFileSync(file);
  const attempts=[];
  for(let i=0;i<repetitions;i++){
    crash(dir,kind,stage);
    item.check(file,applied);
    assert.equal(fs.readFileSync(file).equals(original),!applied);
    attempts.push({originalBytes:!applied,backup:backup(dir),aliasedFiles:aliases(dir)});
  }
  if(!applied||kind==='paper') item.change(file);
  else if(kind==='settings') assert.throws(()=>item.change(file),e=>e.code==='CONFIG_CONFLICT');
  item.check(file,true);
  const final=backup(dir), extra=aliases(dir);
  // An unrelated alias must still block the updater, even on fixed versions.
  const other=path.join(dir,'unrelated');
  fs.linkSync(file,other);
  assert.equal(backup(dir),'unsafe-backup-entry');
  assert.equal(fs.statSync(file).ino,fs.statSync(other).ino);
  const result={kind,stage,repetitions,attempts,afterRetry:final,aliasedFilesAfterRetry:extra,foreignAliasRefused:true};
  console.log(JSON.stringify(result));
  return attempts.every(step=>step.backup==='readable')&&final==='readable';
}
if(process.argv[2]==='crash'){
  const [dir,kind,stage]=process.argv.slice(3);
  const file=path.join(dir,meta[kind].file);
  const rename=fs.renameSync;
  fs.renameSync=function(source,dest){
    if(dest===file&&stage==='before')process.kill(process.pid,'SIGKILL');
    const r=rename.apply(this,arguments);
    if(dest===file&&stage==='after')process.kill(process.pid,'SIGKILL');
    return r;
  };
  meta[kind].change(file);
  throw Error('did not reach selected publication');
}else{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'sys22-local-'));
  try {
    for(const kind of Object.keys(meta))for(const [stage,n] of [['before',1],['before',2],['after',1]]){
      const root=fs.mkdtempSync(path.join(base,'copy-'));
      if(!run(root,kind,stage,n))process.exitCode=1;
    }
  }finally{fs.rmSync(base,{recursive:true,force:true});}
}
