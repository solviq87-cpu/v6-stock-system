'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {review}=require('../src/server/shortline-close');
const day='2026-12-18',priorDay='2026-12-17',now=Date.parse(day+'T19:00:00+08:00');
function input(){
 const records=[];
 for(let t=Date.parse(day);records.length<21;t-=86400000){
  const d=new Date(t);
  if(d.getUTCDay()%6)records.unshift({tradeDate:d.toISOString().slice(0,10),shanghaiClose:3000});
 }
 const benchmark={records,source:'tencent-index',symbol:'sh000001',rawHash:'a'.repeat(64),retrievedAt:now};
 const market=[priorDay,day].map((date,i)=>({date,structurePools:[{
   date,previousDay:i?priorDay:'2026-12-16',provider:'ths-backfill',knownAt:now,source:'同花顺涨停聚焦',
   scope:'同花顺沪深主板、创业板和科创板池',complete:true,totalCount:1,sealed:[{code:'60000'+i}]
 }]}));
 return [{day,priorDay,snapshotId:'a'.repeat(24),knownAt:now,benchmark},
  {ok:true,readReceipt:{sha256:'b'.repeat(64),revision:2},state:{revision:2,scope:'live',market}},now];
}
test('a verified zero overlap and a flat moving average do not imply a missing sample',()=>{
 const result=review(...input());
 assert.equal(result.strongPositiveRate,0);
 assert.equal(result.timing.pass,false);
 assert.equal(result.cycle.stage,'冰点期');
 assert.equal(result.canTrade,false);
 assert.equal(result.snapshotRetained,false);
 assert.equal(result.candidates,undefined);
});
test('different scopes, incomplete or conflicting pools and missing index days fail closed',()=>{
 for(const alter of [
   (p)=>p.source='东方财富',(p)=>p.provider='eastmoney',(p)=>p.complete=false,(p)=>p.scope='其他范围',
   (p)=>p.totalCount=2,(p)=>p.knownAt++,(p)=>{p.sealed.push(p.sealed[0]);p.totalCount++;},
   (p,s)=>s.benchmark.records.splice(5,1),(p,s)=>s.benchmark.records[4].shanghaiClose=null,
   (p,s)=>s.benchmark.records[5].tradeDate='2026-12-05',(p,s)=>s.priorDay='2026-12-16',
   (p,s,a)=>a.state.scope='demo',(p,s,a)=>a.readReceipt.revision++,
   (p,s,a)=>a.state.market[1].structurePools.push(p)
 ]){
   const [s,a]=input();
   alter(a.state.market[1].structurePools[0],s,a);
   assert.equal(review(s,a,now),null,String(alter));
 }
});
test('same provider themes deduplicate aliases and isolate malformed or foreign references',()=>{
 const args=input();
 const [a,b]=args[1].state.market.map(x=>x.structurePools[0].sealed[0]);
 a.refs=b.refs=['半导体','芯片'].map(name=>({name,kind:'theme',provider:'ths'}));
 assert.deepEqual(review(...args).themeComparison.rows,[{name:'半导体',prior:1,today:1,continued:[]}]);
 for(const refs of [null,[null],[{...a.refs[0],provider:'other'}],[]]){
  b.refs=refs;
  const r=review(...args);
  assert.equal(r.themeComparison,null);
  assert.ok(r.timing);
 }
});
test('rankings reject foreign symbols and withhold conflicting heights independently',async()=>{
 const {rankedReview}=await import('../public/nova/review-pool-contract.mjs');
 const code='600006',groups={day,knownAt:now,caliber:'ths-labels-on-eastmoney-sealed',scoreCaliber:'eastmoney-lbc',
  tagged:1,themes:[{name:'算力',codes:[code],strength:1}],leaders:[{code,roles:[],score:2}]};
 const pair={day,knownAt:now,sealed:1,items:[{code,limitUp:true,limitUpDays:2}],groups};
 assert.equal(rankedReview(pair),groups);
 groups.leaders[0].score=3;
 assert.equal(rankedReview(pair).leaders,null);
 groups.themes[0].codes=['000001'];
 assert.equal(rankedReview(pair),null);
});

