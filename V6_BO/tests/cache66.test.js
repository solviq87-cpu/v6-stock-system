'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {adaptMemoryResearch,adaptCachedKline}=require('../src/strategy/cached-kline-adapter');
const {scanUniverse}=require('../src/strategy/universe-scanner');
const {ledgerBacktest}=require('../src/strategy/position-ledger-backtest');
const now=Date.parse('2026-12-18T17:00:00+08:00');
function sample(){
 const rows=[];
 for(let time=Date.parse('2026-11-09T16:00:00+08:00');time<now;time+=86400000){
  if([0,6].includes(new Date(time).getUTCDay()))continue;
  rows.push({date:new Date(time).toISOString().slice(0,10),open:10,high:11,low:9,close:10,volume:1000,
   knownAt:time,statusKnownAt:time-7*3600000,isST:false,suspended:false,tradable:true});
 }
 return {src:'tx',code:'600519',receivedAt:now-1000,adjust:'unadjusted',rows};
}
const run=(k,ledger=true)=>adaptMemoryResearch('600519',k,{now,cachedAt:now,ledger});
test('memory scan respects raw or qfq evidence and latest risk, without changing chart cache contract',()=>{
 const k=sample();
 assert.equal(adaptCachedKline('600519',k,{now,cachedAt:now}).stock,null);
 k.rows.at(-1).isST=true;
 for(const adjust of ['qfq','unadjusted']){
  const {stock}=run({...k,adjust},false);
  assert.equal(stock.priceBasis,adjust);
  assert.equal(stock.dataAudit.provider,'tx');
  assert.equal(stock.dataAudit.verifiedLive,false);
  assert.equal(stock.feed.timestamp,k.receivedAt);
  assert.equal(stock.bars[0].isST,false);
  assert.equal(stock.isST,true);
  assert.equal(scanUniverse({stocks:[stock],now}).items[0].tradable,false);
 }
 assert.equal(run({...k,isST:false},false).stock,null);
 assert.equal(run({...k,adjust:'hfq'},false).stock,null);
 assert.equal(run({...k,adjust:undefined},false).stock.priceBasis,undefined);
});
test('memory ledger retains original per-day status and price clocks',()=>{
 const k=sample();
 const {stock,error}=run(k);
 assert.equal(error,null);
 assert.equal(stock.bars[0].knownAt,k.rows[0].knownAt);
 assert.equal(stock.bars[1].statusKnownAt,k.rows[1].statusKnownAt);
 const {historicalEvidence:e}=ledgerBacktest({stocks:[stock],strictHistoricalStatus:true}).dataProvenance;
 assert.equal(e.strictHistoricalStatus,true);
 assert.equal(e.priceBasis,'declared-unadjusted');
 assert.equal(e.securityStatus,'bar-declared-unverified');
});
test('cache writes do not certify source, raw prices, daily status, or point-in-time knowledge',()=>{
 for(const corrupt of [
  k=>delete k.src,k=>delete k.receivedAt,k=>k.rows[0].src='em',k=>k.provider='eastmoney',k=>k.feed={adjust:'qfq'},
  k=>k.adjust='qfq',k=>delete k.adjust,k=>k.rows[1].priceBasis='qfq',
  k=>k.rows[1].priceAdjustment={mode:'unadjusted',provider:'eastmoney-public-history-fqt-1'},
  k=>{k.tradable=true;delete k.rows[0].tradable;},
  k=>k.rows[0].suspended=true,k=>delete k.rows[0].knownAt,
  k=>k.rows[0].priceKnownAt=k.receivedAt,k=>k.rows[0].statusKnownAt=k.receivedAt,
  k=>k.rows[0].knownAt=k.receivedAt,k=>k.rows[0].limitPct=10
 ]){
  const k=sample();corrupt(k);
  assert.equal(run(k).stock,null,String(corrupt));
 }
});

