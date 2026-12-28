import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {quantUniverse,quantCoverage} from '../src/core/candidate-scan-coverage.js';
import {createV6MatchesSnapshotStore} from '../src/core/v6-matches-snapshot.js';
import {poolBoard} from '../public/nova/muse-wiring-shell.mjs';
import {poolReportedCount} from '../public/nova/pool-receipt.mjs';
import {dispatchP1a} from '../public/nova/muse-p1a-closeout.mjs';
import {adaptPoolBoard07} from '../public/nova/muse-batch72-wire07.mjs';
// Reuse the production scanner harnesses and original models. Legacy test
// files are read-only and are replayed separately on their origin commit.
const req=createRequire(import.meta.url);
function harness(file,names){
 const target=req.resolve(file),src=fs.readFileSync(target,'utf8'),end=src.indexOf("\ntest('");assert.ok(end>0);
 return Function('require','__dirname',src.slice(0,end)+'\nreturn {'+names+'}')(createRequire(target),path.dirname(target));
}
const wash=harness('./fayo-1151-wash-receipt.test.js','setup,stock,second,day,sessionDay');
const momentum=harness('./fayo-1151-momentum-receipt.test.js','scanner,tick,join,day');
const source=fs.readFileSync(new URL('./market-quant-publication.test.mjs',import.meta.url),'utf8');
const quant=Function('assert','quantUniverse','quantCoverage','createV6MatchesSnapshotStore',
 source.slice(source.indexOf('const day='),source.indexOf('const archive='))+
 source.slice(source.indexOf('function scan('),source.indexOf('const count='))+'\nreturn {scan,day};')(
 assert,quantUniverse,quantCoverage,createV6MatchesSnapshotStore);
