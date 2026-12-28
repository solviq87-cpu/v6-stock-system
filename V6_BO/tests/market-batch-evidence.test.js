'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createMarketBatchEvidence}=require('../src/core/market-batch-evidence');
const {intradayMoveEvidence}=require('../src/core/abnormal-move-evidence');
const {quoteMeasureFields}=require('../src/core/quote-observation-view');
const at=Date.parse('2026-11-16T14:00:00+08:00');
const quote=(code='600000',patch={})=>({code,name:'样本',price:10,pct:0,turnover:3,amount:3e8,floatCap:9e9,
 priceBasis:'unadjusted',quoteSource:'tencent',preClose:10,quoteAt:at,receivedAt:at,tradeDate:'2026-11-16',
 volume:100,volumeUnit:'lots',canTrade:true,canNotify:true,...patch});
function stage(options={}){
 return createMarketBatchEvidence({clock:()=>at,active:()=>true,candidates:()=>[],prior:()=>null,
  readFunds:()=>null,readHistory:()=>new Map(),...options});
}
const version='f'.repeat(64);
test('one acquisition separates policy exclusions, missing inputs, stale records and expiry at commit',async()=>{
 const rows=[quote(),quote('600001',{amount:1000}),quote('600002',{turnover:null}),
  quote('600003',{quoteAt:at-15001,quoteFreshness:'stale'})];
 const calls=[],work=stage({readHistory:stocks=>{calls.push(stocks.map(s=>s.code));return new Map();}});
 await work.onBatch(rows.slice(0,2));await work.onBatch(rows.slice(2));await work.finish();
 const roster={codes:new Set(['600000','600001','600004']),day:'2026-11-16',receivedAt:at};
 const {result:r,prepared}=work.commit(rows,version,at+15001,roster);
 assert.deepEqual(r.listings,{expected:3,covered:2,missing:1,day:roster.day,receivedAt:at});
 for(const shape of r.patterns)assert.equal(shape.checked+shape.excluded+shape.insufficient,r.assessedInBatches);
 assert.deepEqual(calls,[['600000']]);
 assert.equal(r.assessedInBatches,3);assert.equal(r.excluded,1);assert.equal(r.insufficient,2);
 assert.equal(r.completed,0);assert.equal(r.notAssessed,1);
 assert.equal(r.staleAtPublication,4);assert.equal(r.patterns.length,6);
 assert.equal(r.fullMarketCertified,false);assert.equal(r.canNotify,false);assert.equal(prepared.size,0);
 assert.equal(rows[0].receivedAt,at);
});
test('replaced, withdrawn, duplicated and older observations cannot be promoted from a prior computation',async()=>{
 const rows=Array.from({length:5},(_,i)=>quote('60000'+i,{amount:100}));
 const work=stage({prior:c=>c==='600003'?{quoteAt:at+1}:null});
 await work.onBatch(rows);await work.finish();
 const {result:r,prepared}=work.commit([{...rows[0],volume:1},{...rows[1],withdrawn:true},rows[2],rows[2],rows[3],rows[4]],version,at);
 assert.equal(r.received,6);assert.equal(r.distinct,5);assert.equal(r.duplicateCodes,1);
 assert.equal(r.assessedInBatches,1);assert.deepEqual([...prepared.keys()],['600004']);
 const later=stage({prior:c=>prepared.get(c)});
 await later.onBatch([rows[4]]);await later.finish();
 assert.equal(later.commit([rows[4]],version,at).result.reusedInBatches,1);
});
test('incomplete movement coverage does not establish zero, including after a failed history read or market close',async()=>{
 const rows=[quote(),quote('600001',{canNotify:false})];
 for(const extra of [{},{active:()=>false},{readHistory:()=>{throw Error('disk');}}]){
  const work=stage({movement:{candidate:()=>true,evaluate:()=>({hit:false})},...extra});
  await work.onBatch(rows);await work.finish();
  const {result:r}=work.commit(rows,version,at);
  assert.equal(r.movement.hits,null);assert.equal(r.movement.candidates,2);
  assert.equal(r.movement.evaluated+(r.movement.missingByReason.notAssessed||0),2);
  assert.equal(r.errors,extra.readHistory?1:0);
 }
});
test('intraday endpoint requires original receipt, calendar adjacency, identity and previous close agreement',()=>{
 const dates=['2026-11-11','2026-11-12','2026-11-13','2026-11-16'];
 const rows=dates.map(date=>({date,open:10,high:11,low:9,close:10,volume:60}));
 const k={rows,frequency:'1d',adjust:'qfq',src:'tx',receivedAt:at-600000};
 const run=(q={},history={},now=at,continuous=()=>true)=>intradayMoveEvidence(quote('600000',q),
   {...k,...history},{now,previous:d=>dates[dates.indexOf(d)-1],continuous});
 assert.equal(run().expiresAt,at+15000);
 assert.equal(run({}, {}, at+15000).start.date,dates[0]);
 assert.equal(run({}, {}, at+15001).reason,'unusableQuote');
 assert.equal(run({}, {}, at,()=>false).reason,'outsideContinuousSession');
 assert.equal(run({preClose:9.9}).reason,'previousCloseMismatch');
 assert.equal(run({volume:0}).reason,'quoteBasis');
 assert.equal(run({volumeUnit:null}).reason,'quoteBasis');
 assert.equal(run({suspended:true}).reason,'unusableQuote');
 assert.equal(run({}, {receivedAt:at+1}).reason,'historyUnavailableAtTick');
 assert.equal(run({}, {code:'600123'}).reason,'historyUnverified');
 assert.equal(run({}, {rows:[{...rows[0],date:'2026-11-10'},...rows.slice(1)]}).reason,'sessionGap');
 assert.equal(run({}, {rows:rows.slice(1)}).reason,'shortHistory');
 assert.equal(run({}, {rows:[rows[0],{...rows[1],corporateAction:true},rows[2]]}).reason,'historyUnverified');
});

test('retained closing quotes veto inconsistent prices, bases and volumes without becoming live',()=>{
 const {closingMoveConflict:conflict}=require('../src/core/abnormal-move-evidence');
 const tick=at+3600000,now=tick+1800000;
 const q=quote('600000',{quoteAt:tick,receivedAt:tick+500,quoteFreshness:'stale',canTrade:false,canNotify:false});
 const k={src:'ths',adjust:'qfq',receivedAt:now,volumeUnit:'lots',
   rows:[{date:'2026-11-13',close:10},{date:q.tradeDate,close:10,volume:100,reportedVolumeShares:9970}]};
 assert.equal(conflict(q,k,now),null);
 assert.equal(conflict({...q,preClose:10.01},k,now),'closingBasisConflict');
 assert.equal(conflict({...q,price:9.99},k,now),'closingPriceConflict');
 const shares={...q,volume:20000,volumeUnit:'shares'};
 assert.equal(conflict(shares,k,now),'closingVolumeConflict');
 assert.equal(conflict(shares,{...k,receivedAt:tick-1},now),null);
 for(const patch of [{quoteAt:tick-1},{receivedAt:now+1},{tradeDate:'2026-11-17'},{mock:true},{sourceConflict:true}]){
   assert.equal(conflict({...shares,...patch},k,now),null);
 }
 assert.equal(q.canNotify,false);
 assert.equal(k.rows.at(-1).reportedVolumeShares,9970);
});

