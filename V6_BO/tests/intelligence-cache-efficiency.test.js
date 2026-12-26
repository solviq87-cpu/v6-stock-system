'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const adapters = [
  ['legacy', '../src/strategy/persistent-research-cache', '../src/strategy/cached-kline-adapter'],
  ['research-v2', '../src/strategy/research-v2-persistent-research-cache', '../src/strategy/research-v2-cached-kline-adapter']
];
const code = '600000';
const dayMs = 86400000;
function temporary(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'intelligence-cache-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  return root;
}
function bars() {
  return Array.from({length:50}, (_, i) => ({
    date:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10), open:10,high:12,low:9,close:11,
    volume:i,tradable:true,isST:false
  }));
}

for (const [name, moduleName, adapterName] of adapters) {
  const cache = require(moduleName);
  test(name+' prevents older and same-clock conflicting writes across restarts', t => {
    const root=temporary(t), rows=bars(), cachedAt=Date.now()-10000;
    const first=cache.store(root,{code,rows,cachedAt,origin:'imported'});
    const file=path.join(root,code+'.json'), inode=fs.statSync(file).ino;
    assert.equal(cache.store(root,{code,rows,cachedAt}).hash,first.hash);
    assert.equal(fs.statSync(file).ino,inode);
    for (const time of [cachedAt-1,cachedAt]) {
      const child=spawnSync(process.execPath,['-e',
        "try{require(process.argv[1]).store(process.argv[2],JSON.parse(process.argv[3]));process.exitCode=2}catch(e){process.stdout.write(e.message)}",
        require.resolve(moduleName),root,JSON.stringify({code,rows,name:'different',cachedAt:time})],{encoding:'utf8'});
      assert.equal(child.status,0);
      assert.match(child.stdout,/较新|冲突/);
      assert.equal(fs.statSync(file).ino,inode);
    }
    const next=cache.store(root,{code,rows,name:'new',cachedAt:cachedAt+1});
    assert.notEqual(next.hash,first.hash);
    assert.equal(cache.read(root,code).stock.name,'new');
    assert.throws(()=>cache.store(root,{code,rows:rows.slice(0,-1),cachedAt:cachedAt+2}),/较旧交易日/);
    assert.equal(cache.read(root,code).stock.name,'new');
  });
  test(name+' cloned warm results match full computation after mutation, clock change and one correction', t=>{
    const root=temporary(t), rows=bars(), cachedAt=Date.now()-60000;
    const complete=(expected,now)=>{
      const stock=require(adapterName).adaptCachedKline(code,{rows:expected},{cachedAt,now}).stock;
      stock.feed.source='simulated';
      Object.assign(stock.dataAudit,{origin:'persisted-research-cache',declaredSource:'simulated'});
      return stock;
    };
    cache.store(root,{code,rows,cachedAt,origin:'simulated'});
    const first=cache.read(root,code,{now:cachedAt});
    assert.deepEqual(first.stock,complete(rows,cachedAt));
    first.stock.bars[0].close=10000;
    first.stock.dataAudit.verifiedLive=true;
    assert.deepEqual(cache.read(root,code,{now:cachedAt+1000}).stock,complete(rows,cachedAt+1000));
    assert.equal(cache.read(root,code,{now:cachedAt-1}).stock,null);
    assert.equal(cache.read(root,code,{now:cachedAt+dayMs+1}).stock,null);
    assert.deepEqual(cache.read(root,code,{now:cachedAt+dayMs}).stock,complete(rows,cachedAt+dayMs));
    const revised=rows.map((b,i)=>i===5?{...b,close:10.5}:b);
    cache.store(root,{code,rows:revised,cachedAt:cachedAt+3000,origin:'simulated'});
    assert.deepEqual(cache.read(root,code,{now:cachedAt+4000}).stock.bars,require(adapterName).adaptCachedKline(code,{rows:revised},{cachedAt:cachedAt+3000,now:cachedAt+4000}).stock.bars);
    const file=path.join(root,code+'.json'),raw=fs.readFileSync(file,'utf8');
    fs.writeFileSync(file,raw.replace('"close":11','"close":12'));
    assert.equal(cache.read(root,code).stock,null);
    assert.throws(()=>cache.store(root,{code,rows:revised,cachedAt:cachedAt+5000}));
  });
  test(name+' limit does not stat the entire directory or accept a directory alias',t=>{
    const root=temporary(t), dir=path.join(root,'actual'), alias=path.join(root,'alias');
    fs.mkdirSync(dir);fs.symlinkSync(dir,alias);
    cache.store(dir,{code,rows:bars(),cachedAt:Date.now()});
    assert.equal(cache.read(alias,code).stock,null);
    assert.deepEqual(cache.list(alias),[]);
    for(let i=0;i<300;i++)fs.writeFileSync(path.join(dir,String(600001+i)+'.json'),'{}');
    const original=fs.lstatSync;
    let lookups=0;
    fs.lstatSync=function(...args){lookups++;return original.apply(this,args);};
    try { assert.deepEqual(cache.list(dir,{limit:2}),['600000','600001']); }
    finally { fs.lstatSync=original; }
    assert.ok(lookups<20,'bounded stat calls: '+lookups);
  });
}