test('intraday feedback binds consecutive complete THS receipts and never substitutes a missing denominator',()=>{
 const {shortlineResult}=require('../_shortline');
 const {priorSealReceipt}=require('../src/server/shortline-close');
 const [,archive]=input();
 const at=Date.parse(day+'T10:10:00+08:00');
 archive.state.market[0].structurePools[0].knownAt=at-86400000+6*3600000;
 const prior=priorSealReceipt(archive,priorDay,day,at);
 const seal={scope:prior.scope,source:prior.source,tradeDate:day,totalCount:1,complete:true,
   records:[{symbol:'600000',lastSealTime:'10:00:00'}]};
 const read=(extra={},time=at)=>shortlineResult({},day,prior,{pool:{receivedAt:time,value:{sealed:{...seal,...extra}}}},at);
 assert.equal(read().strongPositiveRate,1);
 assert.equal(read({records:[{symbol:'600001',lastSealTime:'10:00:00'}]}).strongPositiveRate,0);
 for(const extra of [{scope:'other'},{source:'eastmoney'},{tradeDate:priorDay},{complete:false},{totalCount:2},
   {totalCount:2,records:[...seal.records,...seal.records]},{records:[{symbol:'600000',lastSealTime:'10:11:00'}]}]){
   assert.equal(read(extra).strongPositiveRate,null);assert.equal(read(extra).cycle.stage,null);
 }
 assert.equal(read({},at-600001).strongPositiveRate,null);
 assert.equal(read().screening.excluded,null);
 assert.equal(priorSealReceipt(archive,'2026-12-16',day,at),null);
});
test('shortline ties quotes and board heights to a published shortlist and rejects a broken index window',()=>{
 const {shortlineResult}=require('../_shortline');
 const [scan]=input(),at=Date.parse(day+'T10:10:00+08:00');
 const quote={code:'600000',price:10,name:'sample',pct:3,quoteAt:at-1000,receivedAt:at-500,
   tradeDate:day,quoteSource:'tencent',quoteMode:'public-live-unverified',canTrade:true};
 const state={stocks:[quote],stocksAt:at-400,stocksVersion:'a'.repeat(64),candidatePool:[{code:quote.code,boards:1,score:70}],
   candidateScanReceipt:{receivedAt:at-400,finishedAt:at-200,snapshotVersion:'a'.repeat(64)}};
 const index={receivedAt:at,source:'sina-index',value:scan.benchmark.records.map(r=>({date:r.tradeDate,close:r.shanghaiClose}))};
 const read=()=>shortlineResult(state,day,null,{index},at);
 assert.equal(read().candidates[0].price,10);assert.equal(read().timing.pass,false);
 index.value[2]=index.value[0];assert.equal(read().timing.pass,null);
 state.candidatePool[0].boards=null;assert.equal(read().screening.unjudged,1);
 state.stocksVersion='c'.repeat(64);assert.equal(read().screening.bound,false);
});

function originalBatch(n){
 const at=Date.parse(day+'T10:10:00+08:00'),version='b'.repeat(64);
 const stocks=Array.from({length:n},(_,i)=>({code:String(600000+i),price:10,name:'sample',pct:3,
  quoteAt:at-1000,receivedAt:at-500,tradeDate:day,quoteSource:'tencent',quoteMode:'public-live-unverified',canTrade:true}));
 const state={stocks,stocksAt:at-400,stocksVersion:version,
   candidatePool:stocks.map(q=>({...q,boards:1,paths:['温和连阳']})),
   candidateScanReceipt:{day,published:n,receivedAt:at-400,finishedAt:at-200,snapshotVersion:version}};
 return {at,state,read:()=>require('../_shortline').shortlineResult(state,day,null,null,at)};
}
test('shortline isolates all occurrences of a duplicate and keeps the pre-limit denominator',async()=>{
 const {shortlineScope}=await import('../public/nova/market.js');
 const {state,read,at}=originalBatch(16);
 const pool=state.candidatePool;
 pool[1]={...pool[0],score:30};
 pool[2].sourceConflict=true;
 pool[3].quoteAt--;
 pool[4].price=9;
 const result=read(),s=result.screening;
 assert.equal(s.qualified,11);assert.equal(s.unjudged,5);assert.equal(s.excluded,0);
 assert.equal(s.truncated,1);assert.equal(result.candidates.length,10);
 assert.equal(result.candidates[0].code,'600005');
 assert.equal(result.candidates[0].reason,'温和连阳');
 assert.equal(result.candidates[0].evidenceAt,at-200);
 assert.match(shortlineScope(result),/符合 11 条.*未判定 5 条.*另有 1 条未展示/);
 s.qualified++;
 assert.equal(shortlineScope(result),null);
 state.candidateScanReceipt.published--;
 assert.equal(read().screening.bound,false);
});
test('shortline reuses only reviewed board evidence from the exact published quote',()=>{
 const {state,read,at}=originalBatch(1);
 const row=state.candidatePool[0],q=state.stocks[0];
 delete row.boards;
 q.limitUpCount=1;
 const {assessRecommendationBoardRisk}=require('../src/core/recommendation-board-risk');
 row.boardRiskEvidence=assessRecommendationBoardRisk(q,{now:at-300});
 assert.equal(read().candidates[0]?.boards,1);
 row.lianban=4;assert.equal(read().screening.unjudged,1);
 delete row.lianban;
 q.quoteAt--;row.quoteAt--;
 assert.equal(read().screening.unjudged,1);
 state.candidateScanReceipt.day=priorDay;
 assert.equal(read().screening.bound,false);
});

