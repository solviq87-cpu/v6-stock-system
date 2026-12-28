'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createQuoteCrossCheck}=require('../src/core/quote-cross-check');
const {createMarketRequestGovernor}=require('../src/core/market-request-governor');

const time=Date.parse('2026-11-20T10:00:00+08:00');
function fixture(readIfind) {
  let now=time, openDay=true, prices={tencent:10,eastmoney:10}, limited=false, release;
  const reads=[], cacheModes=[];
  const governor=createMarketRequestGovernor({now:()=>now,minIntervalMs:0});
  const check=createQuoteCrossCheck({clock:()=>now,isOpenDay:()=>openDay,governor,readIfind,fetchImpl:async(url,options)=>{
    assert.equal(options.redirect,'manual');
    const provider=governor.state(url).provider;
    assert.deepEqual(options.headers,provider==='sina'?{Referer:'https://finance.sina.com.cn/'}:undefined);
    reads.push(provider);cacheModes.push(options.cache);
    if(limited&&provider==='eastmoney')return new Response(null,{status:429,headers:{'retry-after':'120'}});
    if(provider==='sina')return new Response(null,{status:403});
    if(provider==='eastmoney')return new Response(JSON.stringify({rc:0,data:{f43:prices.eastmoney,f47:12,f57:'600001',f60:9.9,f86:now/1000}}));
    const fields=Array(31).fill('');fields[2]='600001';fields[3]=prices.tencent;fields[4]=9.9;fields[6]=12;
    fields[30]=new Date(now+28800000).toISOString().replace(/[-:T]/g,'').slice(0,14);
    if(release)await release;
    return new Response(`v_sh600001="${fields.join('~')}";`);
  }});
  return {check,governor,reads,cacheModes,setTime:value=>{now=value;},halt:()=>{openDay=false;},prices,restrict:()=>{limited=true;},
   delay:()=>{let done;release=new Promise(resolve=>{done=resolve;});return done;}};
}

test('three sources share a per-process request budget, same-stock callers and original supplier times',async()=>{
  const f=fixture(),release=f.delay(),first=f.check('600001'),second=f.check('600001');
  assert.equal((await f.check('600002')).status,'rate-limited');
  release();
  const [left,right]=await Promise.all([first,second]);
  assert.equal(left.status,'sources-agree-unverified');
  assert.deepEqual(left.supportingProviders,['eastmoney','tencent']);
  const refused=left.sourceStatuses.find(s=>s.provider==='sina');
  assert.equal(refused.failureKind,'access-denied');
  assert.equal(refused.httpStatus,403);
  assert.equal(refused.inConsensus,false);
  assert.ok(left.sourceStatuses.filter(s=>s.inConsensus).every(s=>!Object.hasOwn(s,'failureKind')));
  assert.equal(left.quoteAt,time);assert.equal(left.referencePrice,10);assert.equal(left.comparisonStartedAt,time);
  assert.equal(left.canTrade,false);assert.equal(left.canNotify,false);
  assert.deepEqual(left,right);assert.deepEqual(f.reads.sort(),['eastmoney','sina','tencent']);
  f.setTime(time+29000);
  assert.equal((await f.check('600001')).checkedAt,left.checkedAt,'reuse keeps the actual earlier observation time');
  assert.equal(f.reads.length,3);
  f.setTime(time+30000);f.prices.eastmoney=12;
  const conflict=await f.check('600001');
  assert.equal(conflict.status,'source-price-or-time-conflict');assert.equal(conflict.referencePrice,null);assert.equal(conflict.comparisonStartedAt,time+30000);
  const held=conflict.sourceStatuses.find(s=>s.provider==='sina');
  assert.equal(held.failureKind,'cooldown');
  assert.equal(held.httpStatus,null);
  assert.equal(f.reads.filter(id=>id==='sina').length,1,'supplier cooldown prevents a second blocked request');
});

test('holidays, lunch, close and an in-flight boundary cannot publish a reference price',async()=>{
  // Independent session cases must not rewind one process clock.
  for(const clock of ['2026-11-20T09:25:00+08:00','2026-11-20T11:30:00+08:00','2026-11-20T15:00:00+08:00','2026-11-21T10:00:00+08:00']){
    const f=fixture();f.setTime(Date.parse(clock));assert.equal((await f.check('600001')).status,'session-closed');
    assert.equal(f.reads.length,0);
  }
  const f=fixture();f.setTime(time);f.halt();assert.equal((await f.check('600001')).status,'session-closed');
  assert.equal(f.reads.length,0);
  const g=fixture(),release=g.delay(),pending=g.check('600001');
  g.setTime(Date.parse('2026-11-20T11:30:00+08:00'));release();
  assert.equal((await pending).status,'session-closed');
});