test('publication age separates late arrivals, queue expiry, missing receipts and off-roster symbols',()=>{
 const roster={codes:new Set(['600000','600001','600002','600003','600004']),day:'2026-11-16',receivedAt:at};
 const rows=[quote(),quote('600001',{quoteAt:at-15001,quoteFreshness:'stale'}),
   quote('600002',{quoteAt:at-15000,quoteFreshness:'stale'}),
   quote('600003',{quoteAt:at-16000,receivedAt:null}),
   quote('600005'),quote('600006',{sourceConflict:true})];
 const {result:r}=stage().commit(rows,version,at+15000,roster);
 assert.deepEqual(r.expiry,{beforeReceipt:1,afterReceipt:1,unclassified:1});
 assert.equal(r.staleAtPublication,3);
 assert.equal(r.withinWindowAtPublication,2);
 assert.equal(r.listingWithinWindow,1);
 assert.equal(r.listings.missing,1);
 assert.equal(r.fullMarketCertified,false);
});

test('queued work cannot follow later mutation of the same quote object or a revised unit contract',async()=>{
 const rows=[quote('600000'),quote('600001'),quote('600002'),quote('600003')];
 const work=stage();
 const pending=work.onBatch(rows);
 rows[0].price=12;
 await pending;
 await work.finish();
 rows[1].volume=101;
 rows[2].sharesPerLot=10;
 const {result,prepared}=work.commit(rows,version,at);
 assert.equal(result.assessedInBatches,1);
 assert.deepEqual([...prepared.keys()],['600003']);
});

test('a relabelled prior-day roster or numeric identity cannot define same-day coverage',()=>{
 const roster={codes:new Set(['600000']),day:'2026-11-16',receivedAt:at};
 for(const patch of [{receivedAt:at-86400000},{codes:new Set([600000])},{changes:{status:'differences-pending'}}]){
  const {result}=stage().commit([quote()],version,at,{...roster,...patch});
  assert.equal(result.listings,null);
  assert.equal(result.listingWithinWindow,undefined);
 }
 const {result}=stage().commit([quote(600000)],version,at,roster);
 assert.equal(result.listings.missing,1);
 assert.equal(result.withinWindowAtPublication,0);
});

test('concurrent batch callbacks serialize history reads and finish waits for both',async()=>{
 let readers=0,peak=0;
 const work=stage({readHistory:async()=>{
  peak=Math.max(peak,++readers);
  await new Promise(resolve=>setImmediate(resolve));
  readers--;
  return new Map();
 }});
 const rows=[quote(),quote('600001')];
 await Promise.all(rows.map(q=>work.onBatch([q])));
 await work.finish();
 assert.equal(peak,1);
 assert.equal(readers,0);
 assert.equal(work.commit(rows,version,at).result.assessedInBatches,2);
});

test('same roster rescue requires a unique current backup at publication, and excludes conflicts and duplicates',()=>{
 const work=stage(),codes=Array.from({length:7},(_,i)=>String(600000+i)),roster={codes:new Set(codes),day:'2026-11-16',receivedAt:at};
 const em=(n,patch)=>quote(codes[n],{quoteSource:'eastmoney',...patch});
 work.onPrimary([em(0),em(1,{quoteAt:at-16000}),em(2,{sourceConflict:true}),em(3),em(3),quote('000001')],roster,at,at,'returned');
 const rows=[em(0),quote(codes[1]),quote(codes[2]),quote(codes[3]),quote(codes[4]),quote(codes[5],{quoteAt:at-14999}),quote(codes[6]),quote(codes[6]),quote('000001')];
 const x=work.commit(rows,version,at+5,roster).result;
 assert.deepEqual(x.sourceComparison,{outcome:'returned',durationMs:0,returned:4,absent:3,outside:1,primaryFresh:1,primaryUnusable:3,duplicatePrimary:1,backupRescued:2,conflicts:1,outsidePublished:1,backupPublished:3,primaryPublished:1});
 assert.equal(x.expiry.afterReceipt,1);
});
test('deduplicated caller or changed roster cannot backfill a rescue claim',()=>{
 const roster={codes:new Set(['600000']),day:'2026-11-16',receivedAt:at};
 for(const received of [false,true]){
  const w=stage();
  if(received)w.onPrimary([],roster,at,at,'failed');
  assert.equal(w.commit([quote()],version,at,{...roster}).result.sourceComparison,undefined);
 }
});

test('roster buckets exclude outsiders, conserve the original denominator and freeze receipt facts',()=>{
 const w=stage(),codes=Array.from({length:8},(_,i)=>String(600000+i));
 const roster={codes:new Set(codes),day:'2026-11-16',receivedAt:at};
 const first=quote(codes[0],{quoteSource:'eastmoney',sourceConflict:true});
 w.onPrimary([first],roster,at,at,'returned');
 first.sourceConflict=false;
 const rows=[quote(codes[0]),quote(codes[1]),quote(codes[1]),quote(codes[2],{quoteAt:at-15001}),
  quote(codes[3],{quoteAt:at-14999}),quote(codes[4],{quoteAt:null}),quote(codes[5],{pct:null}),
  quote(codes[6]),quote('000001',{quoteAt:at-16000})];
 const r=w.commit(rows,version,at+10,roster).result;
 assert.deepEqual(r.rosterQuality,{outside:1,duplicate:1,absent:1,conflict:1,beforeReceipt:1,afterReceipt:1,
  unclassified:0,unknown:1,incomplete:1,usableTime:1});
 assert.equal(r.expiry.beforeReceipt,2);
 assert.equal(r.sourceComparison.conflicts,1);
 roster.codes.delete(codes[7]);roster.codes.add('000001');
 assert.equal(w.commit(rows,version,at+10,roster).result.sourceComparison,undefined);
});