test('implicit overnight and explicit shortline archives both require the editor',async t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shortline-close-'));
 const clockFile=path.join(dir,'clock');
 fs.writeFileSync(clockFile,String(now));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const f=await require('./helpers/v6-studio-fixture').createFixture({clockFile,count:2});
 t.after(f.close);
 for(const query of ['','?archiveOnly=1','?scope=close']){
  const r=await f.request('/api/shortline'+query,'GET',null,f.viewerToken);
  assert.equal(r.body.locked,true);
  assert.equal(r.body.candidates,undefined);
  assert.match(r.headers['cache-control'],/no-store/);
 }
 const editor=await f.request('/api/shortline');
 assert.equal(editor.body.freezeUnavailable,true);
 assert.equal(editor.body.snapshotRetained,false);
});
test('theme exits include vanished groups, reject duplicate membership and preserve unknown legacy scope',async()=>{
 const {themeTurnover}=await import('../public/nova/market.js');
 const args=input();
 args[1].state.market.forEach((frame,i)=>{
  frame.structurePools[0].sealed[0].refs=['共同',i?'新题材':'旧题材'].map(name=>({name,kind:'theme',provider:'ths'}));
 });
 const c=review(...args).themeComparison;
 assert.deepEqual(c.priorOnly,[{name:'旧题材',prior:1}]);
 const counts=Object.fromEntries(themeTurnover(c).map(x=>[x.name,[x.added,x.removed]]));
 assert.deepEqual(counts,{'共同':[1,1],'新题材':[1,0],'旧题材':[0,1]});
 assert.equal(themeTurnover({...c,priorOnly:undefined}).length,2);
 assert.throws(()=>themeTurnover({...c,priorOnly:[{name:'共同',prior:1}]}));
 assert.throws(()=>themeTurnover({...c,prior:2,today:2,rows:[{name:'共同',prior:2,today:2,continued:['600000','600000']}]}));
});

test('短线研究按最旧原始报价到期，重读不续期，冻结档不改写',async()=>{
 const {poolExpiry}=await import('../public/nova/market.js');
 const {at,read}=originalBatch(2),data=read();
 const check=(now,d=data)=>poolExpiry('shortline',d,now);
 const cutoff=at+599000;
 assert.equal(check(cutoff).deadline,cutoff+1);
 assert.throws(()=>check(cutoff+1,{...data,generatedAt:cutoff+1}),/已过期/);
 assert.equal(check(cutoff+1,{...data,marketFrozen:true}),null);
 assert.throws(()=>check(at,{...data,candidates:[data.candidates[0],data.candidates[0]]}));
 assert.throws(()=>check(at,{...data,screening:{...data.screening,qualified:1}}));
 assert.throws(()=>check(at,{...data,canTrade:true}));
 assert.throws(()=>check(at+3*3600000));
 data.candidates[0].receivedAt=at;
 assert.throws(()=>check(at));
});
