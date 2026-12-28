'use strict';
// #168 C03 POOL21. The full original pool is the denominator. Separately,
// one bad relay candidate does not void another, independently observed one.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs');
const {fixture,day,compact,stamp,now,receivedAt,code,observedAt,priorAt}=require('./helpers/fayo-1151-preseal-fixture');
const {currentClosedLimitPool,currentRelayRows}=require('../src/core/learning-outcome-integrity');
const {auctionReviewScope}=require('../src/core/auction-review-read');
const {createOpenFixture}=require('./helpers/v6-studio-fixture');
const closed=f=>currentClosedLimitPool(f.S,compact,now);
const relays=f=>currentRelayRows('yier',[f.card],f.S,compact,now);
test('preseal uses the whole original dated pool, distinct events and strictly prior discoveries',async()=>{
 const {presealFacts,poolExpiry}=await import('../public/nova/market.js');
 const f=fixture(3);
 f.S.ztSentLog.push({code:'600002',at:observedAt,type:'surge'},{code:'600003',at:priorAt,type:'rush'},
  {code:'600003',at:observedAt+5,type:'seal'});
 f.receipt.sourceReceipt={quality:{validUntil:now}};
 const data=f.read();
 assert.deepEqual(f.rows.map(r=>[r.mktCap/1e8,r.floatCap/1e8]),[[29,26],[200,26],[500,26]]);
 assert.deepEqual([data.preN,data.sealedN,data.preRate],[1,3,33.3]);
 assert.deepEqual(data.presealScope,{day,providerRows:3,supplemented:0,eventStocks:3,poolEventStocks:2,priorStocks:1,validUntil:now});
 assert.equal(data.items.find(x=>x.code===code).priorAt,priorAt);
 assert.equal(data.items.filter(x=>x.priorAt).length,1);
 assert.equal(data.items.find(x=>x.code==='600003').inPool,false);
 assert.equal(data.items.find(x=>x.code==='600002').priorAt,null);
 assert.match(presealFacts(data).summary,/在池 3 只.*发现 1 只.*33.3%/);
 assert.match(presealFacts(data).source,/留档 3 只，其中在池 2 只/);
 assert.equal(poolExpiry('preseal',data,now).deadline,now+1);
 assert.throws(()=>poolExpiry('preseal',data,now+1),/已过期/);
 assert.equal(poolExpiry('preseal',{...data,marketFrozen:true},now+1),null);
 assert.equal(closed(f),true);assert.deepEqual(relays(f),[f.card]);
 f.receipt.sourceReceipt.quality.validUntil--;
 assert.equal(f.read().sealedN,null);assert.equal(closed(f),false);assert.deepEqual(relays(f),[]);
});
test('receipt disagreement holds the entire denominator and only the affected relay',()=>{
 for(const layer of ['row','receipt','researchEvidence','poolEvidence','factEvidence']){
  for(const fault of [{feed:{quality:{revoked:true}}},{sourceReceipt:{sourceConflict:true}},
    {sourceReceipt:{quality:{firstKnownAt:receivedAt+1}}},{currentSourceConfirmed:false},
    {batchId:4},{asOf:receivedAt+1},{expiresAt:now-1},{quality:{publishedAt:receivedAt+1}}]){
   const f=fixture(3);
   Object.assign(f[layer]||f.row[layer],fault);
   const data=f.read();
   assert.deepEqual([data.preN,data.sealedN,data.preRate,data.items.length],[null,null,null,0],layer);
   assert.equal(closed(f),false);assert.deepEqual(relays(f),[]);
  }
 }
 for(const edit of [f=>f.S.ztPool.push({...f.row}),f=>f.row.firstSeal='151000',f=>f.row.symbol='600001',
  f=>f.row.researchEvidence.receivedAt--,f=>f.row.factEvidence.observedAt--,
  f=>f.row.poolEvidence.requestedDay='20261113',f=>f.row.factEvidence.source='other']){
  const f=fixture(3);edit(f);
  assert.equal(f.read().sealedN,null);assert.equal(closed(f),false);assert.deepEqual(relays(f),[]);
  const other={...f.card,code:'600001'};f.rows[1].limitUpCount=2;other.level=2;
  assert.deepEqual(currentRelayRows('lianban',[f.card,other],f.S,day,now),[other]);
  assert.deepEqual(currentRelayRows('lianban',[other,other],f.S,day,now),[]);
 }
});
test('a failed retry preserves dated inspection only, and a supplementary close cannot invent first-seal time',()=>{
 const f=fixture();
 f.S.ztPoolFetchOk=false;
 f.S.ztPoolSourceStatus={status:'unavailable',requestedTradeDate:day,receivedAt:now};
 const data=f.read();
 assert.equal(data.sourceRecheckPending,true);assert.equal(data.asOf,receivedAt);
 assert.equal(data.preN,1);assert.equal(closed(f),false);assert.deepEqual(relays(f),[]);
 f.rows[0]={code,src:'derive',price:11,limitUpCount:1,quoteSource:'tencent',tradeDate:day,
  receivedAt,quoteAt:stamp('15:00'),firstSeal:'095000',
  researchEvidence:{source:'tencent',receivedAt,tradeDate:day}};
 f.card.researchEvidence={...f.rows[0].researchEvidence};
 const derived=f.read();
 assert.equal(derived.presealScope.supplemented,1);assert.equal(derived.items[0].firstSealAt,null);
 assert.equal(derived.preN,0);assert.equal(closed(f),true);assert.equal(relays(f).length,1);
 f.S.ztSentLog.push({type:'seal',at:observedAt,code});
 assert.equal(f.read().preN,1);
 f.S.ztSentLog[0].quality={firstKnownAt:priorAt+1};
 assert.equal(f.read().preN,0);
 f.S.ztSentLog[0].quality={validUntil:priorAt};
 assert.equal(f.read().preN,1);
 f.rows[0].quoteAt=stamp('14:59');assert.equal(closed(f),false);assert.deepEqual(relays(f),[]);
});
test('original auction receipts keep their first classification and may be independently withdrawn',()=>{
 const f=fixture();f.S.ztSentLog=[];
 const at=stamp('09:25');
 const event={date:compact,code,auctionSignalEvidence:{kind:'provider-opening-field-before-continuous',
  phase:3,status:'observed-unverified',source:'tencent',quoteAt:at,receivedAt:at+500,
  observedAt:at+1000,recordedAt:at+2000,price:10}};
 f.auctions.push(event);
 assert.equal(auctionReviewScope(event,now),'opening');assert.equal(f.read().preN,1);
 event.auctionSignalEvidence.feed={quality:{withdrawn:true}};
 assert.equal(auctionReviewScope(event,now),'unknown');assert.equal(f.read().preN,0);
 delete event.auctionSignalEvidence.feed;
 event.sourceReceipt={knownAt:at+2001};
 assert.equal(auctionReviewScope(event,now),'unknown');assert.equal(f.read().preN,0);
});
test('the board and the live pool both recheck the actual discovery list',async()=>{
 const {poolExpiry,presealFacts}=await import('../public/nova/market.js');
 const {poolBoard}=await import('../public/nova/muse-wiring-shell.mjs');
 const panel=d=>poolBoard({'/api/preseal':d},'edit',{now,expectDay:day}).find(r=>r.id==='preseal');
 const f=fixture(3),data=f.read();
 assert.equal(panel(data).count,1);
 for(const change of [
  d=>d.items[0].priorAt=observedAt,d=>d.items[0].firstSealAt=priorAt,d=>d.items[0].inPool=false,
  d=>d.items[0].sourceReceipt={quality:{revoked:true}},d=>d.presealScope.providerRows++,
  d=>d.items.push({...d.items[0]}),d=>d.presealScope.priorStocks=0,d=>d.snapshotDay='2026-11-13',
  d=>d.preRate=100,d=>d.canNotify=true,d=>d.canTrade=true,d=>d.presealScope.quality={knownAt:now+1}
 ]){
  const copy=structuredClone(data);change(copy);
  assert.throws(()=>poolExpiry('preseal',copy,now),String(change));
  assert.equal(panel(copy).count,null);assert.match(presealFacts(copy).summary,/待确认/);
 }
 f.row.factEvidence.revoked=true;
 assert.equal(panel(f.read()).state,'missing');
});
test('live preseal GET and the role boundary preserve the original numerator and full denominator',async t=>{
 const f=fixture(3),at=stamp('13:59');
 for(const z of f.rows){
  z.receivedAt=z.researchEvidence.receivedAt=z.poolEvidence.receivedAt=z.factEvidence.observedAt=at;
 }
 f.receipt.receivedAt=f.S.ztPoolFetchedAt=at;
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const host=await createOpenFixture({count:6,serverSource:source.replace(anchor,anchor+'\nObject.assign(S,'+JSON.stringify(f.S)+');\n')});
 t.after(()=>host.close());
 const response=await host.request('/api/preseal'),d=response.body;
 assert.equal(response.status,200);assert.equal(d.preN,1);assert.equal(d.sealedN,3);assert.equal(d.preRate,33.3);
 assert.equal(d.asOf,at);assert.equal(d.generatedAt,stamp('14:00'));
 assert.deepEqual(d.items,f.read().items);assert.equal(d.canNotify,false);assert.equal(d.canTrade,false);
 assert.equal((await host.request('/api/preseal','GET',null,host.viewerToken)).status,403);
});