test('newer repair replaces earlier staged work and preserves per-batch wait evidence',async()=>{
 let now=at;
 const work=stage({clock:()=>now}),early=quote(),late=quote('600000',{quoteAt:at+1000,receivedAt:at+1200,price:11});
 await work.onBatch([early],{startedAt:at,provider:'eastmoney'});await work.finish();
 now+=1200;
 await work.onBatch([late],{startedAt:at+500,provider:'tencent'});await work.finish();
 const x=work.commit([late],version,now+20);
 assert.equal(x.result.assessedInBatches,1);
 assert.equal(x.result.batchTimings.length,2);
 const last=x.result.batchTimings[1];
 assert.equal(last.startedAt,at+500);assert.equal(last.receivedAt,now);assert.equal(last.strategyReadAt,now);
 assert.equal(last.completedAt,now);assert.equal(x.result.publishedAt,now+20);
});
test('local movement evidence separates arrival, decision and publication on the same roster',async()=>{
 let now=at;
 const w=stage({clock:()=>now,movement:{candidate:()=>true,evaluate:()=>({hit:true})}});
 const a=quote(),b=quote('600001',{quoteAt:at-15001}),c=quote('600002',{quoteAt:at+1,receivedAt:at+1});
 const d=quote('600003',{sourceConflict:true}),outside=quote('600004');
 await w.onBatch([a,b]);await w.finish();now++;
 await w.onBatch([c,d,outside]);await w.finish();
 const roster={day:a.tradeDate,codes:new Set([a.code,b.code,c.code,d.code]),receivedAt:at};
 const rows=[a,b,c,d,outside];
 const {result:r}=w.commit(rows,version,at+15001,roster);
 assert.deepEqual(r.movement.publication,{candidates:4,beforeReceipt:1,afterReceipt:1,conflict:1,unresolved:0,
  withinWindow:1,evaluated:1,hits:1,expiredAfterEvaluation:1});
 assert.equal(w.commit(rows,version,at+15001).result.movement.publication,null);
 const expired=w.commit(rows,version,at+15002,roster).result.movement.publication;
 assert.equal(expired.hits,null);assert.equal(expired.expiredAfterEvaluation,2);
 assert.equal(expired.withinWindow,0);
});
test('transport-only receipts cannot fabricate a strategy run, successful quote or receive time',async()=>{
 const w=stage();
 await w.onBatch([],{provider:'tencent',requested:80,startedAt:at-50,attemptEndedAt:at,outcome:'failed'});
 await w.finish();
 const {result}=w.commit([],version,at);
 assert.equal(result.batches,0);assert.equal(result.assessedInBatches,0);
 const [receipt]=result.batchTimings;
 assert.equal(receipt.outcome,'failed');assert.equal(receipt.attemptEndedAt,at);
 for(const k of ['enqueuedAt','receivedAt','completedAt','strategyReadAt'])assert.equal(receipt[k],null);
});

test('a conflicting instant blocks repeat and delayed ticks, not a later source observation',async()=>{
 const a=quote('600000',{quoteAt:at-1000}),b={...a,price:11},newer={...a,quoteAt:at},older={...a,quoteAt:at-2000};
 for(const last of [a,older,newer]){
  const work=stage();
  for(const row of [a,b,last])await work.onBatch([row]);
  await work.finish();
  const {prepared}=work.commit([last],version,at);
  assert.equal(prepared.has(a.code),last===newer);
 }
});

test('only strictly newer eligible backup can supersede an earlier primary conflict',async()=>{
 const roster={codes:new Set(['600000']),day:'2026-11-16',receivedAt:at};
 for(const delta of [-1,0,1]){
  const w=stage(),row=quote('600000',{quoteAt:at-10+delta});
  w.onPrimary([quote('600000',{quoteSource:'eastmoney',quoteAt:at-10,sourceConflict:true})],roster,at,at,'returned');
  await w.onBatch([row]);await w.finish();
  const {prepared,result}=w.commit([row],version,at,roster);
  assert.equal(prepared.has(row.code),delta===1);
  assert.equal(result.sourceComparison.backupRescued,delta===1?1:0);
  assert.equal(result.rosterQuality.conflict,delta===1?0:1);
 }
});

test('a repeat delivery does not invalidate the original matching strategy receipt',async()=>{
 const w=stage(),a=quote('600000',{quoteAt:at-1000,receivedAt:at-500});
 await w.onBatch([a]);await w.onBatch([{...a,receivedAt:at}]);await w.finish();
 const {prepared}=w.commit([a],version,at);
 assert.equal(prepared.get(a.code)?.q.receivedAt,a.receivedAt);
});

test('same-size roster substitution and knowledge after primary start cannot certify a rescue',()=>{
 const hash='d'.repeat(64);
 for(const mode of ['exact','replaced','late','invalid']){
  const roster={codes:new Set(['600000']),day:'2026-11-16',receivedAt:mode==='late'?at+1:at,sha256:mode==='invalid'?'bad':hash};
  const w=stage();w.onPrimary([],roster,at,at+3,'failed');
  if(mode==='replaced')roster.sha256='e'.repeat(64);
  const {result}=w.commit([quote('600000',{receivedAt:at+4})],version,at+5,roster);
  if(mode==='exact'){
   assert.equal(result.sourceComparison.backupRescued,1);
   assert.equal(result.rosterSha256,hash);
   roster.sha256='f'.repeat(64);
   assert.equal(result.rosterSha256,hash);
  }else assert.equal(result.sourceComparison,undefined);
  if(mode==='invalid')assert.equal(result.listings,null);
 }
});
test('the first local history group is evaluated before the next read; late records cannot renew eligibility',async()=>{
 let now=at,firstBeforeSecond=false;
 const rows=[quote(),quote('600001')],calls=[];
 const work=stage({clock:()=>now,movement:{candidate:()=>true,evaluate(q,h){calls.push([q.code,h?.code,now]);return {hit:true};}},
  readHistory:async function*(stocks){
   now+=100;yield [{s:stocks[0],k:{code:stocks[0].code}}];
   firstBeforeSecond=calls.length===1;
   now=at+15001;yield [{s:stocks[1],k:{code:stocks[1].code}}];
  }});
 await work.onBatch(rows);await work.finish();
 assert.equal(firstBeforeSecond,true);
 assert.deepEqual(calls,[['600000','600000',at+100]]);
 const roster={day:'2026-11-16',codes:new Set(rows.map(r=>r.code)),receivedAt:at};
 const {result:r,prepared}=work.commit(rows,version,now,roster);
 assert.equal(r.errors,0);assert.equal(r.assessedInBatches,2);assert.equal(prepared.size,0);
 assert.equal(r.rosterQuality.afterReceipt,2);assert.equal(r.movement.publication.expiredAfterEvaluation,1);
 const [t]=r.batchTimings;
 assert.equal(t.strategyReadAt,at+100);assert.equal(t.firstDecisionAt,at+100);assert.equal(t.firstHistoryDecisionAt,at+100);
 assert.equal(t.historyCompletedAt,now);assert.equal(t.historyGroups,2);
 assert.equal(t.historyStartedAt,at);assert.equal(t.workStartedAt,at);
});
test('a partial history stream reports failure without inventing decisions for unread stocks',async()=>{
 const rows=[quote(),quote('600001')],used=[];
 const work=stage({movement:{candidate:()=>true,evaluate(q){used.push(q.code);return {hit:false};}},
  readHistory:async function*(stocks){yield [{s:stocks[0]}];throw Error('history unavailable');}});
 await work.onBatch(rows);await work.finish();
 const {result:r}=work.commit(rows,version,at);
 assert.deepEqual(used,['600000']);assert.equal(r.errors,1);assert.equal(r.notAssessed,1);
 assert.equal(r.batchTimings[0].historyCompletedAt,null);assert.equal(r.movement.hits,null);
});
test('a session closing during evaluation cannot stage the result or process the next security',async()=>{
 let open=true;
 const rows=[quote(),quote('600001')],calls=[];
 const work=stage({active:()=>open,movement:{candidate:()=>true,evaluate(q){calls.push(q.code);open=false;return {hit:true};}}});
 await work.onBatch(rows);await work.finish();
 const {result:r}=work.commit(rows,version,at);
 assert.deepEqual(calls,['600000']);assert.equal(r.assessedInBatches,0);
 assert.equal(r.batchTimings[0].firstDecisionAt,null);assert.equal(r.batchTimings[0].firstHistoryDecisionAt,null);
});

