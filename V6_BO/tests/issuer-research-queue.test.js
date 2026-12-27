'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createIssuerResearchQueue}=require('../src/server/issuer-research-queue');

const start=Date.parse('2026-12-20T17:00:00Z'),code='600884';
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function result(code,queriedAt=start){
 const item={code,source:'上海证券交易所',title:'公告目录测试',
  url:'https://www.sse.com.cn/disclosure/listedinfo/announcement/c/new/2026-12-21/'+code+'_20261221_XYZ.pdf',
  queriedAt,publicationDate:'2026-12-21',publishedAt:null,publicationPrecision:'date-only',
  rawHash:'a'.repeat(64),bodyVerified:false,classification:'neutral-review'};
 return {code,source:item.source,status:'available',queriedAt,items:[item]};
}
test('reports immediately, joins repeated requests, preserves dates and filters adapter fields',async t=>{
 let at=start,calls=0;
 const queue=createIssuerResearchQueue({clock:()=>at,fetchIssuerFacts(symbol){
  calls++;
  const data=result(symbol,at);
  data.items[0].internal='private';
  return data;
 }});
 t.after(queue.close);
 assert.equal(queue.read(code).status,'idle');
 assert.equal(queue.request('invalid').status,'unavailable');
 assert.equal(queue.request(code,{revision:{}}).status,'unavailable');
 for(let i=0;i<8;i++)assert.equal(queue.request(code).status,'queued');
 assert.equal(calls,0);
 await turn();
 const hit=queue.read(code);
 assert.equal(hit.status,'ready');
 assert.equal(hit.items[0].publishedAt,null);
 assert.equal(hit.items[0].publicationDate,'2026-12-21');
 assert.equal(hit.items[0].internal,undefined);
 assert.throws(()=>{hit.items[0].title='tampered';},TypeError);
 assert.equal(hit.canTrade,false);
 assert.equal(hit.canNotify,false);
 at--;
 assert.equal(queue.read(code).status,'unavailable');
 at=hit.expiresAt-1;
 assert.equal(queue.request(code),hit);
 at++;
 assert.equal(queue.read(code).status,'idle');
 queue.request(code);
 await turn();
 assert.equal(calls,2);
 assert.equal(queue.read(code).queriedAt,at);
});
test('fixed bound on active lookups and queued symbols, close cancels without publication',async()=>{
 const calls=[];
 const queue=createIssuerResearchQueue({clock:()=>start,fetchIssuerFacts(symbol,{signal}){
  return new Promise(resolve=>calls.push({symbol,resolve,signal}));
 }});
 const codes=Array.from({length:17},(_,i)=>String(600000+i));
 for(const symbol of codes.slice(0,16))assert.equal(queue.request(symbol).status,'queued');
 assert.equal(queue.request(codes[16]).status,'busy');
 await turn();
 assert.equal(calls.length,2);
 calls[0].resolve(result(codes[0]));
 await turn();await turn();
 assert.equal(calls.length,3);
 queue.close();
 for(const call of calls.slice(1)){
  assert.equal(call.signal.aborted,true);
  call.resolve(result(call.symbol));
 }
 await turn();
 assert.equal(calls.length,3);
 assert.equal(queue.request(code).status,'unavailable');
 assert.equal(queue.read(codes[0]).items.length,0);
});
test('revision changes coalesce while running, including change back to the original version',async t=>{
 const calls=[];
 const queue=createIssuerResearchQueue({clock:()=>start,fetchIssuerFacts:()=>new Promise(resolve=>calls.push(resolve))});
 t.after(queue.close);
 queue.request(code,{revision:'a'});
 await turn();
 assert.equal(queue.read(code,{revision:'b'}).status,'idle');
 for(const revision of ['b','b','c','a'])assert.equal(queue.request(code,{revision}).status,'running');
 await turn();
 assert.equal(calls.length,1);
 calls[0](result(code));
 await turn();await turn();
 assert.equal(calls.length,2);
 assert.equal(queue.read(code,{revision:'a'}).items.length,0);
 calls[1](result(code));
 await turn();
 assert.equal(queue.read(code,{revision:'a'}).status,'ready');
 assert.equal(queue.request(code,{revision:'d'}).status,'queued');
 assert.equal(queue.read(code,{revision:'a'}).status,'idle');
});
test('provider exceptions are not exposed and retry requires a fresh request after backoff',async t=>{
 let at=start,calls=0;
 const queue=createIssuerResearchQueue({clock:()=>at,fetchIssuerFacts(){
  if(++calls===1)throw Error('sensitive');
  if(calls===2)return {code,status:'unavailable',queriedAt:at,items:[]};
  return {code,source:'上海证券交易所',status:'empty',queriedAt:at,items:[]};
 }});
 t.after(queue.close);
 for(const wait of [30000,60000]){
  queue.request(code);
  await turn();
  const failure=queue.read(code);
  assert.equal(failure.status,'unavailable');
  assert.doesNotMatch(JSON.stringify(failure),/sensitive/);
  assert.equal(failure.retryAt,at+wait);
  at=failure.retryAt-1;
  assert.equal(queue.request(code),failure);
  at++;
  assert.equal(queue.read(code).status,'idle');
 }
 assert.equal(calls,2);
 queue.request(code);await turn();
 const empty=queue.read(code);
 assert.equal(empty.status,'ready');
 assert.deepEqual(empty.items,[]);
 assert.equal(empty.expiresAt,at+120000);
});
test('do not publish mismatched, duplicate, unsafe, future or undated facts',async t=>{
 const edits=[
  x=>x.code='600885',x=>x.queriedAt--,x=>x.queriedAt++,
  x=>x.items[0].mock=true,x=>x.withdrawn=true,x=>x.items[0].classification='strength-clue',
  x=>x.items[0].code='600885',x=>x.items[0].queriedAt++,x=>x.items[0].publicationDate='2026-12-22',
  x=>x.items[0].publicationDate='2026-02-29',x=>x.items[0].publishedAt=start,
  x=>x.items.push(x.items[0]),x=>x.items[0].url='javascript:alert(1)',
  x=>x.items[0].url=x.items[0].url.replace('600884','600885'),x=>x.items[0].url+='?access_token=private',
  x=>x.items[0].url=x.items[0].url.replace('.cn/', '.cn.evil/'),x=>x.items[0].source='unverified'
 ];
 let revision=0;
 const queue=createIssuerResearchQueue({clock:()=>start,fetchIssuerFacts(){
  const data=result(code);edits[revision](data);return data;
 }});
 t.after(queue.close);
 for(;revision<edits.length;revision++){
  queue.request(code,{revision});await turn();
  const value=queue.read(code,{revision});
  assert.equal(value.status,'unavailable',String(edits[revision]));
  assert.equal(value.items.length,0);
 }
});
test('a new event cannot bypass a provider cooldown',async t=>{
 let at=start,calls=0;
 const resumeAt=start+900000;
 const queue=createIssuerResearchQueue({clock:()=>at,fetchIssuerFacts(){
  calls++;
  return {code,status:'unavailable',items:[],attempts:[{status:'restricted',resumeAt}]};
 }});
 t.after(queue.close);
 queue.request(code);
 await turn();
 assert.equal(queue.read(code).retryAt,resumeAt);
 at=resumeAt-1;
 assert.equal(queue.request(code,{revision:2}).status,'unavailable');
 assert.equal(calls,1);
 at=resumeAt;
 assert.equal(queue.request(code,{revision:2}).status,'queued');
});
function matchedScan(){
 const quoteAt=Date.parse('2026-12-18T15:00:00+08:00');
 const quote={code,quoteAt,tradeDate:'2026-12-18',receivedAt:quoteAt+1,price:10,priceBasis:'unadjusted',quoteSource:'tencent'};
 const quoteRecordId=require('../src/core/quote-observation-view').quoteRecordId(quote);
 return {snapshotId:'d'.repeat(24),knownAt:start-1,day:quote.tradeDate,reportedBars:new Map([[code,{quote}]]),
  explanations:new Map([[code,{code,quoteRecordId,reasons:[{id:2,state:'hit'},{id:3,state:'unknown'}]}]])};
}
test('one public research version per issuer receipt and close batch, no future or expired evidence',async t=>{
 const {jointReadout}=require('../src/server/issuer-research-queue');
 const queue=createIssuerResearchQueue({clock:()=>start,fetchIssuerFacts:()=>result(code)});
 t.after(()=>queue.close());
 const queued=queue.request(code);
 assert.equal(jointReadout(queued,null,start).phase,'queued');
 await turn();
 const r=queue.read(code);
 const scan=matchedScan();
 const first=jointReadout(r,scan,start);
 assert.deepEqual(first.comparison.matched,[2]);
 assert.equal(first.links[0].timeBasis,'披露日晚于收盘日');
 assert.equal(first,jointReadout(r,scan,start+1));
 assert.notEqual(first.version,jointReadout(r,{...scan,snapshotId:'e'.repeat(24)},start+2).version);
 assert.equal(jointReadout(r,{...scan,knownAt:start+100},start+3).comparison,null);
 assert.equal(jointReadout(r,scan,r.expiresAt).phase,'expired');
 assert.equal(jointReadout(r,scan,start-1).items.length,0);
});

