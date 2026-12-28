'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../em.js'),'utf8'),now=Date.parse('2026-12-10T10:00:00+08:00');
function fn(name){let a=source.indexOf('function '+name+'(');if(source.slice(a-6,a)==='async ')a-=6;const b=source.indexOf('\n}\n',a)+2;assert.ok(a>=0&&b>a,name);return source.slice(a,b);}
function harness(get,curl=get){
 class Clock extends Date{static now(){return now;}}
 const context=vm.createContext({
  require(name){assert.equal(name,'./src/core/fund-batch-coverage');return require('../src/core/fund-batch-coverage');},
  Date:Clock,EM:'https://eastmoney.invalid',get,curlGet:curl,delay:async()=>{},_srcWarn(){}});
 const a=source.indexOf('const _inflight = new Map();'),b=source.indexOf('const EM = ',a);
 vm.runInContext(source.slice(a,b),context);
 for(const name of ['pool','observedFlowNumber','uniqueFlowRows','flowProvenance','orderSizeFields','fetchBatchFlowEM'])vm.runInContext(fn(name),context);
 return {run:codes=>context.fetchBatchFlowEM(codes)};
}
const codes=Array.from({length:422},(_,i)=>String(i+1).padStart(6,'0'));
const members=url=>new URL(url).searchParams.get('secids').split(',').map(value=>value.split('.')[1]);
const reply=items=>({data:{diff:items.map(f12=>({f12,f62:0,f184:0}))}});
const flush=async()=>{for(let i=0;i<50;i++)await Promise.resolve();};
test('a restricted later batch retains completed real rows and stops new source admissions',async()=>{
 let release;const held=new Promise(resolve=>{release=resolve;});let calls=0,curls=0;
 const h=harness(async url=>{calls++;const m=members(url);if(m[0]==='000001')return held;throw Object.assign(Error('PRIVATE_VENDOR_ERROR'),{code:'MARKET_RESTRICTED',status:429,resumeAt:now+60000});},async()=>{curls++;throw Error('must not switch restricted transport');});
 const work=h.run(codes);await flush();assert.equal(calls,4);release(reply(codes.slice(0,100)));
 const rows=await work;assert.equal(rows.length,100);assert.equal(calls,4);assert.equal(curls,0);
 const c=rows.fundsCoverage;assert.equal(c.status,'partial');assert.equal(c.requested,422);assert.equal(c.returned,100);assert.equal(c.completeTodayRows,100);
 assert.equal(c.batches[4].attempts,0);assert.equal(c.batches[4].reasonCode,'NOT_STARTED_SOURCE_RESTRICTED');
 assert.equal(c.currentUseCertified,false);assert.equal(c.originalTimeKnownRows,0);assert.equal(rows[0].sourceTimestamp,null);
 assert.doesNotMatch(JSON.stringify(c),/PRIVATE_VENDOR_ERROR|https:/);assert.ok(Object.isFrozen(c)&&Object.isFrozen(c.batches));
});
test('all ordinary transport failures reject rather than masquerading as valid zero funds and the next attempt can recover',async()=>{
 let up=false,calls=0;
 const h=harness(async url=>{calls++;if(!up)throw Object.assign(Error('PRIVATE_URL timeout'),{code:'ETIMEDOUT'});return reply(members(url));});
 await assert.rejects(h.run(['000001']),e=>{assert.equal(e.code,'FUNDS_SOURCE_UNAVAILABLE');assert.equal(e.fundsCoverage.requested,1);assert.equal(e.fundsCoverage.returned,0);assert.equal(e.fundsCoverage.batches[0].attempts,2);assert.equal(e.fundsCoverage.batches[0].reasonCode,'TRANSPORT_FAILURE');assert.doesNotMatch(e.message+JSON.stringify(e.fundsCoverage),/PRIVATE_URL/);return true;});
 up=true;const rows=await h.run(['000001']);assert.equal(rows.length,1);assert.equal(rows[0].today,0);assert.equal(rows[0].pct,0);assert.equal(rows.fundsCoverage.status,'observed');assert.equal(rows.fundsCoverage.currentUseCertified,false);assert.ok(calls>1);
});
test('zero transport observations preserve the original restriction and never retry it through curl',async()=>{
 let calls=0,curls=0;
 const h=harness(async()=>{calls++;throw Object.assign(Error('limited'),{code:'MARKET_RESTRICTED',status:429,resumeAt:now+60000});},async()=>{curls++;return reply(codes);});
 await assert.rejects(h.run(codes),e=>e.code==='MARKET_RESTRICTED'&&e.status===429&&e.resumeAt===now+60000&&e.fundsCoverage.status==='unavailable');
 assert.ok(calls<=4);assert.equal(curls,0);
});
test('ordinary failed chunks do not erase other batches, change the requested denominator or invent metric zeroes',async()=>{
 const h=harness(async url=>{const m=members(url);if(m[0]==='000101')throw Error('offline');return reply(m);});
 const rows=await h.run(codes);assert.equal(rows.length,322);assert.equal(rows.fundsCoverage.requested,422);assert.equal(rows.fundsCoverage.returned,322);assert.equal(rows.fundsCoverage.status,'partial');
 assert.equal(rows.fundsCoverage.batches[1].attempts,2);assert.equal(rows.fundsCoverage.batches[1].returned,0);assert.equal(rows.some(row=>row.code==='000101'),false);
 assert.equal(rows.fundsCoverage.batches[1].missingCodes.length,100);assert.equal(rows.fundsCoverage.batches[1].missingCodes[0],'000101');
});
test('wrong identifiers and conflicting duplicates are failures, while explicit missing fields stay null',async()=>{
 for(const diff of [[{f12:'000002',f62:1}],[{f12:'000001',f62:1},{f12:'000001',f62:2}]]){
  await assert.rejects(harness(async()=>({data:{diff}})).run(['000001']),e=>e.code==='FUNDS_SOURCE_UNAVAILABLE'&&e.fundsCoverage.batches[0].reasonCode==='NO_USABLE_ROWS');
 }
 const rows=await harness(async()=>({data:{diff:[{f12:'000001',f62:'-',f184:null}]}})).run(['000001']);
 assert.equal(rows.length,1);assert.equal(rows[0].today,null);assert.equal(rows[0].pct,null);assert.equal(rows.fundsCoverage.observedMetricRows,0);assert.equal(rows.fundsCoverage.completeTodayRows,0);
 assert.equal(rows.fundsCoverage.batches[0].reasonCode,'INCOMPLETE_TODAY_FIELDS');assert.equal(rows.fundsCoverage.batches[0].incompleteTodayCodes[0],'000001');
 assert.equal(Object.keys(rows).includes('fundsCoverage'),false);
});
test('empty or invalid input has no supplier work and cannot be a successful coverage claim',async()=>{
 let calls=0;const rows=await harness(async()=>{calls++;throw Error();}).run([null,'bad']);
 assert.equal(calls,0);assert.equal(rows.length,0);assert.equal(rows.fundsCoverage.status,'empty-request');
});
test('an explicit failure or withdrawal cannot become observed zero funds on a successful transport',async()=>{
 const clean=reply(['000001']);
 for(const invalid of [{...clean,rc:1},{...clean,success:false},{data:{...clean.data,withdrawn:true}},
  {data:{...clean.data,synthetic:true}},{...clean,fundsMode:'delayed'}]){
  await assert.rejects(harness(async()=>invalid).run(['000001']),e=>
   e.code==='FUNDS_SOURCE_UNAVAILABLE'&&e.fundsCoverage.returned===0&&e.fundsCoverage.batches[0].attempts===1);
 }
});
test('one adverse row fences that identity including clean duplicates and retains other genuine zeroes',async()=>{
 for(const patch of [{source:'sina'},{symbol:'000002'},{f13:1},{unit:'USD'},{fundsWithdrawn:true},{fundsStatus:'delayed'},
  {fundsFreshness:'stale'},{status:'withdrawn'},{state:'revoked'},{status:'delayed'},{status:'expired'},
  {status:'stale'},{fundsSourceConflict:null},{mock:true},{mainInflow:1}]){
  const input=reply(['000001','000002','000001']);
  Object.assign(input.data.diff[2],patch);
  const rows=await harness(async()=>input).run(['000001','000002']);
  assert.deepEqual(Array.from(rows,r=>r.code),['000002'],JSON.stringify(patch));
  assert.equal(rows[0].today,0);
  assert.equal(rows.fundsCoverage.status,'partial');
  assert.equal(rows.fundsCoverage.batches[0].missingCodes[0],'000001');
 }
});
test('a stale funds timestamp or mismatched date cannot acquire a fresh local receipt',async()=>{
 const valid=reply(['000001']);
 Object.assign(valid.data.diff[0],{fundsTradeDate:'2026-12-10',sourceTimestamp:now-15000,f13:0});
 const rows=await harness(async()=>valid).run(['000001']);
 assert.equal(rows[0].today,0);
 assert.equal(rows[0].sourceTimestamp,null);
 for(const patch of [{fundsTradeDate:'2026-12-09'},{tradeDate:'2026-12-09'},{sourceTimestamp:now-86400000},{sourceTimestamp:now-15001},
  {fundsSourceTimestamp:now-1000,retrievedAt:now-2000},{sourceTimestamp:now-1000,fundsRetrievedAt:now-2000},
  {fundsRetrievedAt:now-60000},{retrievedAt:now-15001},{receivedAt:now-15001}]){
  const input=reply(['000001']);
  Object.assign(input.data.diff[0],patch);
  await assert.rejects(harness(async()=>input).run(['000001']),e=>e.code==='FUNDS_SOURCE_UNAVAILABLE');
 }
});