test('same instant backup with missing primary percentage is re-evaluated, but disagreements are never a rescue',async()=>{
 const roster={codes:new Set(['600000']),day:'2026-11-16',receivedAt:at};
 const primary=quote('600000',{quoteSource:'eastmoney',pct:null,quoteAt:at-2,receivedAt:at-1});
 for(const change of [{},{price:11},{turnover:0},{preClose:11},{volume:101},{priceBasis:'qfq'},{tradeDate:'2026-11-15'}]){
  const w=stage(),backup=quote('600000',{quoteAt:at-2,...change});
  w.onPrimary([primary],roster,at,at,'returned');
  await w.onBatch([primary]);await w.onBatch([backup]);await w.finish();
  const {prepared,result}=w.commit([backup],version,at,roster);
  if(!Object.keys(change).length){
   assert.equal(result.sourceComparison.backupRescued,1);
   assert.equal(result.rosterQuality.conflict,0);assert(prepared.has(primary.code));
  }else{
   assert.equal(result.sourceComparison.backupRescued,0);assert.equal(prepared.has(primary.code),false);
  }
 }
});

test('mixed direct history group reads resident stocks before a stalled file, but market ordering stays intact',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const a=src.indexOf('async function* quantHistoryBatches('),end=src.indexOf('\nasync function quantPicksScan(',a);
 assert(a>0&&end>a);
 const day='2026-11-16',prev='2026-11-13',code='600001',snap={code,src:'tx',volumeUnit:'lots',sharesPerLot:100,receivedAt:at-3600000,
  frequency:'1d',adjust:'qfq',rows:[{date:prev,open:9,high:10,low:9,close:10,volume:100}]};
 const S={klines:new Map([[code,snap]])},order=[];
 let now=at,reads=0;
 const fixture={constants:fs.constants,promises:{
  readdir:async()=>['600000.json'],
  async open(){
   reads++;await new Promise(resolve=>setImmediate(resolve));
   order.push('disk-miss');now=at+15001;throw Error('unavailable');
  }
 }};
 const groups=vm.runInNewContext(src.slice(a,end)+'\nquantHistoryBatches',{
  S,require:require('node:module').createRequire(require.resolve('../server.js')),
  fs:fixture,path,KLINE_CACHE:'isolated',Buffer,setImmediate
 });
 const batch=[quote(),quote(code)];
 const work=stage({clock:()=>now,movement:{candidate:()=>true,evaluate(q,h){
  order.push(q.code);assert.equal(h?.code,code);return {hit:true};
 }},readHistory:stocks=>groups(stocks,day,prev,at,true)});
 await work.onBatch(batch);await work.finish();
 assert.deepEqual(order,[code,'disk-miss']);
 const {result,prepared}=work.commit(batch,version,now);
 assert.equal(reads,1);assert.equal(result.errors,0);assert.equal(result.batchTimings[0].historyGroups,2);
 assert.equal(result.batchTimings[0].firstHistoryDecisionAt,at);
 assert.equal(result.batchTimings[0].historyCompletedAt,at+15001);
 assert.equal(result.assessedInBatches,2);assert.equal(result.staleAtPublication,2);
 assert.equal(prepared.size,0,'earlier evaluation does not renew the original clock');
 const market=[];
 for await(const group of groups(batch,day,prev,at,false))market.push(...group);
 assert.deepEqual(market.map(x=>x.s.code),batch.map(x=>x.code));
 assert.equal(market[0].invalid,true);assert.equal(market[1].storage,'memory');assert.equal(market[1].k,snap);
 assert.equal(reads,2);assert.equal(S.klines.size,1);
 // Closing after the first yield must drain the already started file read,
 // and must not touch the next slice.
 let release,closed=0;
 const hold=new Promise(resolve=>{release=resolve;});
 fixture.promises.open=async()=>{
  reads++;
  return {async stat(){await hold;return {isFile:()=>false};},async close(){closed++;}};
 };
 const iterator=groups([...batch,...Array.from({length:11},(_,i)=>quote(String(600010+i)))],day,prev,at,true);
 const first=await iterator.next();
 assert.equal(first.value.length,1);assert.equal(first.value[0].s.code,code);
 let done=false;
 const drain=iterator.return().then(()=>{done=true;});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(done,false);assert.equal(closed,0);
 release();await drain;
 assert.equal(closed,11);assert.equal(reads,13);

});

test('a second tick with missing daily bars cannot inherit a history from an earlier streamed group or this one',async()=>{
 for(const split of [true,false]){
 const seen=[];
 const work=stage({movement:{candidate:()=>true,evaluate(q,h){
  seen.push([q.quoteAt,h?.code]);return {hit:false};
 }},readHistory:async function*(rows){
  const pair=[{s:rows[0],k:{code:rows[0].code}},{s:rows[1],invalid:true}];
  if(split){for(const row of pair)yield [row];}
  else yield pair;
 }});
 const rows=[quote('600000',{quoteAt:at-10}),quote()];
 await work.onBatch(rows);await work.finish();
 const {prepared,result}=work.commit(rows,version,at);
 assert.equal(result.errors,0);
 assert.deepEqual(seen,[[at-10,'600000'],[at,undefined]]);
 assert.equal(result.duplicateCodes,1);assert.equal(prepared.size,0);
 }
});