test('a 429 is recorded without retry or promotion of the remaining single source',async()=>{
  const f=fixture();f.restrict();
  const result=await f.check('600001');
  assert.equal(result.status,'insufficient-comparable-sources');
  assert.equal(result.referencePrice,null);
  assert.equal(f.governor.state('https://push2.eastmoney.com').cooldownUntil,time+120000);
  f.setTime(time+30000);await f.check('600001');
  assert.equal(f.reads.filter(id=>id==='eastmoney').length,1);
});

test('a clock rollback from a later closed session rejects even if the earlier day is also closed',async()=>{
  const f=fixture();
  f.setTime(Date.parse('2026-11-21T10:00:00+08:00'));
  assert.equal((await f.check('600001')).status,'session-closed');
  f.setTime(Date.parse('2026-11-20T09:25:00+08:00'));
  const result=await f.check('600001');
  assert.equal(result.status,'clock-invalid');assert.equal(result.checkedAt,null);
  assert.equal(result.referencePrice,null);assert.equal(f.reads.length,0);
});

test('cross-check consumes the original per-provider receipt instead of losing or restamping it',async()=>{
  const f=fixture();
  const release=f.delay(),pending=f.check('600001');
  // Allow the immediate Eastmoney response to finish before the delayed peer.
  await new Promise(setImmediate);
  f.setTime(time+2000);release();
  const result=await pending;
  assert.equal(result.status,'sources-agree-unverified');
  assert.equal(result.comparisonStartedAt,time);
  assert.equal(Date.parse(result.checkedAt),time+2000);
  const byProvider=Object.fromEntries(result.sourceStatuses.map(s=>[s.provider,s]));
  assert.equal(byProvider.eastmoney.receivedAt,time);
  assert.equal(byProvider.tencent.receivedAt,time+2000);
  assert.equal(byProvider.eastmoney.quoteAt,time);
  assert.equal(byProvider.tencent.quoteAt,time);
  assert.equal(byProvider.eastmoney.receiptStatus,'bounded-local-receipt-unverified');
  assert.equal(byProvider.tencent.receiptStatus,'bounded-local-receipt-unverified');
  assert.equal(byProvider.sina.receivedAt,null);
  assert.equal(byProvider.sina.receiptStatus,'missing');
  assert.equal(result.receiptCoverage.supportingWithLocalReceipt,2);
  assert.equal(result.receiptCoverage.supportingWithin15Seconds,2);
  assert.equal(result.receiptCoverage.allSupportingReceiptsKnown,true);
  assert.equal(result.receiptCoverage.independentReceiptVerification,false);
  assert.equal(result.canTrade,false);
  assert.equal(result.canNotify,false);
  f.setTime(time+15000);
  const cached=await f.check('600001');
  assert.equal(cached.sourceStatuses.find(s=>s.provider==='eastmoney').receivedAt,time);
  f.setTime(time+15001);
  const expired=await f.check('600001');
  assert.equal(expired.status,'cached-evidence-expired');
  assert.equal(expired.referencePrice,null);
  assert.deepEqual(expired.sourceStatuses,[]);
});

test('official source uses existing single flight; original public decision reference stays separate',async()=>{
 let calls=0;
 const f=fixture(async code=>{calls++;return {id:'ifind',status:'fresh-unverified',requestAttempted:true,dataVol:4,quote:{code,exchange:'SH',currency:'CNY',adjustment:'unadjusted',status:'market-state-unverified',price:10,previousClose:9.9,quoteAt:time-2000,receivedAt:time}};});
 const release=f.delay(),a=f.check('600001'),b=f.check('600001');release();
 const [first,joined]=await Promise.all([a,b]);
 assert.deepEqual(first,joined);assert.equal(calls,1);assert.equal(first.referencePrice,10);assert.deepEqual(first.supportingProviders,['eastmoney','tencent']);
 assert.ok(first.ifindResearch.supportingProviders.includes('ifind'));assert.equal(first.ifindResearch.canTrade,false);
 f.setTime(time+13000);assert.ok((await f.check('600001')).ifindResearch);
 f.setTime(time+13001);const result=await f.check('600001');assert.equal(result.referencePrice,10);assert.equal(result.ifindResearch,null);assert.equal(result.ifindProbe.status,'expired');assert.equal(calls,1);
});
test('optional provider failure preserves original public consensus',async()=>{
 const f=fixture(async()=>{throw Error('optional provider failure');});
 const r=await f.check('600001');assert.equal(r.referencePrice,10);assert.equal(r.ifindResearch,null);assert.equal(r.ifindProbe.status,'unavailable');assert.equal(r.canTrade,false);
});
test('closed market makes no optional calls',async()=>{
 let calls=0;const f=fixture(async()=>{calls++;throw Error('should not call');});f.halt();assert.equal((await f.check('600001')).status,'session-closed');assert.equal(calls,0);
});

