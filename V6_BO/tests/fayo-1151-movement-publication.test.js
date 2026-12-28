'use strict';
// #168 / C38 / POOL08. Real producer and gate, with no transport or delivery.
const fs=require('node:fs'),vm=require('node:vm'),test=require('node:test'),assert=require('node:assert/strict');
const server=require.resolve('../server.js'),src=fs.readFileSync(server,'utf8');
const code=src.slice(src.indexOf('const ABMOVE_CACHE_MS ='),src.indexOf('// jz 轮：盘中强势票扫描'));
const {reviewQuoteSnapshotFields}=require('../src/core/recommendation-evidence-review');
const {intradayMoveEvidence}=require('../src/core/abnormal-move-evidence');
const now=Date.parse('2026-11-16T10:00:00+08:00'),at=now-1000,publishedAt=now-500;
const days=['2026-11-11','2026-11-12','2026-11-13','2026-11-16'];
const prior=date=>days[days.indexOf(date)-1];
function fixture(patch={}){
 let t=now,calls=0;
 const q={code:'600001',name:'同批研究样本',price:12.5,pct:2,amount:3e8,turnover:3,floatCap:8e9,
  priceBasis:'unadjusted',quoteSource:'tencent',preClose:10,quoteAt:at,receivedAt:publishedAt,
  tradeDate:days[3],volume:100,volumeUnit:'lots',canNotify:true,canTrade:true,...patch};
 const k={code:q.code,src:'tx',adjust:'qfq',frequency:'1d',receivedAt:now-360000,
  rows:days.slice(0,3).map(date=>({date,open:10,high:11,low:9,close:10,volume:500}))};
 k.sourceReceipt={quality:{revoked:false}};
 const S={stocks:[q],stocksAt:publishedAt,stocksVersion:'a'.repeat(64),klineRevision:1};
 class Clock extends Date{static now(){return t;}}
 const ctx=vm.createContext({S,Date:Clock,require:require('node:module').createRequire(server),
  A:{isJunkName:()=>false},capTooSmall:()=>false,sectorOfStock:()=>'',reviewSnapshotFields:s=>reviewQuoteSnapshotFields(s,t),
  prevTradeDay:d=>prior(d.slice(0,10)),isContinuousTrading:()=>true,console,setImmediate});
 const api=vm.runInContext(code+'\n({scan:scanAbnormalMove,project:abnormalMoveView,mobile:mobileAbnormalMove})',ctx);
 const f={q,k,S,ctx,...api,clock:value=>t=value,calls:()=>calls,afterRead:()=>{}};
 ctx.klineRows=async(id,n,{scanAudit:a})=>{
  calls++;a.reason='wrongSession';a.layer='memory';a.receivedAt=k.receivedAt;a.source=k.src;
  const read=ctx.intradayEndpoint(a.quote,k,t,a.publicationAt);
  if(read.reason)a.endpointReason=read.reason;else a.endpoint=read;
  await f.afterRead();
  return [];
 };
 f.read=()=>f.scan({cacheOnly:true});
 return f;
}
test('a crossed original quote or K receipt never becomes an active endpoint',async()=>{
 for(const patch of [{},{firstKnownAt:publishedAt},{quality:{revisedAt:publishedAt}},{expiresAt:now}]){
  const f=fixture(patch),result=await f.read();
  assert.equal(result.items.length,1);assert.equal(result.scanCoverage.evaluated,1);
  assert.equal((await f.read()).items.length,1);assert.equal(f.calls(),1);
 }
 for(const change of [
  f=>f.q.receivedAt++,
  f=>f.q.firstKnownAt=publishedAt+1,
  f=>f.q.quality={revisedAt:publishedAt+1},
  f=>f.q.feed={receivedAt:publishedAt+1},
  f=>f.q.sourceReceipt={quality:{knownAt:publishedAt+1}},
  f=>f.q.tradable=false,
  f=>f.q.isST=true,
  f=>f.q.riskBlocked=true,
  f=>f.q.quoteScreeningVeto=true,
  f=>f.k.quality={revisedAt:f.k.receivedAt+1},
  f=>f.k.asOf=f.k.receivedAt+1,
  f=>f.k.sourceReceipt={quality:{firstKnownAt:f.k.receivedAt+1}},
  f=>f.k.rows[0].feed={quality:{revoked:true}},
  f=>f.k.rows[1].feed={revoked:true},
  f=>f.k.rows[2].quality={firstKnownAt:f.k.receivedAt+1},
  f=>f.k.rows[2].validUntil=now-1,
  f=>f.k.rows[2].symbol='600002'
 ]){
  const f=fixture();change(f);
  const result=await f.read();
  assert.equal(result.items.length,0,String(change));assert.equal(result.total,null);
  assert.equal(result.scanCoverage.zeroHitsVerified,false);
 }
});
test('earliest declared expiry of a tick or its historical baseline bounds scan, cache, desktop and mobile',async()=>{
 const {poolStateResult,POOLS}=await import('../public/nova/market.js');
 const pool=POOLS.find(p=>p[0]==='movement');
 for(const edit of [
  f=>f.q.expiresAt=now,f=>f.q.feed={validUntil:now},f=>f.q.quality={expiresAt:now},
  f=>f.k.validUntil=now,f=>f.k.rows[1].feed={expiresAt:now},
  f=>f.k.sourceReceipt={validUntil:now},f=>f.q.feed={quality:{expiresAt:now}}
 ]){
  const f=fixture({validUntil:now+2000});edit(f);
  const r=await f.read();
  assert.equal(r.items.length,1,String(edit));assert.equal(r.validThrough,now,String(edit));
  assert.equal(r.items[0].historyEvidence.expiresAt,now);
  for(const kind of ['state','mobile']){
   const original=kind==='state'?r:f.mobile(r);
   assert.equal(f.project(original,kind,true,now).count,1);
   assert.equal(f.project(original,kind,true,now+1).status,'stale');
  }
  assert.equal(poolStateResult(pool,{abMove:r},now).items.length,1);
  assert.equal(poolStateResult(pool,{abMove:r},now+1).items.length,0);
  f.clock(now+1);
  const after=await f.read();
  assert.equal(after.items.length,0);assert.equal(after.total,null);
  const late=fixture();edit(late);late.afterRead=()=>late.clock(now+1);
  const expired=await late.read();
  assert.equal(expired.items.length,0);assert.equal(expired.total,null);
  assert.equal(expired.scanCoverage.endpointExcluded.expiredWhileScanning,1);
 }
});
test('same-array mutations before activation and on cache hits with unchanged revision hold the previous observation',async()=>{
 for(const edit of [
  f=>f.S.stocks.push({...f.q}),
  f=>f.q.quality={withdrawn:true},
  f=>f.S.stocks[0]={...f.q,price:11.4},
  f=>f.k.rows[0].feed={revoked:true},
  f=>f.k.sourceReceipt.quality.revoked=true,
  f=>f.k.rows[1]={...f.k.rows[1],close:11}
 ]){
  const late=fixture();late.afterRead=()=>edit(late);
  const changed=await late.read();
  assert.equal(changed.status,'computing',String(edit));assert.equal(changed.count,null);
  const f=fixture(),original=await f.read();
  edit(f);
  for(const kind of ['state','mobile']){
   const previous=kind==='state'?original:f.mobile(original);
   const r=f.project(previous,kind,true,now);
   assert.equal(r.status,'stale',String(edit));assert.equal(r.previousObservation,previous);
   assert.equal(f.project(previous,kind,false,now),previous);
  }
  assert.equal((await f.read()).count,null);
 }
});
test('a shortened quote deadline never crosses noon, and daily history keeps its own observation cutoff',()=>{
 const f=fixture(),t=Date.parse('2026-11-16T11:29:59+08:00');
 const q={...f.q,quoteAt:t,receivedAt:t};
 const ok=intradayMoveEvidence(q,f.k,{now:t,previous:prior,continuous:()=>true});
 assert.equal(ok.expiresAt,t+999);
 assert.equal(intradayMoveEvidence(q,f.k,{now:t,previous:prior,continuous:()=>true,publicationAt:t-1}).reason,'unusableQuote');
});
test('the active pool and 22-pool board reject contradictory timing, permission, receipt and price projections',async()=>{
 const {poolStateResult,POOLS}=await import('../public/nova/market.js');
 const {poolBoard}=await import('../public/nova/muse-wiring-shell.mjs');
 const pool=POOLS.find(p=>p[0]==='movement');
 const source=JSON.parse(JSON.stringify(await fixture().read()));
 const read=(edit=()=>{},time=now)=>{
  const state={snapshotDay:days[3],stocksAt:publishedAt,stocksVersion:'a'.repeat(64),abMove:structuredClone(source)};
  const row=state.abMove.items[0];edit(row,state,state.abMove);
  return [poolStateResult(pool,state,time).items.length,
   poolBoard({'/api/state':state},'edit',{now:time}).find(p=>p.id==='movement').state];
 };
 assert.deepEqual(read(),[1,'ready']);
 for(const edit of [
  r=>r.price++,r=>r.historyEvidence.endQuoteAt++,r=>r.historyEvidence.receivedAt=at+1,
  r=>r.receivedAt=publishedAt+1,r=>r.feed={knownAt:publishedAt+1},r=>r.quality={withdrawn:true},
  r=>r.feed={quality:{knownAt:publishedAt+1}},
  r=>r.sourceReceipt={quality:{withdrawn:true}},
  r=>r.historyEvidence.asOf=r.historyEvidence.receivedAt+1,
  r=>r.historyEvidence.sourceReceipt={knownAt:r.historyEvidence.receivedAt+1},
  r=>r.canNotify=false,r=>r.feed={status:'revoked'},r=>r.historyEvidence.endPrice++,
  r=>r.historyEvidence.code='600005',r=>r.gain--,r=>r.status='near',
  (r,s)=>s.stocksVersion='b'.repeat(64),(r,s)=>s.stocksAt++,(r,s,p)=>p.count++,
  (r,s,p)=>p.startedAt=publishedAt-1
 ])assert.deepEqual(read(edit),[0,'missing'],String(edit));
 assert.deepEqual(read(r=>r.feed={validUntil:now}),[1,'ready']);
 assert.deepEqual(read(r=>r.feed={validUntil:now},now+1),[0,'missing']);
});