test('time-window observations never certify a lunch, crossed, holiday or unanchored acquisition',()=>{
 const day='2026-12-18',instant=t=>Date.parse(day+'T'+t+'+08:00');
 function collect(start,end,open=true,source=start,digest='a'.repeat(64)){
  const started=instant(start),published=instant(end);
  const roster={day,codes:new Set(['600000']),receivedAt:started-5,sha256:digest};
  const options={clock:()=>started};
  if(open!==null)options.sessionAt=()=>({openDay:open,day:day.replaceAll('-','')});
  const work=stage(options);
  work.onPrimary([],roster,started,started,'failed');
  const row=quote('600000',{quoteAt:instant(source),receivedAt:published,tradeDate:day});
  const {result}=work.commit([row],version,published,roster);
  assert.equal(result.canTrade||result.canNotify||result.fullMarketCertified,false);
  return result;
 }
 for(const [start,end,open,status] of [
  ['11:30:47','11:31:00',true,'outside'],['11:29:59','11:30:00',true,'crossed'],
  ['09:29:59','09:30:02',true,'crossed'],['14:56:55','14:57:00',true,'crossed'],
  ['10:00:00','10:00:01',false,'closed'],['10:00:00','10:00:01',null,'unknown']]){
  const r=collect(start,end,open);
  assert.equal(r.rosterQuality.usableTime,1);assert.equal(r.sourceComparison.backupRescued,1);
  assert.equal(r.captureSession.status,status);assert.equal(r.captureSession.sameSessionFresh,null);
  assert.equal(r.captureSession.backupInSession,null);
 }
 const valid=collect('13:00:00','13:00:15');
 assert.equal(valid.captureSession.status,'continuous');
 assert.equal(valid.captureSession.sameSessionFresh,1);assert.equal(valid.captureSession.backupInSession,1);
 assert.equal(collect('13:00:00','13:00:02',true,'12:59:59').captureSession.sameSessionFresh,0);
 assert.equal(collect('13:00:00','13:00:16').captureSession.backupInSession,0);
 assert.equal(collect('13:00:00','13:00:01',true,'13:00:00',null).captureSession.sameSessionFresh,null);
});

test('lunch keeps one separate same-day, same-roster aggregate without prior raw rows, signals or stacked history',()=>{
 const day='2026-12-18',stamp=t=>Date.parse(day+'T'+t+'+08:00');
 const sessionAt=()=>({day:'20261218',openDay:true});
 const base={day,codes:new Set(['600000']),receivedAt:stamp('09:10:00'),sha256:'a'.repeat(64)};
 function batch(t,letter,previous,roster=base){
  const now=stamp(t);
  const work=stage({clock:()=>now,sessionAt});
  work.onPrimary([],roster,now,now,'failed');
  return work.commit([quote('600000',{tradeDate:day,quoteAt:now,receivedAt:now})],letter.repeat(64),now,roster,previous).result;
 }
 const am=batch('11:29:40','b');
 const late=batch('11:30:48','c',am);
 assert.equal(am.previousContinuous,undefined);
 assert.equal(late.captureSession.sameSessionFresh,null);
 assert.equal(late.previousContinuous.snapshotVersion,am.snapshotVersion);
 assert.equal(late.previousContinuous.publishedAt,am.publishedAt);
 assert.equal(late.previousContinuous.backupInSession,1);
 assert.equal(late.previousContinuous.sameSessionFresh,1);
 const latest=batch('11:31:00','d',late);
 assert.deepEqual(latest.previousContinuous,late.previousContinuous);
 assert.equal(Object.keys(latest.previousContinuous).length,14);
 assert(!JSON.stringify(latest.previousContinuous).includes('600000'));
 assert.equal(batch('13:00:00','e',latest).previousContinuous,undefined);
 assert.equal(batch('11:30:20','c',am,{...base,sha256:'d'.repeat(64)}).previousContinuous,undefined);
 assert.equal(batch('11:30:20','b',am).previousContinuous,undefined);
 assert.equal(batch('11:30:20','f',batch('13:02:00','c')).previousContinuous,undefined);
 assert.equal(batch('11:30:20','f',{...am,listings:{...am.listings,day:'2026-12-17'}}).previousContinuous,undefined);
});

test('a held primary cannot credit the backup with a rescue or assert primary absence',()=>{
 const roster={codes:new Set(['600000']),day:'2026-11-16',receivedAt:at,sha256:'a'.repeat(64)};
 for(const [outcome,reason] of [['circuit-held','transport-circuit'],['admission-held','not-dispatched']]){
 const w=stage();
 w.onPrimary([],roster,at,at,outcome);
 const x=w.commit([quote()],version,at,roster).result;
 assert.equal(x.primarySkipped,reason);
 assert.equal(x.sourceComparison,undefined);
 assert.equal(x.rosterQuality.usableTime,1);
 assert.equal(x.captureSession.backupInSession,null);
 assert.equal(w.commit([quote()],version,at,{...roster}).result.primarySkipped,undefined);
 }
});

test('spare admission veto is only a diagnostic label and never fabricates a receipt clock',async()=>{
 const w=stage();
 for(const notDispatched of [true,false])await w.onBatch([],{provider:'tencent',startedAt:at,attemptEndedAt:at,outcome:'restricted',notDispatched});
 const {batchTimings}=w.commit([],version,at).result;
 assert.deepEqual(batchTimings.map(x=>[x.outcome,x.receivedAt]),[['admission-held',null],['restricted',null]]);
});

test('ten-minute completion, roster membership, instantaneous qualification and comparable publication gaps remain separate',()=>{
 const day='2026-12-18',at=t=>Date.parse(day+'T'+t+'+08:00');
 const roster={day,codes:new Set(['600000','600001']),receivedAt:at('09:00:00'),sha256:'c'.repeat(64)};
 function pass(begin,end,letter,previous,scope=roster,missing=false){
  const start=at(begin),w=stage({clock:()=>start,sessionAt:()=>({day:'20261218',openDay:true})});
  const rows=['600000','600001'].slice(0,missing?1:2).map(code=>quote(code,{tradeDate:day,receivedAt:start,quoteAt:start}));
  return w.commit(rows,letter.repeat(64),at(end),scope,previous).result;
 }
 const a=pass('09:30:00','09:40:00','a');
 assert.equal(a.captureSession.sameSessionFresh,0);
 assert.deepEqual(a.baseInputs,{sameRound:2,complete:0,missingSpeed:2});
 assert.deepEqual(a.cadence,{baseMs:600000,focusMs:5000,focusMaxGapMs:10000,instantMaxAgeMs:15000,
  elapsedMs:600000,publicationGapMs:null,withinBudget:true,rosterComplete:true,missing:0});
 const b=pass('09:40:01','09:50:02','b',a,roster,true);
 assert.equal(b.cadence.withinBudget,false);assert.equal(b.cadence.publicationGapMs,602000);
 assert.equal(b.cadence.rosterComplete,false);assert.equal(b.cadence.missing,1);
 for(const c of [pass('11:29:59','11:30:00','e',a),pass('11:30:01','11:30:03','f',a),
   pass('09:50:00','09:50:06','c',a,{...roster,sha256:undefined})]){
  assert.equal(c.cadence.withinBudget,null);assert.equal(c.cadence.publicationGapMs,null);
 }
 assert.equal(pass('13:00:00','13:00:16','d',a).cadence.publicationGapMs,null);
 assert.equal(pass('10:10:00','10:10:16','d',a,{...roster,sha256:'e'.repeat(64)}).cadence.publicationGapMs,null);
});

