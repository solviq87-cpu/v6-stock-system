'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
// Same offline VM, clock, provider budgets and simulated transport as the
// original 128-security stress run. Do not load its unrelated test cases.
const raw=fs.readFileSync(require.resolve('./em-request-budget.test.js'),'utf8');
const prefix=raw.slice(0,raw.indexOf('const rejected = promise'));
assert.ok(prefix.includes('function fixture(')&&!prefix.includes("test('"));
const fixture=new Function('require',prefix+'\nreturn fixture;')(require);
const dates=['05','06','09','10','11','12'].map(d=>'2026-11-'+d);
const code=i=>String(i+1).padStart(6,'0');
const symbols=Array.from({length:128},(_,i)=>code(i));
const price=s=>+(10+Number(s)/100).toFixed(2);
const primary='https://push2his.eastmoney.com',backup='https://web.ifzq.gtimg.cn';
function reply(url,broken=false){
 const query=new URL(url).searchParams;
 if(url.startsWith(primary)){
  const code=query.get('secid').slice(2);
  const klines=broken?[]:dates.map(day=>[day,10,price(code),13,9,100,100000,2,0,0,1].join(','));
  return {body:JSON.stringify({data:{code,klines}})};
 }
 assert.ok(url.startsWith(backup));
 const key=query.get('param').split(',')[0];
 const qfqday=dates.map(day=>[day,'10',String(price(key.slice(2))),'13','9','100']);
 return {body:JSON.stringify({data:{[key]:{qfqday}}})};
}
function drained(h){
 const a=h.api.backoffStats().historyAdmission;
 assert.equal(a.active,0);
 assert.equal(a.waiting,0);
 assert.equal(h.api.inflightSize(),0);
 assert.equal(h.api.backoffStats().emKlineProbing,false);
}
for(const mode of ['healthy','broken','pool20','bulk10']){
 test('128 independent daily reads: '+mode,async t=>{
  const broken=mode!=='healthy';
  const h=fixture({respond:url=>reply(url,broken)});
  if(broken){
   for(let i=0;i<3;i++){
    const pending=h.api.fetchKline(code(i),6);
    await h.advance(1100);
    assert.equal((await pending).src,'tx');
   }
   assert.equal(h.api.emKlineDown(),true);
   await h.advance(300000);
  }
  const before=h.starts.length;
  const fetch=s=>h.api.fetchKline(s,6);
  const job=mode==='pool20'?h.api.pool(symbols,fetch,20):
   mode==='bulk10'?h.api.fetchKlineBulk(symbols,6,10).then(batch=>symbols.map(s=>batch.map.get(s))):
   Promise.all(symbols.map(fetch));
  await h.advance(150000);
  const rows=await job;
  assert.equal(rows.length,128);
  for(const [i,row] of rows.entries()){
   assert.equal(row?.code,symbols[i]);
   assert.equal(row.src,broken?'tx':'em');
   assert.equal(row.coverage.complete,true);
   assert.equal(row.rows.length,6);
   assert.ok(row.rows.every((r,j)=>r.date===dates[j]&&r.close===price(symbols[i])));
   assert.equal(row.amountMethod,broken?'close-times-volume-estimate':'reported');
  }
  const starts=h.starts.slice(before);
  for(const url of [primary,backup]){
   const calls=starts.filter(x=>x.url.startsWith(url));
   assert.ok(calls.every((x,i)=>!i||x.at-calls[i-1].at>=1000));
   assert.equal(h.governor.measure(url).queueRejected,0);
  }
  assert.equal(starts.length,broken?129:128);
  assert.equal(starts.filter(x=>x.url.startsWith(primary)).length,broken?1:128);
  assert.equal(h.api.backoffStats().historyAdmission.expired,0);
  drained(h);
  t.diagnostic(JSON.stringify({mode,securities:rows.length,requests:starts.length,elapsedVirtualMs:starts.at(-1).at-starts[0].at}));
 });
}
test('saturated FIFO preserves same-key joins and leaves provider access for quotes',async()=>{
 const quote='https://push2.eastmoney.com/urgent';
 const h=fixture({respond:url=>url===quote?{body:'{"price":12}'}:reply(url)});
 const stats=()=>h.api.backoffStats().historyAdmission;
 const capacity=stats().limit+stats().maxWaiting;
 const jobs=Array.from({length:capacity},(_,i)=>h.api.fetchKline(code(i),6));
 const duplicate=h.api.fetchKline(code(capacity-1),6);
 assert.equal(await h.api.fetchKline(code(capacity-1),7),null);
 assert.equal(stats().full,1);
 assert.equal(stats().waiting,stats().maxWaiting);
 const priority=h.api.get(quote);
 await h.advance(8000);
 assert.equal((await priority).price,12);
 assert.ok(h.starts.find(x=>x.url===quote).at<=6000);
 await h.advance(140000);
 const results=await Promise.all(jobs);
 assert.equal(await duplicate,results.at(-1));
 assert.equal(h.starts.length,capacity+1);
 assert.equal(h.api.backoffStats().klineUnavailableCount,0);
 drained(h);
});
test('expired waiters never dispatch after a clock stall and later callers can retry',async()=>{
 const h=fixture({respond:url=>reply(url)});
 const {limit,maxWaitMs}=h.api.backoffStats().historyAdmission;
 const jobs=Array.from({length:limit+1},(_,i)=>h.api.fetchKline(code(i),6));
 h.stall(maxWaitMs);
 await h.advance(50000);
 assert.equal((await Promise.all(jobs)).at(-1),null);
 assert.equal(h.api.backoffStats().historyAdmission.expired,1);
 assert.ok(h.starts.every(r=>!r.url.includes(code(limit))));
 drained(h);
 const retry=h.api.fetchKline(code(limit),6);
 await h.advance(4000);
 assert.equal((await retry).code,code(limit));
 drained(h);
});
test('all-source restrictions drain the local queue without dispatching through a cooldown',async()=>{
 let denied=true;
 const h=fixture({respond:url=>denied?{status:429,headers:{'retry-after':'120'}}:reply(url)});
 const calls=Promise.allSettled(symbols.slice(0,20).map(s=>h.api.fetchKline(s,6)));
 await h.advance(15000);
 const results=await calls;
 assert.ok(results.every(r=>r.status==='rejected'&&r.reason.code==='MARKET_RESTRICTED'));
 assert.equal(h.starts.length,3);
 drained(h);
 denied=false;
 await h.advance(120000);
 const retry=h.api.fetchKline(code(0),6);
 await h.advance(2000);
 assert.equal((await retry).src,'em');
 assert.equal(h.starts.length,4);
 drained(h);
});