const read=(id,payload,day)=>poolBoard(payload,'edit',{expectDay:day}).find(p=>p.id===id);
const record=(id,payload,day)=>dispatchP1a(id,payload,{tradeDay:day,role:'edit'});
const wire=(payload,day)=>adaptPoolBoard07(payload,'view',{expectDay:day}).input.c03Pools.find(p=>p.pool==='量化发现');
test('POOL02 the bound count and 100 reviewed securities travel independently of page size',()=>{
 const {day}=quant,{quant:q}=quant.scan(62),payload={'/api/quant-picks':q};
 const visible=read('quant',payload,day),raw=record('POOL02',payload,day);
 assert.equal(visible.rows.length,50);assert.equal(visible.meta.reportedCount,62);
 assert.equal(visible.meta.totalScanned,100);assert.equal(wire(payload,day).totalScanned,100);
 assert.equal(raw.denominatorSupply?.value,100);
 assert.ok(raw.derivedFields.includes('denominator<=poolBoardRow.meta.totalScanned'));
});
test('POOL02 unbound, substituted and revoked source numbers cannot return via the original route',t=>{
 const {day}=quant,{quant:q}=quant.scan(62);
 const rows=[{code:'600001',day}],failures=[];
 for(const [label,data] of Object.entries({
  naked:{day,totalScanned:5582,items:rows},
  legacy:{tradeDate:day,totalScanned:321,rows},
  fallback:{items:rows,count:1,boardFallback:true,snapshotDay:day.replaceAll('-','')},
  badVersion:{...q,stockSnapshotVersion:'9'.repeat(64)},
  fallbackWrong:{...q,boardFallback:true},
  changed:{...q,totalScanned:50},
  withdrawn:{...q,withdrawn:true},
  revoked:{...q,revoked:true},
  nested:{...q,feed:{quality:{revoked:true}}},
  scope:{...q,scanCoverage:{...q.scanCoverage,sourceReceipt:{quality:{withdrawn:true}}}}
 })){
  const payload={'/api/quant-picks':data};
  const seen=read('quant',payload,day),raw=record('POOL02',payload,day);
  if(seen.meta?.reportedCount!=null)failures.push(label+':count');
  if(seen.meta?.totalScanned!=null||wire(payload,day).totalScanned!=null)failures.push(label+':scope');
  if(raw.denominatorSupply!=null)failures.push(label+':upstream');
  if(label==='fallback'&&!/板块兜底/.test(seen.label))failures.push(label+':caption');
 }
 t.diagnostic(JSON.stringify(failures));assert.deepEqual(failures,[]);
});
test('POOL04 and POOL20 require the actual speed and wash publication receipts for a current total',async t=>{
 const d1=await momentum.scanner([momentum.join(),momentum.tick('600002',{speed:null,speedStatus:'missing'})])();
 const d2=structuredClone(await wash.setup({stocks:[wash.stock(),wash.second()]}).scan());
 d2.snapshotDay=wash.sessionDay;d2.items=d2.items.slice(0,1);
 const failures=[];
 for(const [id,route,key,day,d,total] of [['intraday','/api/intraday-strong','momentumScope',momentum.day,d1,1],
  ['wash','/api/wash-trend','washCoverage',wash.day,d2,2]]){
  const archive={day,state:'live'};
  assert.equal(poolReportedCount(d,id,archive),total);
  const active=read(id,{[route]:d},day);assert.equal(active.meta?.reportedCount,total,id);
  assert.equal(active.rows.length,1);
  for(const [label,bad] of Object.entries({
   legacy:{snapshotDay:day,items:[{code:'600001'}],count:12,...(id==='wash'?{washCoverage:{matched:14}}:{})},
   noScope:{...d,[key]:undefined},revoked:{...d,revoked:true},
   nested:{...d,sourceReceipt:{quality:{withdrawn:true}}},
   row:{...d,items:[{...d.items[0],feed:{quality:{revoked:true}}}]},
   scope:{...d,[key]:{...d[key],feed:{quality:{withdrawn:true}}}}
  })){
   if(poolReportedCount(bad,id,archive)!=null)failures.push(id+':direct:'+label);
   if(read(id,{[route]:bad},day).meta?.reportedCount!=null)failures.push(id+':catalogue:'+label);
  }
 }
 t.diagnostic(JSON.stringify(failures));assert.deepEqual(failures,[]);
});
test('POOL10 a bare flag is not a dated focus observation, including alongside rejected rows',()=>{
 const row={code:'600001',focused:true};
 for(const others of [[],[{code:'600002',focused:true,revoked:true},{code:'600003',focused:true,status:'error'}]]){
  assert.equal(read('focused',{'/api/state':{dashboard:{rows:[row,...others]}}}).count,null);
  const day='2026-12-21',at=Date.parse(day+'T10:00:00+08:00');
  const sample={...row,tradeDate:day,price:10,quoteAt:at-800,receivedAt:at-500,quoteSource:'tencent',priceBasis:'unadjusted'};
  const state={marketClock:{trading:true,day},dashboard:{snapshotDay:day,snapshotVersion:'a'.repeat(64),observedAt:at,rows:[sample,...others]}};
  const view=read('focused',{'/api/state':state},day);
  assert.equal(view.count,1);assert.equal(view.rows[0].code,row.code);
 }
});
test('POOL20 the historical cost estimate and notification status cannot grant permissions or hide a denial',async t=>{
 const d=structuredClone(await wash.setup({stocks:[wash.stock(),wash.second()]}).scan());
 d.snapshotDay=wash.sessionDay;
 const view=data=>read('wash',{'/api/wash-trend':data},wash.day),before=structuredClone(d);
 const good=view(d);
 assert.equal(good.meta?.reportedCount,2);assert.equal(good.count,2);
 assert.equal(good.rows[0].repairSignal.canTrade,false);assert.equal(good.rows[0].repairSignal.canNotify,false);
 assert.equal(good.rows[0].repairSignal.researchStatus,'unverified');
 assert.equal(good.rows[0].repairSignal.volumeProfile.hypotheticalCost.status,'unavailable');
 assert.deepEqual(d,before);
 const leaked=[];
 for(const [name,mutate] of Object.entries({
  envelope:p=>{p.denied=true;},
  parent:p=>{p.washCoverage.denied=true;},
  notice:p=>{p.repairNotificationStatus='rejected';},
  notify:p=>{p.items[0].repairSignal.canNotify=true;},
  trade:p=>{p.items[0].repairSignal.canTrade=true;},
  study:p=>{p.items[0].repairSignal.researchStatus='revoked';},
  row:p=>{p.items[0].repairSignal.revoked=true;},
  nested:p=>{p.items[0].repairSignal.sourceReceipt={quality:{withdrawn:true}};},
  cost:p=>{p.items[0].repairSignal.volumeProfile.hypotheticalCost.actualCost=true;},
  permission:p=>{p.items[0].repairSignal.volumeProfile.hypotheticalCost.denied=true;},
  hidden:p=>Object.defineProperty(p,'denied',{value:true}),
  inherited:p=>Object.setPrototypeOf(p,{denied:true}),
  hiddenRow:p=>Object.defineProperty(p.items[0].repairSignal,'denied',{value:true}),
  list:p=>Object.defineProperty(p.repairSignals,'denied',{value:true})
 })){
  const data=structuredClone(d);mutate(data);
  const result=view(data);
  if(result.meta?.reportedCount!=null||result.count!=null)leaked.push(name);
 }
 t.diagnostic(JSON.stringify(leaked));assert.deepEqual(leaked,[]);
});