test('a disabled evaluator, a blocked quote and an actual read are distinct batch facts',async()=>{
 for(const [active,q,mode,n] of [[false,quote(),'inactive',undefined],[true,quote('600000',{quoteAt:at-15001}),'read',1],[true,quote('600000',{quoteAt:at-600001}),'quote-blocked',0],[true,quote(),'read',1]]){
  const work=stage({active:()=>active});
  await work.onBatch([q]);await work.finish();
  const t=work.commit([q],version,at,null).result.batchTimings[0];
  assert.equal(t.screening,mode);assert.equal(t.admittedAtRead,n);
  assert.equal(t.strategyReadAt,mode==='read'?at:null);
 }
});

test('a native observation can fill only a matching missing field, never the price, daily return or source clock',()=>{
 const {supplementQuoteFields,nativeSpeedEvidence,quoteRecordId}=require('../src/core/quote-observation-view');
 const first=quote('600000',{speed:null,speedStatus:'no-verified-field'});
 const second=quote('600000',{speed:0,quoteSource:'eastmoney',volumeRatio:1.5,fiveMinuteChangePct:-1,receivedAt:at+30});
 const joined=supplementQuoteFields(first,second,at+50);
 assert.equal(first.speed,null);assert.equal(joined.speed,0);
 assert.equal(joined.volumeRatio,1.5);assert.equal(joined.fiveMinuteChangePct,-1);
 assert.equal(joined.fieldEvidence.volumeRatio.field,'f10');
 assert.equal(joined.fieldEvidence.fiveMinuteChangePct.field,'f11');
 assert.equal(joined.quoteSource,'tencent');assert.equal(joined.receivedAt,at);
 assert.equal(joined.speedEvidence.recordId,quoteRecordId(second));
 assert.equal(nativeSpeedEvidence(joined,at+15000).priceRecordId,quoteRecordId(first));
 assert.equal(nativeSpeedEvidence(joined,at+15001),null);
 for(const patch of [{speed:1},{receivedAt:at+5},{speedEvidence:{...joined.speedEvidence,priceBasis:'qfq'}},
  {speedEvidence:{...joined.speedEvidence,receivedAt:at+40}}])assert.equal(nativeSpeedEvidence({...joined,...patch},at+50),null);
 for(const patch of [{code:'600001'},{quoteSource:'sina'},{price:11},{quoteAt:at-1},{priceBasis:'qfq'},
  {volumeUnit:'shares'},{pct:1},{tradeDate:'2026-11-13'},{sourceConflict:true},{canNotify:false},{receivedAt:at+51}])
  assert.strictEqual(supplementQuoteFields(first,{...second,...patch},at+50),first);
 assert.strictEqual(supplementQuoteFields(first,second,at+15001),first);
});
test('one roster reports usable, missing, invalid, zero, expired and conflicted fields on separate denominators',()=>{
 const {speedCoverage}=require('../src/core/market-batch-evidence');
 const rows=[quote('600000',{speed:0,quoteSource:'eastmoney',low:10,high:10,open:10,mainInflow:0}),
  quote('600001',{open:0,speed:null}),quote('600002',{speed:3,quoteAt:at-15001,quoteSource:'eastmoney'}),
  quote('600003',{speed:1,quoteSource:'eastmoney'}),quote('600004',{speed:null,fieldIssues:{f22:'string'}})];
 const r=speedCoverage(new Map(rows.map(x=>[x.code,x])),{codes:new Set([...rows.map(x=>x.code),'600006']),day:'2026-11-16'},at,new Set(['600003']));
 assert.deepEqual([r.expected,r.received,r.sourceReported,r.expired,r.usable,r.missing],[6,5,3,1,1,5]);
 assert.equal(r.byField.speed.invalid,1);assert.equal(r.byField.speed.zero,1);assert.equal(r.byField.open.invalid,1);
 assert.equal(r.byField.amplitudePct.zero,1);assert.equal(r.byField.mainInflow.usable,0);
 assert.equal(r.byField.mainInflow.zero,1);assert.equal(r.byField.change.usable,3);
 for(const f of Object.values(r.byField))assert.equal(f.valid+f.missing+f.invalid,r.received);
});

test('late same-tick field repair refreshes the evaluation only with the original price ID and both receipts',async()=>{
 const {supplementQuoteFields}=require('../src/core/quote-observation-view');
 const first=quote('600000',{speed:null}),em=quote('600000',{quoteSource:'eastmoney',speed:1,volumeRatio:2,receivedAt:at+20});
 const roster={day:'2026-11-16',codes:new Set([first.code]),receivedAt:at-20,sha256:'d'.repeat(64)};
 for(const valid of [true,false]){
  let t=at;
  const w=stage({clock:()=>t,sessionAt:()=>({day:'20261116',openDay:true})});
  await w.onBatch([first]);await w.finish();t+=30;
  const q=supplementQuoteFields(first,em,t);
  if(!valid){q.speedEvidence.priceRecordId='0'.repeat(64);q.fieldEvidence.volumeRatio.priceRecordId='0'.repeat(64);}
  await w.onBatch([q]);await w.finish();
  const r=w.commit([q],version,t,roster).result;
  assert.equal(r.assessedInBatches,Number(valid));assert.equal(r.baseInputs.complete,Number(valid));
  assert.equal(r.speedCoverage.byField.volumeRatio.usable,Number(valid));
  assert.equal(r.speedCoverage.usable,Number(valid));
  assert.equal(r.speedCoverage.byField.speed.supplemented,Number(valid));
 }
});

test('same-record turnover and volume audit separates an out-of-range amount from a missing field or a price veto',()=>{
 const {speedCoverage}=require('../src/core/market-batch-evidence');
 const rows=[100000,100001,null].map((amount,i)=>quote('60000'+i,{high:10,low:10,amount,amountUnit:'CNY',amountMethod:'reported'}));
 const codes=new Set(rows.map(r=>r.code));
 const r=speedCoverage(new Map(rows.map(x=>[x.code,x])),{codes,day:'2026-11-16'},at);
 assert.deepEqual(r.amountRange,{within:1,review:1,unknown:1});
 assert.equal(r.byField.amount.valid,2);assert.equal(r.byField.amount.usable,1);
 assert.equal(r.byField.price.usable,3);
});