test('FN106/109 strict disk and memory ledger preserve identical daily evidence after a scan',t=>{
 const fs=require('node:fs'),path=require('node:path');
 const {runDiskOperation,snapshotInputs}=require('../src/server/research-disk-operations');
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'strict-disk-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 t.mock.method(Date,'now',()=>now);
 const k=sample(),codes=[k.code],p={root,codes};
 const execute=(operation,extra={})=>runDiskOperation({...p,operation,...extra},
   {now,beforeCommit:()=>true,saveScreen:()=>null});
 const save=()=>execute('save',{entries:snapshotInputs(codes,new Map([[k.code,k]]),new Map([[k.code,now]]))});
 assert.equal(save().saved.length,1);
 assert.equal(execute('scan').accepted,1);
 const disk=execute('ledger');
 assert.ok(disk.ok,disk.error);
 const memory=ledgerBacktest({stocks:[run(k).stock],start:27,topN:3,strictHistoricalStatus:true});
 assert.deepEqual(disk.result.dataProvenance,memory.dataProvenance);
 assert.deepEqual(disk.result.equity,memory.equity);
 assert.equal(disk.result.dataProvenance.historicalEvidence.strictHistoricalStatus,true);
 for(const change of [()=>delete k.rows[0].statusKnownAt,()=>k.adjust='qfq',()=>k.rows[2].limitUpPrice=11,
  ()=>Object.assign(k.rows[2],{limitReferencePrice:10,limitKnownAt:k.rows[2].knownAt})]){
  fs.unlinkSync(path.join(root,k.code+'.json'));
  Object.assign(k,sample());change();
  assert.equal(save().saved.length,1);
  assert.equal(execute('scan').accepted,1);
  assert.equal(run(k).stock,null);
  const denied=execute('ledger');
  assert.equal(denied.ok,false);assert.equal(denied.result,undefined);
 }
});

test('cache access time cannot manufacture a research observation or replace a dated source',t=>{
 const fs=require('node:fs'),path=require('node:path');
 const {runDiskOperation,snapshotInputs}=require('../src/server/research-disk-operations');
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'research-received-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 t.mock.method(Date,'now',()=>now);
 const k=sample(),codes=[k.code],execute=(operation,entries)=>runDiskOperation(
  {root,codes,operation,entries},{now,beforeCommit:()=>true,saveScreen:()=>null});
 const save=at=>execute('save',snapshotInputs(codes,new Map([[k.code,k]]),new Map([[k.code,at]])));
 const original=k.receivedAt;
 assert.equal(save(original+1).saved.length,1);
 const file=path.join(root,k.code+'.json'),bytes=fs.readFileSync(file);
 delete k.receivedAt;
 assert.equal(run(k,false).stock,null);
 assert.equal(save(now).saved.length,0);
 assert.deepEqual(fs.readFileSync(file),bytes);
 assert.equal(execute('scan').cacheEvidence[0].observedAt,original);
 k.observedAt=original;
 assert.equal(run(k,false).stock.feed.timestamp,original);
 assert.equal(run({...k,observedAt:now-86400001},false).stock,null);
});