test('transcript binds to edition and time, changes shared version, cannot certify body',async t=>{
 const {jointReadout}=require('../src/server/issuer-research-queue');
 async function read(overrides){
  const data=result(code);
  data.supplement={code,publicationDate:data.items[0].publicationDate,edition:data.items[0].url,
   url:'https://money.finance.sina.com.cn/corp/view/vCB_AllBulletinDetail.php?stockid=600884&id=123',
   receivedAt:start,excerpt:'测试公告段落'.repeat(6),sha256:'a'.repeat(64),...overrides};
  const q=createIssuerResearchQueue({clock:()=>start,fetchIssuerFacts:()=>data});
  t.after(q.close);
  q.request(code);
  await turn();
  return jointReadout(q.read(code),null,start);
 }
 const good=await read({});
 assert.equal(good.supplement.code,code);
 assert.equal(good.items[0].bodyVerified,false);
 assert.notEqual((await read({sha256:'b'.repeat(64)})).version,good.version);
 for(const patch of [{code:'000001'},{receivedAt:start+1},{edition:'other'},{url:'https://example.org'},
                     {publicationDate:'2026-12-20'},{excerpt:'<b>bad</b>'.repeat(4)}]){
  const bad=await read(patch);
  assert.equal(bad.supplement,undefined);
  assert.equal(bad.items.length,1);
 }
});