test('MD36 coverage is by original ten-minute tick, never the arrival or cache read',async()=>{
 const {baseQuoteEligibility,quoteUseEligibility}=require('../src/core/quote-observation-view');
 const {quoteCounts,baseCounts}=require('../src/server/exchange-roster');
 const day='2026-11-16',roster={day,receivedAt:at-5000,codes:new Set(['600000','600001','600002','600003','600004']),sha256:'9'.repeat(64)};
 const projected={quoteFreshness:'stale',quoteMissingReason:'stale',canNotify:false,canTrade:false,baseAnalysisAllowed:true};
 const sample=quote('600000',{...projected,quoteAt:at-600000,receivedAt:at});
 assert.equal(baseQuoteEligibility(sample,at).screeningEligible,true);
 assert.equal(baseQuoteEligibility(sample,at).canNotify,false);
 assert.equal(quoteUseEligibility(sample,at).canNotify,false);
 assert.equal(baseQuoteEligibility({...sample,receivedAt:at+1},at+1).eligible,false);
 for(const patch of [{quoteAt:null},{quoteSource:''},{conflict:true},{quoteStatus:'stale'},{retracted:true},{simulated:true},
     {priceBasis:'qfq'},{receivedAt:at+5},{delayed:true},{tradeDate:'2026-11-13'}])
  assert.equal(baseQuoteEligibility({...sample,...patch},at).eligible,false,JSON.stringify(patch));
 const rows=[sample,quote('600001',{...projected,quoteAt:at-600001}),
  quote('600002',{quoteAt:at-15001}),quote('600003',{sourceConflict:true})];
 const atRead=quoteCounts(roster,rows,at);
 const calc=t=>baseCounts(atRead.baseTimes,5,at,t);
 assert.deepEqual(calc(at),{maxAgeMs:600000,checkedAt:at,expected:5,eligible:2,expired:1,unverified:2});
 assert.equal(calc(at+1).eligible,1);assert.equal(calc(at+1).expired,2);
 assert.equal(calc(at+600000).eligible,0);
 const morning=Date.parse(day+'T11:29:59+08:00'),afternoon=Date.parse(day+'T13:00:01+08:00');
 assert.equal(baseCounts([morning],1,morning,afternoon),null);
 assert.equal(baseQuoteEligibility(quote('600000',{quoteAt:morning,receivedAt:morning}),morning+2000).eligible,false);
 const work=stage({sessionAt:()=>({day:'20261116',openDay:true})});
 await work.onBatch(rows);await work.finish();
 const {result,prepared}=work.commit(rows,version,at,roster);
 assert.equal(result.base10m.eligible,2);assert.equal(result.base10m.expired,1);assert.equal(result.base10m.unverified,2);
 assert.equal(result.speedCoverage.byField.price.usable,2);
 assert.equal(result.listingWithinWindow,0);assert.equal(prepared.size,0);
 assert.equal(result.cadence.rosterComplete,false);
 assert.equal(result.assessedInBatches,2);
});

test('a late same-scope speed is useful only to base screens, never to the live channel',async()=>{
 const {baseProviderQuoteEvidence,nativeSpeedEvidence}=require('../src/core/quote-observation-view');
 const row=quote('600000',{quoteAt:at-180000,quoteSource:'eastmoney',speed:0,quoteFreshness:'stale',quoteMissingReason:'stale',baseAnalysisAllowed:true,canTrade:false,canNotify:false});
 assert.equal(baseProviderQuoteEvidence(row,'speed',at).value,0);
 assert.equal(nativeSpeedEvidence(row,at),null);
 const work=stage({sessionAt:()=>({day:'20261116',openDay:true})});
 await work.onBatch([row]);await work.finish();
 const roster={day:'2026-11-16',receivedAt:at-5,codes:new Set([row.code]),sha256:'e'.repeat(64)};
 const {result:r,prepared}=work.commit([row],version,at,roster);
 assert.equal(r.base10m.eligible,1);
 assert.equal(r.speedCoverage.byField.speed.usable,1);assert.equal(r.speedCoverage.byField.speed.zero,1);
 assert.equal(r.cadence.rosterComplete,true);assert.equal(r.captureSession.sameSessionFresh,0);
 assert.equal(prepared.size,0);
});

test('MD13 only the base consumer can pair delayed same-tick provider fields',()=>{
 const {baseProviderQuoteEvidence,nativeSpeedEvidence,supplementQuoteFields}=require('../src/core/quote-observation-view');
 const a=quote('600000',{speed:null,quoteAt:at-50000});
 const b={...a,quoteSource:'eastmoney',speed:0,volumeRatio:1.2,fiveMinuteChangePct:0.5};
 const merge=(x,t=at)=>supplementQuoteFields(a,x,t,'base-analysis');
 assert.equal(supplementQuoteFields(a,b,at),a);
 const out=merge(b);
 assert.equal(out.speed,0);
 assert.equal(out.quoteSource,a.quoteSource);
 assert.equal(out.quoteAt,a.quoteAt);
 assert.equal(out.volumeRatio,1.2);
 assert.equal(out.fiveMinuteChangePct,0.5);
 assert.equal(baseProviderQuoteEvidence(out,'speed',at).value,0);
 assert.equal(nativeSpeedEvidence(out,at),null);
 for(const patch of [{canNotify:false},{sourceConflict:true},{quoteAt:b.quoteAt-1},{code:'600001'},
  {tradeDate:'2026-11-13'},{price:11},{quoteSource:'tencent'}])assert.equal(merge({...b,...patch}),a);
 assert.equal(merge(b,at+550001),a);
});

test('MD07 the primary receipt remains binding when no primary batch was staged',async()=>{
 const roster={codes:new Set(['600000']),day:'2026-11-16',receivedAt:at};
 const primary=quote('600000',{quoteSource:'eastmoney',quoteAt:at-2,receivedAt:at-1,pct:null});
 for(const delta of [-1,0,1]){
  const w=stage(),other=quote('600000',{quoteAt:primary.quoteAt+delta,price:11});
  w.onPrimary([primary],roster,at,at,'returned');
  await w.onBatch([other]);await w.finish();
  const {prepared,result}=w.commit([other],version,at,roster);
  assert.equal(result.rosterQuality.conflict,Number(delta<=0));
  assert.equal(result.sourceComparison.backupRescued,Number(delta>0));
  assert.equal(prepared.size,Number(delta>0));
 }
});
test('MD12 price-equivalent deliveries cannot silently change f10/f11 or their receipts',async()=>{
 const {supplementQuoteFields}=require('../src/core/quote-observation-view');
 for(const field of ['volumeRatio','fiveMinuteChangePct']){
  const a=quote('600000',{quoteSource:'eastmoney',[field]:0});
  const w=stage();
  await w.onBatch([a]);await w.onBatch([{...a,[field]:1}]);await w.finish();
  assert.equal(w.commit([a],version,at).prepared.size,0);
  const merged=supplementQuoteFields(quote(),a,at);
  const second=stage();
  const enqueued=second.onBatch([merged]);
  merged.fieldEvidence[field].priceRecordId='0'.repeat(64);
  await enqueued;await second.finish();
  assert.equal(second.commit([merged],version,at).prepared.size,0);
 }
});

