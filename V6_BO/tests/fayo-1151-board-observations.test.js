'use strict';
// #168 / C03 / POOL17, POOL18. Exercise the original two server functions
// without transports or notification implementations.
const fs=require('node:fs'),vm=require('node:vm'),test=require('node:test'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const {membershipFields}=require('../src/core/board-pool-evidence');
const {reviewQuoteSnapshotFields}=require('../src/core/recommendation-evidence-review');
const {assessRecommendationBoardRisk}=require('../src/core/recommendation-board-risk');
const serverPath=require.resolve('../server.js'),body=fs.readFileSync(serverPath,'utf8');
const src=fs.readFileSync(require.resolve('./recommendation-purpose-producers.test.js'),'utf8');
const start=src.indexOf('function boardCardFixture('),end=src.indexOf("\ntest('",start);
assert.ok(start>0&&end>start);
const fixture=Function('createRequire','serverPath',src.slice(start,end)+'\nreturn boardCardFixture;')(createRequire,serverPath);
const now=Date.parse('2026-11-13T10:15:00+08:00'),day='2026-11-13',publication=now-10000,receipt=now-3000;
const keys=['pre','buzhang'];
const field=code=>({code,...membershipFields({rc:0,data:{}},{f12:code,f124:(now-4000)/1000},'BK1',now-2000)});
function setup(changes={}){
 const f=fixture(body,(source,globals)=>vm.runInNewContext(source+';globalThis',globals)),{S,engine}=f;
 S.stocksAt=publication;S.stocksVersion='e'.repeat(64);
 Object.assign(S.stocks[0],changes);
 S.stocks.push({...f.quote(12),code:'000009',name:'龙头'});
 S.ztDay=day.replaceAll('-','');S.ztDayProbed=S.ztPoolFetchOk=true;S.ztPoolFetchedAt=receipt;
 S.ztGroupingSource=S.ztPoolSourceStatus={status:'ready',sourceTradeDate:day,requestedTradeDate:day,receivedAt:receipt};
 Object.assign(S.ztPool[0],{tradeDate:day,sourceTradeDate:day,src:'em',sector:'板块',receivedAt:receipt,
   researchEvidence:{tradeDate:day,source:'em',receivedAt:receipt},
   factEvidence:{kind:'provider-limit-up-pool-record',tradeDate:day,source:'em',observedAt:receipt},
   poolEvidence:{source:'em',tradeDate:S.ztDay,requestedDay:S.ztDay,receivedAt:receipt}});
 const members=['000001','000009','600777'].map(field);
 engine.em.fetchBoardStocks=async()=>members;
 engine.reviewSnapshotFields=row=>({...reviewQuoteSnapshotFields(row,now),
   boardRiskEvidence:assessRecommendationBoardRisk(row,{now})});
 return Object.assign(f,{members,scan:async()=>{await engine.scanPreBreakout(true);await engine.computeBuZhang();}});
}
test('same-session board observations retain 29, 200 and 500 yi total-cap rows with unchanged float-cap exceptions',async()=>{
 const {stockCardFieldLines,poolStateResult,poolExpiry}=await import('../public/nova/market.js');
 const {boardCoverageLines}=await import('../public/nova/pool-receipt.mjs');
 let first;
 for(const yi of [29,200,500]){
  const f=setup({mktCap:yi*1e8,mktcap:yi*1e8,totalCap:yi*1e8,floatCap:26e8});
  // A 29 yi total has a smaller float. Use the existing pre model and
  // two-board leader exceptions for every sample, never an impossible float.
  f.engine.laProb=()=>({p:0.65,n:100,base:0.5});
  await f.scan();
  for(const key of keys){
   const pool=JSON.parse(JSON.stringify(f.S[key]));
   assert.equal(pool.items.length,1,key+' / '+yi);
   const row=pool.items[0],c=pool.quoteCoverage;
   assert.equal(row.code,'000001');assert.equal(row.price,11);assert.equal(row.boardLink.status,'observed');
   assert.equal(row.boardLink.leaderCode,'000009');assert.equal(row.boardLink.limitAt,receipt);
   assert.equal(row.boardLink.canTrade,false);assert.equal(row.boardLink.canNotify,false);
   assert.equal(row.boardLink.historicalMembershipVerified,false);
   assert.deepEqual([c.members,c.matched,c.missing,c.selected,c.unjudged],[3,2,1,1,0]);
   assert.deepEqual(c.excluded,{sealed:['000009']});
   const state={[key]:pool,stocksAt:publication,stocksVersion:f.S.stocksVersion};
   const result=poolStateResult([key,'','','state:'+key],state,now);
   assert.equal(result.snapshotDay,day);assert.equal(result.items.length,1);
   assert.match(stockCardFieldLines(result.items[0],now).join(' '),/东财成分 BK1.*龙头 000009.*当日研究/);
   assert.match(boardCoverageLines(result).join(' '),/缺报价 1 行.*已封板 1/);
   assert.equal(poolExpiry(key,result,now).deadline,pool.baseResearchUntil+1);
  }
  const scores=keys.map(key=>f.S[key].items[0].prob);
  assert.deepEqual(scores,first??scores);
  first=scores;
 }
});
test('low float without a model, height or high-score exception stays excluded at any total cap',async()=>{
 for(const yi of [29,200,500]){
  const f=setup({mktCap:yi*1e8,mktcap:yi*1e8,floatCap:26e8});
  f.S.ztPool[0].limitUpCount=1;
  // Keep a second sealed stock so the original hot-sector rule is met.
  const second={...f.S.ztPool[0],code:'000008',name:'次股'};
  f.S.ztPool.push(second);f.S.ztBySector.板块.push(second);
  f.members.pop();
  await f.scan();
  for(const key of keys){
   const pool=f.S[key];
   assert.equal(f.marks[key],'empty');
   assert.equal(pool.items.length,0);
   assert.deepEqual(Array.from(pool.quoteCoverage.excluded.floatCapException),['000001']);
  }
 }
});
test('both current pools bind source publication, roster, leader and exact original security',async()=>{
 for(const edit of [
  f=>f.S.stocks[0].firstKnownAt=publication+1,
  f=>f.S.stocks[0].feed={revisedAt:publication+1},
  f=>f.S.stocks[0].isST=true,
  f=>f.S.stocks[0].tradable=false,
  f=>f.S.stocks[0].quoteScreeningVeto=true,
  f=>f.S.ztPoolSourceStatus.currentSourceConfirmed=false,
  f=>f.S.ztPool[0].factEvidence.observedAt++,
  f=>f.S.ztPool[0].researchEvidence.tradeDate='2026-11-12',
  f=>f.S.ztPool[0].poolEvidence.withdrawn=true,
  f=>f.members[0].feed={firstKnownAt:now+1},
  f=>f.members[0].boardCode='BK2',
  f=>f.members[1].effectiveFrom='2026-11-14',
  f=>f.members.push({...f.members[0]}),
  f=>f.members[0].membershipQuoteAt=now-600001,
  f=>f.members[0].expiresAt=now-1,
  f=>f.members[1].source='local-cache',
  f=>f.members[1].quality={revoked:true}
 ]){
  const f=setup();edit(f);await f.scan();
  for(const key of keys){
   assert.equal(f.S[key].items.length,0,key+' '+String(edit));
   assert.equal(f.marks[key],'held',key+' '+String(edit));
  }
 }
 for(const key of keys)for(const edit of [
  f=>f.S.stocks.push({...f.S.stocks[0]}),
  f=>f.S.stocks[0]={...f.S.stocks[0]},
  f=>f.S.stocks[0].quality={revoked:true},
  f=>f.S.ztPool[0].sector='跨组',
  f=>f.S.ztPoolSourceStatus.receivedAt++
 ]){
  const f=setup();
  f.engine.em.fetchBoardStocks=async()=>{edit(f);return f.members;};
  if(key==='pre')await f.engine.scanPreBreakout(true);else await f.engine.computeBuZhang();
  assert.equal(f.S[key].items.length,0,key+' '+String(edit));
  assert.equal(f.marks[key],'held');
 }
});
test('raw membership keeps earliest source deadline through read, invalid clocks and cached replies never promote',async()=>{
 const {stockCardFieldLines,poolStateResult,poolExpiry}=await import('../public/nova/market.js');
 const raw={f12:'000001',f124:(now-4000)/1000};
 const parse=(r={},d=raw)=>membershipFields({rc:0,data:{},...r},d,'BK1',now-2000);
 assert.equal(parse().membershipStatus,'observed');
 for(const invalid of [0,'',true,now/1000+1,(now-86400000)/1000,now-4000])
  assert.equal(parse({},{...raw,f124:invalid}).membershipStatus,'invalid');
 for(const invalid of [{rc:1},{quality:{knownAt:now}},{data:{stale:true}},{expiresAt:now-2001}])
  assert.equal(parse(invalid).membershipStatus,'invalid');
 const f=setup();
 Object.assign(f.members[0],parse({expiresAt:now+1000,data:{feed:{validUntil:now}}}));
 await f.scan();
 for(const key of keys){
  const pool=JSON.parse(JSON.stringify(f.S[key]));
  const read=(at,patch={})=>poolStateResult([key,'','','state:'+key],{[key]:pool,...patch},at);
  assert.equal(pool.baseResearchUntil,now);
  assert.equal(read(now).items.length,1);assert.equal(read(now+1).boardHeld,true);
  assert.equal(read(now+1,{marketFrozen:true}).items.length,1);
  assert.equal(poolExpiry(key,read(now+1,{marketFrozen:true})),null);
  assert.equal(read(now,{dashboard:{snapshotVersion:'f'.repeat(64)}}).boardHeld,true);
  for(const edit of [
   p=>p.quoteCoverage.selected++,
   p=>p.quoteCoverage.unjudged++,
   p=>p.quoteCoverage.excluded.sealed=[],
   p=>p.items[0].boardLink.code='000002',
   p=>p.items[0].boardLink.leaderMemberAt=now+1,
   p=>p.items[0].boardLink.canNotify=true,
   p=>p.items[0].boardLink.limitAt=null,
   p=>p.items[0].quality={revoked:true},
   p=>p.items[0].feed={firstKnownAt:publication+1}
  ]){
   const broken=structuredClone(pool);edit(broken);
   assert.equal(read(now,{[key]:broken}).boardHeld,true,String(edit));
  }
  assert.equal(f.engine.liveBoardPool(key,f.S[key],false,now+1).boardHeld,true);
  assert.equal(f.engine.liveBoardPool(key,f.S[key],true,now+1),f.S[key]);
 }
 const old=f.S.pre;
 f.engine.em.fetchBoardStocks=async()=>[];
 await f.scan();
 assert.equal(f.S.pre,old);assert.equal(f.marks.pre,'held');assert.equal(f.marks.buzhang,'held');
 const missing=setup();
 Object.assign(missing.members[0],parse({},{f12:'000001'}));
 await missing.scan();
 for(const key of keys){
  const row=missing.S[key].items[0];
  assert.equal(row.boardLink.status,'unverified');
  assert.match(stockCardFieldLines(row,now).join(' '),/龙头关系待核实/);
  assert.doesNotMatch(stockCardFieldLines(row,now).join(' '),/东财成分/);
 }
});
test('K-line visibility and later withdrawal invalidate only the pre-breakout batch that used them',async()=>{
 for(const edit of [f=>f.bars[1].quality={revoked:true},f=>f.bars[2].firstKnownAt=now+1,
   f=>f.bars[3].symbol='000099',f=>f.bars[4].feed={validUntil:now-1}]){
  const f=setup();edit(f);await f.scan();
  assert.equal(f.marks.pre,'held');assert.equal(f.marks.buzhang,'fresh');
 }
 const f=setup();await f.scan();
 f.bars[1].revoked=true;f.engine.boardQuotePublicationChanged();
 assert.equal(f.marks.pre,'held');assert.equal(f.marks.buzhang,'fresh');
 f.members[0].revoked=true;f.engine.boardQuotePublicationChanged();
 assert.equal(f.marks.buzhang,'held');
});
