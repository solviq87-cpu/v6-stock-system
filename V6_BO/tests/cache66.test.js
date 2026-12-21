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
 for(const change of [()=>delete k.rows[0].statusKnownAt,()=>k.adjust='qfq']){
  fs.unlinkSync(path.join(root,k.code+'.json'));
  Object.assign(k,sample());change();
  assert.equal(save().saved.length,1);
  assert.equal(execute('scan').accepted,1);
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