test('research writer leases reject competing updates and release after worker death',async t=>{
  const {once}=require('node:events');
  const {spawn}=require('node:child_process');
  const cache=require(adapters[0][1]),root=temporary(t),rows=bars(),cachedAt=Date.now()-5000;
  cache.store(root,{code,rows,cachedAt});
  const target=path.join(root,code+'.json');
  const holder=spawn(process.execPath,['-e',[
    "const {acquireAccountGuard}=require(process.argv[1]);",
    "const fd=acquireAccountGuard(process.argv[2]);process.send('locked');setInterval(()=>{},60000);"
  ].join(''),require.resolve('../src/core/account-process-lock'),target],{stdio:['ignore','ignore','ignore','ipc']});
  t.after(()=>holder.kill());
  await once(holder,'message');
  assert.throws(()=>cache.store(root,{code,rows,cachedAt:cachedAt+2}));
  assert.equal(cache.read(root,code).stock.dataAudit.cachedAt,cachedAt);
  const exited=once(holder,'exit');
  holder.kill('SIGKILL');await exited;
  cache.store(root,{code,rows,cachedAt:cachedAt+2});
  assert.throws(()=>cache.store(root,{code,rows,cachedAt:cachedAt+1}));
  assert.equal(cache.read(root,code).stock.dataAudit.cachedAt,cachedAt+2);
});

test('repeated reads skip validation only for identical bytes, adapter, symbol and market day, with bounded retention',t=>{
  const {createPersistentResearchCache}=require('../src/strategy/persistent-research-cache');
  const root=temporary(t),rows=bars(),cachedAt=Date.now()-60000;
  let calls=0;
  const cache=createPersistentResearchCache((...args)=>{calls++;return require(adapters[0][2]).adaptCachedKline(...args);});
  const symbols=Array.from({length:33},(_,i)=>String(600000+i));
  for(const symbol of symbols)cache.store(root,{code:symbol,rows,cachedAt});
  calls=0;
  for(const symbol of symbols)cache.read(root,symbol,{now:cachedAt});
  assert.equal(calls,33);
  cache.read(root,symbols.at(-1),{now:cachedAt+1});
  cache.read(root,symbols.at(-1),{now:cachedAt+dayMs+1});
  assert.equal(calls,33);
  cache.read(root,symbols[0],{now:cachedAt+1});
  assert.equal(calls,34);
  cache.read(root,symbols[0],{now:cachedAt+dayMs});
  assert.equal(calls,35);
  const wrongCode='999999';
  fs.copyFileSync(path.join(root,symbols[0]+'.json'),path.join(root,wrongCode+'.json'));
  assert.equal(cache.read(root,wrongCode,{now:cachedAt}).stock,null);
});

test('actual protected disk-save and disk-scan retain receipt, basis, symbol, source and finality',async t=>{
  const vm=require('node:vm');
  const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
  const start=server.indexOf("  function validResearchScope(input,fields)"),end=server.indexOf('  // Explicit historical K-line refresh',start);
  assert.ok(start>0&&end>start);
  const dir=temporary(t),rows=bars(),cachedAt=Date.now()-10000,receivedAt=cachedAt-500;
  const snapshot={code,name:'test',rows,src:'simulated',frequency:'1d',adjust:'qfq',finalized:true,receivedAt};
  const cache=require(adapters[0][1]),state={klines:new Map([[code,snapshot]])};
  const context={u:new URL("http://localhost/api/research/disk-save"),require:require('node:module').createRequire(path.join(__dirname,'../server.js')),
    process:{env:{V6_RESEARCH_CACHE_DIR:dir}},S:state,_klineAt:new Map([[code,cachedAt]]),V6DiskCache:cache,
    requireEditor:(_,token)=>token==='editor',json:(_,out)=>out,saveWorkspaceScan:()=>{},
    isEditorReq:(_,token)=>token==='editor',stockObservationOptions:()=>({workspaceRoot:path.join(dir,'workspace')}),
    V6ResearchScan:require('../src/strategy/universe-scanner').scanUniverse,Date};
  const run=vm.runInNewContext('(function(req,res,p,body){'+server.slice(start,end)+'})',context);
  const invoke=async(suffix,token)=>{
    const res={writeHead(status){this.status=status;},end(raw){this.out=JSON.parse(raw);}};
    const direct=await run({method:'POST',__tok:token},res,'/api/research/disk-'+suffix,JSON.stringify({codes:[code]}));
    return res.out??direct;
  };
  assert.equal(await invoke('save','visitor'),undefined);
  assert.deepEqual(cache.list(dir),[]);
  assert.equal((await invoke('save','editor')).saved.length,1);
  const saved=fs.readFileSync(path.join(dir,code+'.json'),'utf8'),packet=JSON.parse(saved);
  assert.equal(packet.payload.adjust,'qfq');
  assert.equal(packet.payload.receivedAt,receivedAt);
  assert.equal(cache.read(dir,code).stock.feed.timestamp,receivedAt);
  assert.equal(cache.read(dir,code,{now:cachedAt-1}).stock,null);
  assert.equal((await invoke('scan','editor')).result.simulated,1);
  for(const fault of [{frequency:'5min'},{priceBasis:'hfq'},{complete:false},{receivedAt:cachedAt+1},{code:'600001'},
    {receivedAt:Date.now()-dayMs-5000}]){
    state.klines.set(code,{...snapshot,...fault});
    assert.equal((await invoke('save','editor')).skipped.length,1);
    assert.equal(fs.readFileSync(path.join(dir,code+'.json'),'utf8'),saved);
  }
  context._klineAt.set(code,cachedAt+100);
  state.klines.set(code,snapshot);
  assert.equal((await invoke('save','editor')).saved[0].cachedAt,cachedAt);
  assert.equal(fs.readFileSync(path.join(dir,code+'.json'),'utf8'),saved);
});
