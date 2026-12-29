'use strict';
// MD36. Controlled original quote wire, never live observations or credentials.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createRequire}=require('node:module');
const file=require.resolve('./batch-quote-publication.test.js');
const source=fs.readFileSync(file,'utf8');
const {harness,quote}=Function('require','__dirname',source.slice(0,source.indexOf('\ntest('))+
 '\nreturn {harness,quote};')(createRequire(file),path.dirname(file));
const at=s=>Date.parse('2026-12-29T'+s+'+08:00'),start=at('10:00:00');
const ids=['000001','000002'];
const spot=(f12,t=start)=>({f12,f13:0,f14:'sample',f2:10,f3:0,f5:200,f6:200000,f124:t/1000});
const sourceDay=h=>{h.api.setProviderCalendar(day=>day==='2026-12-29');return h;};
const view=(h,provider='eastmoney')=>h.api.backoffStats().focusQuotes[provider].currentSession;
const trigger=(h,codes=ids)=>h.api.fetchBatchSnapshot(codes,{monitor:true});
function wire(level,patch){
 const packet={rc:0,data:{diff:ids.map(id=>spot(id))}};
 Object.assign(level==='root'?packet:level==='data'?packet.data:packet.data.diff[0],patch);
 return sourceDay(harness({now:start,rawEM:async()=>packet,secondary:async()=>[]}));
}
test('MD36 supplier restrictions must survive the original envelope, data and stock projection',async()=>{
 const leaks=[];
 for(const level of ['root','data','row']){
  const original=wire(level,{firstKnownAt:start,feed:{quality:{publishedAt:start}},validUntil:start});
  assert.deepEqual(Array.from(await trigger(original),q=>q.code),ids);
  assert.equal(view(original).latest.eligible15s,2);
  for(const patch of [{firstKnownAt:start+1},{publishedAt:start+1},{validUntil:start-1},
    {quality:{revoked:true}},{feed:{quality:{firstKnownAt:start+1}}},{sourceReceipt:{quality:{withdrawn:true}}},
    {sourceReceipt:{expiresAt:start-1}},{feed:{quality:{quoteSource:'tencent'}}}]){
   const f=wire(level,patch);
   let actual;
   try{actual=await trigger(f);}catch(error){assert.match(error.message,/Eastmoney quote rejected/);actual=[];}
   const wanted=level==='row'?1:0;
   const historic=view(f);
   if(actual.length!==wanted||actual.some(r=>r.code===ids[0])||historic.latest.eligible15s!==wanted||historic.inWindow!==wanted)
    leaks.push([level,patch]);
  }
 }
 assert.deepEqual(leaks,[]);
});
test('MD36 earlier provider deadlines survive waiting on a different stock and do not renew on read',async()=>{
 for(const level of ['root','data','row']){
  for(const lag of [5000,5001]){
   const d={rc:0,data:{diff:[spot(ids[0])]}};
   Object.assign(level==='root'?d:level==='data'?d.data:d.data.diff[0],
      {validUntil:start+10000,feed:{quality:{expiresAt:start+5000}}});
   const h=sourceDay(harness({now:start,rawEM:async()=>d,secondary:async(wanted,c)=>{
    c.set(start+lag);
    return wanted.map(code=>quote(code,c.now(),{quoteSource:'tencent'}));
   }}));
   const rows=await trigger(h);
   const chosen=rows.find(x=>x.code===ids[0]);
   if(lag===5000){
    assert.equal(chosen?.quoteSource,'eastmoney');
    assert.equal(chosen.validUntil,start+5000);
    const {quoteUseEligibility}=require('../src/core/quote-observation-view');
    assert.equal(quoteUseEligibility(chosen,start+lag).canNotify,true);
    assert.equal(quoteUseEligibility(chosen,start+lag+1).canNotify,false);
   }else{
    assert.notEqual(chosen?.quoteSource,'eastmoney');
    assert.equal(view(h).inWindow,0);
    assert.equal(view(h).latest.eligible15s,0);
    assert.equal(view(h,'tencent').inWindow,2);
   }
  }
 }
});
test('MD36 an empty or missing link cannot improve the ranking of a backup with an expired provider receipt',async()=>{
 const h=sourceDay(harness({now:start,primary:async()=>[],secondary:async(wanted,c)=>
  wanted.map(code=>quote(code,c.now()-1000,{quoteSource:'tencent',receivedAt:c.now(),sourceReceipt:{validUntil:c.now()+1000}}))}));
 for(const i of [0,1,2]){h.set(start+5000*i);await trigger(h);}
 const stats=()=>h.api.backoffStats();
 h.advance(1000);
 assert.equal(stats().focusPricePreference,'tencent');
 h.advance(1);
 assert.equal(stats().focusPricePreference,'eastmoney');
 // The original 15-second age remains a separate, unchanged observation.
 assert.equal(view(h,'tencent').latestAges.sourceAgeMs.max,2001);
 assert.equal(view(h,'tencent').latestAges.receiptAgeMs.max,1001);
});
test('MD36 exclude a lunch quote from the new session, and a last morning response received after the cutoff',async()=>{
 const bad=[];
 for(const [tick,now] of [['11:29:59','11:30:00'],['11:30:02','11:30:04'],['12:59:59','13:00:00']]){
  const h=sourceDay(harness({now:at(now),primary:async codes=>codes.map(code=>quote(code,at(tick),{receivedAt:at(now)})),secondary:async()=>[]}));
  const rows=await trigger(h);
  if(rows.some(q=>q.canTrade===true||q.canNotify===true))bad.push([tick,now]);
  if(now==='13:00:00')assert.equal(view(h).latest.eligible15s,0);
 }
 assert.deepEqual(bad,[]);
 for(const tick of ['09:25:00','11:29:59','13:00:00','14:57:00']){
  const h=sourceDay(harness({now:at(tick),primary:async codes=>codes.map(code=>quote(code,at(tick))),secondary:async()=>[]}));
  assert.equal((await trigger(h)).length,2);
 }
});
test('MD36 repeated copies of the same source tick must not prolong the shorter supplier deadline',async()=>{
 const fail=[];
 for(const reversed of [false,true]){
  const repeated=[{...spot(ids[0]),validUntil:start+9000},{...spot(ids[0]),quality:{expiresAt:start+2}}];
  if(reversed)repeated.reverse();
  const f=sourceDay(harness({now:start,rawEM:async()=>({data:{diff:[...repeated,spot(ids[1])]}}),secondary:async()=>[]}));
  const rows=await trigger(f);
  if(rows.length!==2||rows[0].validUntil!==start+2||rows[1].validUntil!=null)fail.push(reversed);
 }
 assert.deepEqual(fail,[]);
});
test('MD36 revoked duplicate is not an advancing tick, while a strictly newer same-stock original remains usable',async()=>{
 const fail=[];
 for(const reversed of [false,true])for(const patch of [{revoked:true},{quality:{withdrawn:true}},{validUntil:start-1}]){
  for(const fresh of [false,true]){
   const repeated=[spot(ids[0],fresh?start:start-1000),{...spot(ids[0],start-1000),...patch}];
   if(reversed)repeated.reverse();
   const f=sourceDay(harness({now:start,rawEM:async()=>({data:{diff:[...repeated,spot(ids[1])]}}),secondary:async()=>[]}));
   const rows=await trigger(f);
   if(rows.length!==(fresh?2:1)||view(f).latest.eligible15s!==rows.length)fail.push([reversed,patch,fresh]);
   assert.ok(rows.some(x=>x.code===ids[1]));
  }
 }
 assert.deepEqual(fail,[]);
});