test('first observation is not inferred from batch time and late bars never qualify for the strict ledger',()=>{
 const {runInputOperation,cacheInputs}=require('../src/server/research-disk-operations');
 const {validateUpload}=require('../src/strategy/research-upload-validator');
 const k=sample();
 k.rows[0].firstObservedAt=k.rows[0].knownAt;
 k.rows[1].firstObservedAt=k.receivedAt;
 const stock=run(k,false).stock;
 const options={stocks:[stock]};
 assert.equal(run(k).stock,null);
 const beforeCommit=()=>true;
 let saves=0;
 const read=()=>runInputOperation({operation:'scan',options,metadata:{
    provenance:'server-memory-cache-unverified',cacheEvidence:cacheInputs(options.stocks)
 }},{beforeCommit,saveScreen:()=>++saves});
 const scan=read();
 assert.ok(scan.ok,scan.error);
 assert.deepEqual(scan.cacheEvidence[0].firstObservations,{sameDay:1,late:1,missing:k.rows.length-2});
 for(const at of [k.receivedAt+1,k.rows[0].knownAt-3600000,0]){
  k.rows[0].firstObservedAt=at;
  assert.equal(run(k,false).stock,null);
  stock.bars[0].firstObservedAt=at;
  assert.match(validateUpload(options,{now}),/首次观测/);
  assert.equal(read().ok,false);
 }
 assert.equal(saves,1);
});
test('snapshot projection cannot launder withdrawals or future clocks into a published cache',t=>{
 const fs=require('node:fs'),path=require('node:path');
 const {snapshotInputs}=require('../src/server/research-disk-operations');
 const {createPersistentResearchCache}=require('../src/strategy/persistent-research-cache');
 const k=sample(),storage=createPersistentResearchCache(adaptMemoryResearch);
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'clock-receipt-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 t.mock.method(Date,'now',()=>now);
 const save=snapshot=>storage.store(root,{code:k.code,snapshot,cachedAt:now,origin:'imported'});
 save(k);
 const file=path.join(root,k.code+'.json'),bytes=fs.readFileSync(file);
 for(const patch of [{retracted:true},{sourceConflict:true},{revokedAt:now-3000},{firstObservedAt:now-1},{knownAt:now+1}]){
  const copy={...k,...patch};
  assert.equal(snapshotInputs([k.code],new Map([[k.code,copy]]),new Map([[k.code,now]]))[0].invalid,true);
  assert.throws(()=>save(copy),/原始缓存/);
  assert.deepEqual(fs.readFileSync(file),bytes);
 }
});

test('scan retains exact share counts across memory and disk without re-rounding lots',()=>{
 const {snapshotInputs,cacheInputs}=require('../src/server/research-disk-operations');
 const k={...sample(),volumeUnit:'lots',sharesPerLot:100};
 const last=k.rows.at(-1);
 last.reportedVolumeShares=99997;
 const original=structuredClone(k);
 const stock=run(k,false).stock;
 assert.equal(stock.bars.at(-1).volumeShares,99997);
 assert.equal(stock.bars.at(-1).volume,999.97);
 const patterns=bars=>require('../src/strategy/a-share-patterns').detectPatterns({...stock,bars});
 assert.equal(patterns(stock.bars).checks.length,17);
 for(const change of [{volumeShares:99998},{volumeShares:null},{volumeUnit:'shares'},{sharesPerLot:10},{volume:1000}]){
  const bars=structuredClone(stock.bars);
  Object.assign(bars.at(-1),change);
  assert.equal(patterns(bars).usable,false);
 }
 assert.equal(cacheInputs([stock])[0].lastVolumeShares,99997);
 const [item]=snapshotInputs([k.code],new Map([[k.code,k]]),new Map([[k.code,now]]));
 assert.equal(item.snapshot.volumeUnit,'lots');
 assert.equal(item.snapshot.sharesPerLot,100);
 assert.deepEqual(k,original);
 for(const invalid of [{reportedVolumeShares:99900},{reportedVolumeShares:-1},{volumeUnit:'shares'},{volumeStatus:'conflict'}])
  assert.equal(run({...k,rows:[...k.rows.slice(0,-1),{...last,...invalid}]},false).stock,null);
 assert.equal(run({...k,volumeUnit:undefined},false).stock,null);
 assert.equal(run({...k,sharesPerLot:10},false).stock,null);
 last.volume=0;last.reportedVolumeShares=0;
 assert.equal(cacheInputs([run(k,false).stock])[0].lastVolumeShares,0);
});