test('a finished batch preserves the original evaluation but never renews its published coverage',async()=>{
 const {createMarketBatchEvidence}=require('../src/core/market-batch-evidence');
 for(const change of [f=>f.k.quality={withdrawn:true},f=>f.k.rows[2].close=11,()=>{}]){
  const f=fixture(),q=f.q;
  f.k.rows[0].feed={expiresAt:now+1};
  const work=createMarketBatchEvidence({clock:()=>now,active:()=>true,candidates:()=>[],prior:()=>null,readFunds:()=>null,
   readHistory:()=>new Map(),movement:{candidate:()=>true,evaluate(){
    const e=intradayMoveEvidence(q,f.k,{now,previous:prior,continuous:()=>true,watch:true});
    return {hit:true,inputsCurrent:e.inputsCurrent,expiresAt:e.expiresAt};
   }}});
  const roster={day:q.tradeDate,codes:new Set([q.code]),receivedAt:publishedAt};
  await work.onBatch([q]);await work.finish();
  const report=t=>work.commit([q],f.S.stocksVersion,t,roster).result.movement;
  assert.equal(report(now+1).publication.evaluated,1);
  assert.equal(report(now+2).publication.evaluated,0);
  assert.equal(report(now+2).publication.hits,null);
  const before=JSON.stringify(f.k);
  change(f);
  const next=report(now+1);
  assert.equal(next.evaluated,1);assert.equal(next.hits,1);
  assert.equal(next.publication.evaluated,before===JSON.stringify(f.k)?1:0);
 }
});