test('MD12 same-tick f10/f11-only repair stays in its original time window',async()=>{
 const {supplementQuoteFields}=require('../src/core/quote-observation-view');
 for(const age of [0,50000]){
  const first=quote('600000',{quoteAt:at-age});
  const provider={...first,quoteSource:'eastmoney',volumeRatio:0,fiveMinuteChangePct:0.5};
  const w=stage({sessionAt:()=>({day:'20261116',openDay:true})});
  await w.onBatch([first]);await w.finish();
  const q=supplementQuoteFields(first,provider,at,'base-analysis');
  assert.equal(q.volumeRatio,0);
  await w.onBatch([q]);await w.finish();
  const r=w.commit([q],version,at,{day:'2026-11-16',codes:new Set([q.code]),receivedAt:at-5,sha256:'e'.repeat(64)});
  assert.equal(r.basePrepared.size,Number(age>0));
  assert.equal(r.prepared.size,Number(!age));
 }
});

test('MD07 MD12 duplicate primary receipts retain the newest clock and all same-tick witnesses',async()=>{
 const roster={day:'2026-11-16',receivedAt:at-1,sha256:'e'.repeat(64),codes:new Set(['600000'])};
 const p=quote('600000',{quoteSource:'eastmoney',quoteAt:at-1,pct:null});
 for(const [receipts,patch,blocked] of [
  [[p,{...p,price:11}],{},true],
  [[{...p,price:11},p],{},true],
  [[p,{...p,sourceConflict:true}],{},true],
  [[p,{...p,volume:101}],{volume:null},true],
  [[p,p],{quoteAt:at-2},true],
  [[p,p],{},false],
  [[p,{...p,price:11}],{quoteAt:at},false]
 ]){
  const w=stage({sessionAt:()=>({day:'20261116',openDay:true})});
  const q=quote('600000',{quoteAt:at-1,...patch});
  w.onPrimary(receipts,roster,at,at,'returned');
  await w.onBatch([q]);await w.finish();
  const {result,prepared}=w.commit([q],version,at,roster);
  assert.equal(result.sourceComparison.duplicatePrimary,1);
  assert.equal(result.sourceComparison.backupRescued,0);
  assert.equal(result.rosterQuality.conflict,Number(blocked));
  assert.equal(prepared.has(q.code),!blocked);
 }
});

test('page repair credit follows only the matching primary tick through same-roster publication',async()=>{
 const rows=[0,1,2,3].map(n=>quote('60000'+n,{quoteSource:'eastmoney'}));
 const codes=rows.map(x=>x.code),roster={codes:new Set(codes),day:'2026-11-16',sha256:version,receivedAt:at};
 const work=stage({sessionAt:()=>({day:"20261116",openDay:true})});
 await work.onBatch(rows,{provider:'eastmoney',page:2,repairRound:1,newCodes:codes.slice(1),startedAt:at,attemptEndedAt:at});
 await work.finish();
 work.onPrimary(rows,roster,at,at,'returned');
 const final=[rows[0],rows[1],{...rows[2],sourceConflict:true},{...rows[3],quoteSource:'tencent'}];
 const timing=(target,time=at)=>work.commit(final,version,time,target).result.batchTimings[0];
 assert.equal(timing(roster).newSymbols,3);
 assert.equal(timing(roster).recoveredAtPublication,1);
 assert.equal(timing({...roster}).recoveredAtPublication,undefined);
 assert.equal(timing(roster,at+600001).recoveredAtPublication,0);
 assert.equal(timing(roster).newCodes,undefined);
});

test('batch pressure belongs to enqueue, and a failed sampler never drops a quote',async()=>{
 let reads=0;
 const work=stage({scanPressure(){if(++reads===2)throw Error('unavailable');return {waitingReads:1};}});
 const rows=[quote(),quote('600001')];
 await work.onBatch([]);await work.onBatch([rows[0]]);await work.onBatch([rows[1]]);
 await work.finish();
 const r=work.commit(rows,version,at).result;
 assert.equal(reads,2);
 assert.equal(r.batchTimings[0].pressure,undefined);
 assert.equal(r.batchTimings[1].pressure.waitingReads,1);
 assert.equal(r.batchTimings[2].pressure,null);
 assert.equal(r.assessedInBatches,2);
 assert.equal(r.errors,0);
});

test('WB04 the original market commit now consumes lineage and normalized quote projections',()=>{
 const row=quote('600000',{quoteSource:'eastmoney',amountUnit:'CNY',amountMethod:'reported',speed:-0.2});
 const roster={day:'2026-11-16',receivedAt:at-1,sha256:'a'.repeat(64),codes:new Set([row.code])};
 const work=stage({sessionAt:()=>({day:'20261116',openDay:true})});
 work.onPrimary([row],roster,at,at,'returned');
 const result=work.commit([row],version,at,roster).result,g=result.quoteGovernance;
 assert.equal(g.status,'projected');assert.equal(g.snapshotVersion,version);
 assert.equal(g.coverage.denominator,1);assert.equal(g.coverage.covered,1);
 assert.equal(g.complete,true);assert.equal(g.consistency.inconsistentBatches,0);
 assert.equal(g.normalized.missingFields.volume,0);
 assert.equal(g.canTrade,false);assert.equal(g.canNotify,false);
 // The new read-only evidence cannot alter the existing prepared-decision API.
 assert.equal(Object.hasOwn(result,'prepared'),false);
});

test('WB04 a real missing quote field vetoes the same-batch accounting certificate',()=>{
 const row=quote('600000',{quoteSource:'eastmoney',amountUnit:'CNY',amountMethod:'reported',speed:-0.2});
 delete row.volumeUnit;
 const roster={day:'2026-11-16',receivedAt:at-1,sha256:'a'.repeat(64),codes:new Set([row.code])};
 const work=stage({sessionAt:()=>({day:'20261116',openDay:true})});
 work.onPrimary([row],roster,at,at,'returned');
 const g=work.commit([row],version,at,roster).result.quoteGovernance;
 assert.equal(g.status,'projected');
 assert.equal(g.complete,false);assert.equal(g.consistency.consistent,false);
 assert.equal(g.consistency.inconsistentBatches,1);
 assert.ok(g.consistency.batches[0].conflicts.includes('MISSING_FIELD'));
 assert.equal(g.normalized.missingFields.volume,1);
 assert.equal(g.normalized.missingFieldCount,1);
 assert.equal(g.consistency.missingFieldCount,1);
 assert.deepEqual(g.normalized.missingFieldReasons,{volume:1});
 // The unknown volume unit keeps the canonical volumeStatus 'unknown': its
 // only real consumer must not certify a final volume from a null share count.
 assert.equal(quoteMeasureFields(row).volumeShares,null);
 assert.equal(g.normalized.finalVolumeCertified,0);
 // A real absence is neither a coverage conflict nor an invalid identity.
 assert.equal(g.coverage.covered,1);assert.equal(g.coverage.reason,null);
 assert.equal(g.coverage.conflictCount,0);
 assert.equal(g.imputed,false);assert.equal(g.verifiedIndependent,false);
 assert.equal(g.canTrade,false);assert.equal(g.canNotify,false);
});