test('one financial lookup per issuer revision, unavailable F10 never discards the directory',async t=>{
 const {jointReadout}=require('../src/server/issuer-research-queue');
 const {parseFinancials}=require('../src/core/public-stock-financials');
 let calls=0;
 const q=createIssuerResearchQueue({clock:()=>start,fetchIssuerFacts:()=>result(code),fetchIssuerPeriod:async()=>{
  if(++calls===3)throw Error('unavailable');
  return parseFinancials(JSON.stringify({success:true,result:{data:[{SECURITY_CODE:code,SECUCODE:code+'.SH',
   ORG_TYPE:'通用',CURRENCY:'CNY',REPORT_DATE:'2026-09-30',NOTICE_DATE:'2026-10-30',UPDATE_DATE:'2026-10-31',
   MGJYXJJE:calls}]}}),{symbol:code,receivedAt:start,kind:'period'});
 }});
 t.after(q.close);
 const versions=new Set();
 for(const revision of ['A','B','C']){
  for(let i=0;i<3;i++)q.request(code,{revision});
  await turn();
  const x=jointReadout(q.read(code,{revision}),null,start);
  assert.equal(x.items.length,1);
  assert.equal(x.financial?.values.operatingCashPerShare,revision==='C'?undefined:calls);
  versions.add(x.version);
 }
 assert.equal(calls,3);
 assert.equal(versions.size,3);
});

test('a revision arriving during an in-flight provider restriction still respects resumeAt',async t=>{
 let at=start;
 const calls=[],resumeAt=start+900000;
 const queue=createIssuerResearchQueue({clock:()=>at,fetchIssuerFacts:()=>new Promise(resolve=>calls.push(resolve))});
 t.after(queue.close);
 queue.request(code,{revision:1});
 await turn();
 queue.request(code,{revision:2});
 calls[0]({code,status:'unavailable',items:[],attempts:[{status:'restricted',resumeAt}]});
 await turn();await turn();
 assert.equal(calls.length,1);
 at=resumeAt-1;
 assert.equal(queue.request(code,{revision:3}).retryAt,resumeAt);
 at=resumeAt;
 assert.equal(queue.request(code,{revision:3}).status,'queued');
 await turn();
 assert.equal(calls.length,2);
 calls[1](result(code,at));
 await turn();
 assert.equal(queue.read(code,{revision:3}).status,'ready');
});

test('joint readout cannot reuse withdrawn matches or expose future supplemental evidence',async t=>{
 const {jointReadout}=require('../src/server/issuer-research-queue');
 const queue=createIssuerResearchQueue({clock:()=>start,fetchIssuerFacts:()=>result(code)});
 t.after(queue.close);
 queue.request(code);await turn();
 const r=queue.read(code);
 const scan=matchedScan();
 const first=jointReadout(r,scan,start);
 assert.deepEqual(first.comparison.matched,[2]);
 scan.explanations.clear();
 const next=jointReadout(r,scan,start+1);
 assert.deepEqual(next.comparison.matched,[]);
 assert.notEqual(first.version,next.version);
 assert.throws(()=>next.comparison.matched.push(99),TypeError);
 assert.throws(()=>next.links[0].label='wrong',TypeError);
 for(const key of ['supplement','financial']){
  const receipt={...r,[key]:{receivedAt:start+1}};
  assert.equal(jointReadout(receipt,null,start).phase,'expired');
 }
 assert.equal(jointReadout(r,null,NaN).phase,'expired');
});

test('same snapshot rejects withdrawn comparisons, retaining only dated genuine observations',async t=>{
 const {jointReadout}=require('../src/server/issuer-research-queue');
 const queue=createIssuerResearchQueue({clock:()=>start,fetchIssuerFacts:()=>result(code)});
 t.after(queue.close);
 queue.request(code);await turn();
 const receipt=queue.read(code);
 for(const field of ['withdrawn','simulated']){
  const scan=matchedScan();
  const quote=scan.reportedBars.get(code).quote;
  quote.quoteFreshness='stale';
  assert.deepEqual(jointReadout(receipt,scan,start).comparison.matched,[2]);
  scan.explanations.get(code)[field]=true;
  assert.deepEqual(jointReadout(receipt,scan,start).comparison.matched,[]);
  quote[field]=true;
  assert.equal(jointReadout(receipt,scan,start).comparison,null);
 }
});