test('a settled daily observation is independent of the expired current-price permission',()=>{
 const {dailyMoveObservation}=require('../src/core/abnormal-move-evidence');
 const f=fixture(),post=Date.parse(days[3]+'T15:30:00+08:00');
 f.k.rows.push({...f.k.rows[2],date:days[3],close:12.5});
 f.k.receivedAt=now;
 const active=dailyMoveObservation(f.k,{...f.q,validUntil:now},publishedAt,now);
 assert.equal(active.until,now);
 assert.equal(dailyMoveObservation(f.k,{...f.q,knownAt:publishedAt+1},publishedAt,now).reason,'quoteMismatch');
 assert.equal(dailyMoveObservation(f.k,{...f.q,expiresAt:now-1},publishedAt,now).reason,'quoteMismatch');
 f.k.receivedAt=post-1000;
 const prior=dailyMoveObservation(f.k,{...f.q,canNotify:false,canTrade:false,expiresAt:now-1},publishedAt,post);
 assert.equal(prior.reason,undefined);assert.equal(prior.until,undefined);assert.equal(prior.inputsCurrent(),true);
 f.k.rows[2].quality={withdrawn:true};
 assert.equal(prior.inputsCurrent(),false);
 assert.equal(dailyMoveObservation(f.k,f.q,publishedAt,post).reason,'invalidHistory');
});