test('same receipt can prepend older sessions only with unchanged source, metadata and suffix',t=>{
 const fs=require('node:fs'),path=require('node:path');
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'research-widen-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const cache=require('../src/strategy/persistent-research-cache').createPersistentResearchCache(adaptMemoryResearch);
 const original={...sample(),receivedAt:Date.now()-5000,volumeUnit:'lots',sharesPerLot:100};
 const short={...original,rows:original.rows.slice(-27)};
 const write=snapshot=>cache.store(root,{code:original.code,snapshot,cachedAt:original.receivedAt+100});
 const read=()=>JSON.parse(fs.readFileSync(path.join(root,original.code+'.json')));
 const saved=write(short);
 const changes=structuredClone(original);
 changes.rows.at(-2).volume++;
 for(const attempt of [changes,{...original,src:'ths'},{...original,name:'other'}]){
  assert.throws(()=>write(attempt),/冲突/);
  assert.equal(read().hash,saved.hash);
 }
 const extended=write(original);
 assert.equal(extended.bars,original.rows.length);
 assert.deepEqual(read().payload.rows,original.rows);
 assert.throws(()=>write(short),/冲突/);
 assert.equal(read().hash,extended.hash);
});

test('disk projection preserves latest safety flags and rejects contradictory provider or flag before save',t=>{
 const fs=require('node:fs'),path=require('node:path');
 const {snapshotInputs,runDiskOperation}=require('../src/server/research-disk-operations');
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'cache-flags-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 t.mock.method(Date,'now',()=>now);
 const k={...sample(),adjust:'qfq',provider:'tencent',isST:true,tradable:false};
 const codes=[k.code],execute=(operation,extra={})=>runDiskOperation({root,codes,operation,...extra},
  {now,beforeCommit:()=>true,saveScreen:()=>null});
 const save=()=>execute('save',{entries:snapshotInputs(codes,new Map([[k.code,k]]),new Map([[k.code,now]]))});
 assert.equal(run(k,false).stock,null);
 assert.equal(save().saved.length,0);
 delete k.rows.at(-1).isST;
 delete k.rows.at(-1).tradable;
 k.provider='eastmoney';
 assert.equal(run(k,false).stock,null);
 assert.equal(save().saved.length,0);
 k.provider='tencent';
 k.isST=null;
 assert.equal(save().saved.length,0);
 k.isST=true;
 assert.equal(save().saved.length,1);
 const disk=execute('scan').result.items[0];
 const memory=scanUniverse({stocks:[run(k,false).stock],now}).items[0];
 assert.equal(memory.blockedBySafety,true);
 assert.equal(disk.blockedBySafety,memory.blockedBySafety);
 assert.equal(disk.tradable,false);
});

test('archive and chart receipts cannot overwrite each other or displace a selected chart',t=>{
 t.mock.method(Date,'now',()=>now);
 const fs=require('node:fs'),path=require('node:path');
 const {snapshotInputs}=require('../src/server/research-disk-operations');
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'cache-basis-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const cache=require('../src/strategy/persistent-research-cache').createPersistentResearchCache(adaptMemoryResearch);
 const chart={...sample(),adjust:'qfq'},archive={...sample(),originalArchive:true,observationHash:'a'.repeat(64),volumeUnit:'shares'};
 const code=chart.code;
 const selected=snapshotInputs([code],new Map([[code,chart]]),new Map([[code,now]]),{cachedDaily:()=>assert.fail()});
 assert.equal(selected[0].snapshot.adjust,'qfq');
 for(const [a,b] of [[chart,archive],[archive,chart]]){
  const file=path.join(root,code+'.json');
  const put=snapshot=>cache.store(root,{code,snapshot,cachedAt:snapshot.receivedAt,origin:'imported'},{now});
  put(a);
  const bytes=fs.readFileSync(file);
  assert.throws(()=>put({...b,receivedAt:now}),/不覆盖/);
  assert.deepEqual(fs.readFileSync(file),bytes);
  fs.unlinkSync(file);
 }
});
