'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createQuoteCrossCheck}=require('../src/core/quote-cross-check');
const {createMarketRequestGovernor}=require('../src/core/market-request-governor');

const time=Date.parse('2026-11-20T10:00:00+08:00');
function fixture(readIfind) {
  let now=time, openDay=true, prices={tencent:10,eastmoney:10}, limited=false, release;
  const reads=[];
  const governor=createMarketRequestGovernor({now:()=>now,minIntervalMs:0});
  const check=createQuoteCrossCheck({clock:()=>now,isOpenDay:()=>openDay,governor,readIfind,fetchImpl:async(url,options)=>{
    assert.equal(options.redirect,'manual');
    const provider=governor.state(url).provider;
    reads.push(provider);
    if(limited&&provider==='eastmoney')return new Response(null,{status:429,headers:{'retry-after':'120'}});
    if(provider==='sina')return new Response(null,{status:403});
    if(provider==='eastmoney')return new Response(JSON.stringify({rc:0,data:{f43:prices.eastmoney,f47:12,f57:'600001',f60:9.9,f86:now/1000}}));
    const fields=Array(31).fill('');fields[2]='600001';fields[3]=prices.tencent;fields[4]=9.9;fields[6]=12;
    fields[30]=new Date(now+28800000).toISOString().replace(/[-:T]/g,'').slice(0,14);
    if(release)await release;
    return new Response(`v_sh600001="${fields.join('~')}";`);
  }});
  return {check,governor,reads,setTime:value=>{now=value;},halt:()=>{openDay=false;},prices,restrict:()=>{limited=true;},
   delay:()=>{let done;release=new Promise(resolve=>{done=resolve;});return done;}};
}

test('three sources share a per-process request budget, same-stock callers and original supplier times',async()=>{
  const f=fixture(),release=f.delay(),first=f.check('600001'),second=f.check('600001');
  assert.equal((await f.check('600002')).status,'rate-limited');
  release();
  const [left,right]=await Promise.all([first,second]);
  assert.equal(left.status,'sources-agree-unverified');
  assert.deepEqual(left.supportingProviders,['eastmoney','tencent']);
  assert.equal(left.quoteAt,time);assert.equal(left.referencePrice,10);assert.equal(left.comparisonStartedAt,time);
  assert.equal(left.canTrade,false);assert.equal(left.canNotify,false);
  assert.deepEqual(left,right);assert.deepEqual(f.reads.sort(),['eastmoney','sina','tencent']);
  f.setTime(time+29000);
  assert.equal((await f.check('600001')).checkedAt,left.checkedAt,'reuse keeps the actual earlier observation time');
  assert.equal(f.reads.length,3);
  f.setTime(time+30000);f.prices.eastmoney=12;
  const conflict=await f.check('600001');
  assert.equal(conflict.status,'source-price-or-time-conflict');assert.equal(conflict.referencePrice,null);assert.equal(conflict.comparisonStartedAt,time+30000);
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