test('explicit single-stock reads cannot join a prior request or borrow its still-fresh cache',async()=>{
 const f=fixture(),release=f.delay();
 const first=f.check('600001');
 const blocked=f.check('600001',{freshOnly:true});
 release();
 const [prior,join]=await Promise.all([first,blocked]);
 assert.equal(prior.referencePrice,10);
 for(const wait of [0,1,15000,15001,29999]){
  f.setTime(time+wait);
  const result=await f.check('600001',{freshOnly:true});
  assert.equal(result.status,'rate-limited');
  assert.equal(result.referencePrice,null);
  assert.deepEqual(result.sourceStatuses,[]);
  assert.equal(result.canNotify,false);
 }
 assert.equal(join.status,'rate-limited');
 assert.equal(f.reads.length,3);
 f.prices.eastmoney=10.5;f.prices.tencent=10.5;
 f.setTime(time+30000);
 const fresh=await f.check('600001',{freshOnly:true});
 assert.equal(fresh.referencePrice,10.5);
 assert.equal(fresh.comparisonStartedAt,time+30000);
 assert.equal(fresh.quoteAt,time+30000);
 assert.equal(fresh.canTrade,false);
 assert.equal(fresh.canNotify,false);
 // Sina's first 403 keeps its original provider cooldown in force.
 assert.deepEqual(f.reads.slice(3).sort(),['eastmoney','tencent']);
 assert.deepEqual(f.cacheModes.slice(3),['no-store','no-store']);
});

test('a new request is not proof of freshness when the provider wait exhausts fifteen seconds',async()=>{
 const f=fixture(),release=f.delay(),read=f.check('600001',{freshOnly:true});
 await new Promise(setImmediate);
 f.setTime(time+15001);release();
 const r=await read;
 assert.equal(r.referencePrice,null);
 assert.equal(r.canNotify,false);
 assert.equal(r.canTrade,false);
 assert.equal(f.reads.length,3);
});

test('the original editor POST rejects duplicate symbols, asks for a new read, and rechecks editor after waiting',async()=>{
 const server=require('node:fs').readFileSync(require.resolve('../server.js'),'utf8');
 const start=server.indexOf("  if (p === '/api/quote-cross-check') {");
 const end=server.indexOf("  if (p === '/api/smallyang'",start);
 assert.ok(start>0&&end>start);
 const calls=[];
 let editor=true;
 const dispatch=new Function('p','req','res','u','requireEditor','supportsQuoteCheck','json','checkStockQuote',server.slice(start,end));
 const route=(query,read)=>dispatch('/api/quote-cross-check',{method:'POST'},{setHeader(){}},
  new URL('http://localhost/?'+query),()=>editor,require('../src/core/quote-cross-check').supportsQuoteCheck,
  (_res,body)=>body,read);
 assert.equal((await route('code=600001&code=600000',async()=>{calls.push('wrong');})).ok,false);
 assert.equal(calls.length,0);
 const samplerStart=server.indexOf('const checkStockQuote=async (code,automatic=null)=>');
 const samplerEnd=server.indexOf('let _quoteAnomalyIntake',samplerStart);
 const check=new Function('readStockCrossCheck','decisionCrossChecks',server.slice(samplerStart,samplerEnd)+';return checkStockQuote;')(
  async(code,options)=>{calls.push([code,options]);return {code,status:'rate-limited'};},new Map());
 assert.equal((await route('code=600001',check)).status,'rate-limited');
 assert.deepEqual(calls,[['600001',{freshOnly:true}]]);
 assert.equal(await route('code=600001',async()=>{editor=false;return {code:'600001',referencePrice:10};}),undefined);
});
