'use strict';
// MD36. Controlled original quote wire, never live observations or credentials.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createRequire}=require('node:module');
const file=require.resolve('./batch-quote-publication.test.js');
const source=fs.readFileSync(file,'utf8');
const {harness,quote,wire:quoteLine}=Function('require','__dirname',source.slice(0,source.indexOf('\ntest('))+
 '\nreturn {harness,quote,wire};')(createRequire(file),path.dirname(file));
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
test('MD36 queued focus reads stop at lunch before either wire and do not change ordinary dispatch',async()=>{
 const file=require.resolve('./em-request-budget.test.js');
 const text=fs.readFileSync(file,'utf8');
 const {fixture,epoch}=Function('require','__dirname',text.slice(0,text.indexOf('\ntest('))+
   '\nreturn {fixture,epoch};')(createRequire(file),path.dirname(file));
 const report=[];
 for(const tx of [true,false])for(const monitor of [true,false]){
  const f=fixture({respond:()=>({body:'{"rc":0,"data":{"diff":[]}}'})});
  f.stall(89*60000+59500);
  const run=(id,focus)=>tx?f.api.fixture.requestQuoteBytes('https://qt.gtimg.cn/q=sh60000'+id,{focusWire:focus}):
   f.api.fixture.fetchBatchSnapshotEM(['60000'+id],{monitor:focus});
  const settled=Promise.allSettled([run(1,true),run(2,monitor)]);
  await f.advance(3500);
  const [first,second]=await settled;
  assert.equal(first.status,'fulfilled');
  assert.equal(epoch+f.starts[0].at,Date.parse('2026-11-13T11:29:59.500+08:00'));
  if(monitor?second.reason?.rejectedBeforeStart!==true||f.starts.length!==1:second.status!=='fulfilled'||f.starts.length!==2)
    report.push([tx,monitor,second.status,f.starts.length]);
 }
 assert.deepEqual(report,[]);
});
test('MD36 a prior focus request cannot publish or restart fallback across lunch or midnight',async()=>{
 const leaks=[];
 for(const after of [at('11:30:00'),at('13:00:00'),start+86400000])for(const partial of [false,true]){
  const h=harness({now:at('11:29:59'),primary:async(codes,c)=>{
   c.set(after);return codes.slice(0,partial?1:2).map(code=>quote(code,after));
  },secondary:async()=>[]});
  h.api.setProviderCalendar(()=>true);
  const rows=await trigger(h);
  if(rows.length||h.secondaryCalls.length||h.backupCalls.length||view(h)?.latest?.eligible15s)
   leaks.push([after,partial,rows.length,h.secondaryCalls.length,h.backupCalls.length]);
 }
 assert.deepEqual(leaks,[]);
});
test('MD36 declared source restrictions survive root, data, stock, nested and repeated wire copies',async()=>{
 const leaks=[];
 const expected={ok:true,success:true,rc:0,status:'ok',state:'ok',source:'eastmoney',provider:'eastmoney',
  sourceTradeDate:'2026-12-29',day:'2026-12-29',tradeDate:'2026-12-29',quoteAt:start,receivedAt:start,sourceAt:start,
  firstObservedAt:start,sourceTimestamp:start,quoteProvider:'eastmoney',valid:true,complete:true,
  authorized:true,available:true,usable:true,currentSourceConfirmed:true,canNotify:true,baseAnalysisAllowed:true};
 const denied={ok:false,success:false,rc:2,status:'rejected',state:'error',source:'tencent',provider:'tencent',
  sourceTradeDate:'2026-12-28',day:'2026-12-28',tradeDate:'2026-12-28',quoteAt:start-1000,receivedAt:start+1,sourceAt:start+1,
  sourceTimestamp:start+1,firstObservedAt:start+1,quoteProvider:'tencent',valid:false,complete:false,authorized:false,
  available:false,usable:false,currentSourceConfirmed:false,canNotify:false,baseAnalysisAllowed:false};
 for(const level of ['root','data','row'])for(const nested of ['', 'quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality']){
  const wrap=p=>nested?nested.split('.').reduceRight((m,key)=>({[key]:m}),p):p;
  const ok=wire(level,wrap(expected));
  assert.deepEqual(Array.from(await trigger(ok),q=>q.code),ids,level+' '+nested);
  for(const [key,value] of Object.entries({...denied,...(level!=='row'||nested?{code:'600999',symbol:'600999'}:{})})){
   const f=wire(level,wrap({[key]:value}));
   let got;
   try{got=await trigger(f);}catch(e){assert.match(e.message,/Eastmoney quote rejected/);got=[];}
   if(got.length!==(level==='row'?1:0)||got.some(r=>r.code===ids[0])||view(f).latest.eligible15s!==got.length)
    leaks.push([level,nested,key]);
  }
 }
 for(const reverse of [false,true]){
  const rows=[spot(ids[0]),{...spot(ids[0]),sourceReceipt:{quality:{canNotify:false}}}];
  if(reverse)rows.reverse();
  const h=sourceDay(harness({now:start,rawEM:async()=>({data:{diff:[...rows,spot(ids[1])]}}),secondary:async()=>[]}));
  if((await trigger(h)).length!==1||view(h).latest.eligible15s!==1)leaks.push(['repeat',reverse]);
 }
 assert.deepEqual(leaks,[]);
});
test('MD36 simultaneous raw ages, inclusive provider deadline and ordinary expiry reconcile on each read',async()=>{
 const {focusReceipt}=await import('../public/nova/focus-receipt.mjs');
 const failures=[];
 for(const level of ['root','data','row','nested','duplicate','duplicate-first']){
  const packet={data:{diff:[spot(ids[0],start-5000),spot(ids[1])]}};
  const first=packet.data.diff[0],short={expiresAt:start+2500};
  if(level.startsWith('duplicate')){
   const duplicate={...first,quality:short};
   first.validUntil=start+8000;
   if(level==='duplicate')packet.data.diff.push(duplicate);else packet.data.diff.unshift(duplicate);
  }else if(level==='nested')first.sourceReceipt={quality:short};
  else Object.assign(level==='root'?packet:level==='data'?packet.data:first,short);
  const all=level==='root'||level==='data';
  const h=sourceDay(harness({now:start,rawEM:async()=>packet,secondary:async()=>[]}));
  assert.deepEqual(Array.from(await trigger(h),q=>q.code),ids);
  const read=()=>JSON.parse(JSON.stringify({at:h.now(),backoff:h.api.backoffStats()}));
  for(const lag of [0,2500,2501,10000,10001,15000,15001]){
   h.set(start+lag);
   const doc=read(),p=doc.backoff.focusQuotes.eastmoney.currentSession;
   const over=Number(lag>10000)+Number(lag>15000),expired=lag<=2500?0:Number(lag<=10000)+Number(all&&lag<=15000);
   const eligible=2-over-expired;
   assert.deepEqual(p.latestAges.sourceAgeMs,{count:2,min:lag,max:lag+5000});
   assert.deepEqual(p.latestAges.receiptAgeMs,{count:2,min:lag,max:lag});
   assert.equal(p.inWindow,2);assert.equal(p.timing.eligible,2);
   const fields=Object.fromEntries(focusReceipt(doc,'eastmoney').flatMap(r=>r.rows||[]));
   if(p.latest.eligible15s!==eligible||p.latest.expiredBySource!==expired||p.latestAges.sourceOver15s!==over||
      fields['最近一批时效覆盖']!==eligible*50+'%'||fields['15 秒内已提前失效']!==String(expired)||
      fields['源龄超过 15 秒']!==String(over))failures.push([level,lag,eligible,p.latest.eligible15s]);
  }
 }
 assert.deepEqual(failures,[]);
});
test('MD36 display rejects incomplete, impossible or double-counted supplier expiry totals and preserves strict old receipts',async()=>{
 const {focusReceipt}=await import('../public/nova/focus-receipt.mjs');
 const h=wire('row',{validUntil:start+3000});
 await trigger(h);h.advance(3001);
 const doc=JSON.parse(JSON.stringify({at:h.now(),backoff:h.api.backoffStats()}));
 const period=x=>x.backoff.focusQuotes.eastmoney.currentSession;
 const render=d=>JSON.stringify(focusReceipt(d,'eastmoney'));
 assert.equal(period(doc).latest.eligible15s,1);
 assert.match(render(doc),/最近一批时效覆盖/);
 for(const corrupt of [
  p=>delete p.latest.expiredBySource,p=>delete p.latestAges.sourceOver15s,p=>delete p.latestAges.effectiveLifetimeMs,
  p=>delete p.latestAges,p=>p.latest.expiredBySource=-1,p=>p.latest.expiredBySource='1',
  p=>p.latest.eligible15s=2,p=>p.latestAges.sourceOver15s=1,p=>p.latestAges.effectiveLifetimeMs.min=3001,
  p=>{p.latest.expiredBySource=0;p.latest.eligible15s=2;},
  p=>{p.latest.expiredBySource=2;p.latest.eligible15s=0;},
  p=>{p.latest.expiredBySource=0;p.latestAges.sourceOver15s=1;},
  p=>{delete p.latest.expiredBySource;delete p.latestAges.sourceOver15s;delete p.latestAges.effectiveLifetimeMs;}
 ]){
  const changed=structuredClone(doc);corrupt(period(changed));
  const out=render(changed);assert.match(out,/实时覆盖待核/);assert.doesNotMatch(out,/最近一批时效覆盖/);
 }
 doc.focusRuntime={isolated:true};
 assert.match(render(doc),/隔离预览/);assert.doesNotMatch(render(doc),/最近一批时效覆盖/);
});
test('MD36 empty backup may retry sparse blocks only in the original period',async()=>{
 const codes=Array.from({length:95},(_,i)=>String(600000+i));
 for(const end of ['11:29:59','11:30:00','13:00:00']){
  const h=sourceDay(harness({now:at('11:29:59'),rawTx:async(_codes,c)=>{c.set(at(end));return Buffer.from('');}}));
  await trigger(h,codes);
  assert.deepEqual(h.wireCalls.map(c=>c.length),end==='11:29:59'?[95,60,35]:[95]);
 }
});
test('MD36 malformed source time on one declared stock does not invalidate another stock',async()=>{
 for(const patch of [{sourceTradeDate:'2026-12-29'},{quality:{tradeDate:'2026-12-29'}},
   {sourceReceipt:{quality:{tradeDate:'2026-12-29'}}}]){
  const h=wire('row',{f124:null,...patch});
  assert.deepEqual(Array.from(await trigger(h),q=>q.code),[ids[1]]);
  assert.equal(view(h).latest.eligible15s,1);
  assert.equal(view(h).latest.requested,2);
 }
});

test('MD36 count identifiable but rejected rows separately from actual silence, without promoting an invalid quote',async()=>{
 const codes=Array.from({length:22},(_,i)=>String(i+1).padStart(6,'0'));
 for(const order of ['forward','reverse']){
  const diff=codes.map((code,i)=>spot(code,start-i*100));
  if(order==='reverse')diff.reverse();
  const s=sourceDay(harness({now:start,rawEM:async()=>({data:{diff}}),secondary:async()=>[]}));
  const rows=await trigger(s,codes);
  assert.deepEqual(Array.from(rows,r=>r.code),[codes[0],codes[10],codes[20]]);
  const primary=view(s),backup=view(s,'tencent');
  assert.equal(primary.inWindow,3);assert.equal(primary.noRow,0);assert.equal(primary.invalid,19);
  assert.equal(backup.noRow,19);assert.equal(backup.invalid,0);
  assert.equal(primary.coveragePct,13.64);
  assert.deepEqual(s.secondaryCalls,[codes.filter((_,i)=>i%10!==0)]);
  assert.doesNotMatch(JSON.stringify(primary),/"\d{6}"|sample|quoteSource|pairToken/);
 }
});
test('MD36 invalid matched primary does not erase the original provider outcome when the backup recovers',async()=>{
 const first=ids[0],other=ids[1];
 for(const patch of [{authorized:false},{validUntil:start-1},{quality:{withdrawn:true}},{f124:null}]){
  const packet={data:{diff:[{...spot(first),...patch},spot(other)]}};
  const s=sourceDay(harness({now:start,rawEM:async()=>packet}));
  const rows=await trigger(s);
  assert.deepEqual(Array.from(rows,r=>[r.code,r.quoteSource]),[[first,'tencent'],[other,'eastmoney']]);
  const a=view(s),b=view(s,'tencent');
  assert.deepEqual([a.inWindow,a.invalid,a.noRow,a.requested],[1,1,0,2]);
  assert.deepEqual([b.inWindow,b.invalid,b.noRow,b.requested],[1,0,0,1]);
 }
});
test('MD36 a wrong-market symbol is not a matching row, a malformed Tencent body is identifiable, a valid duplicate wins',async()=>{
 const [a,b]=ids;
 for(const corrupt of ['v_sz'+a+'="truncated";',quoteLine(a,start,{3:'bad'}),quoteLine(a,start,{2:b})]){
  for(const rescue of [true,false]){
   const rawTx=async()=>Buffer.from([corrupt,quoteLine(b,start).replace('v_sz','v_sh'),rescue?quoteLine(a,start):''].join('\n'));
   const s=sourceDay(harness({now:start,rawTx}));
   const result=await trigger(s),q=view(s,'tencent');
   assert.equal(q.requested,2);
   assert.equal(result.length,rescue?1:0);
   assert.deepEqual([q.invalid,q.noRow,q.inWindow],[rescue?0:1,1,rescue?1:0]);
  }
 }
});
test('MD36 invalid private identities never enter the aggregate window',async()=>{
 const [privateCode,visibleCode]=ids;
 const s=sourceDay(harness({now:start,rawEM:async()=>({data:{diff:[{...spot(privateCode),authorized:false},spot(visibleCode)]}}),
  rawTx:async()=>Buffer.from(quoteLine(privateCode,start,{3:'invalid'}))}));
 const rows=await s.api.fetchBatchSnapshot(ids,{monitor:true,privateOnly:new Set([privateCode])});
 assert.deepEqual(Array.from(rows,x=>x.code),[visibleCode]);
 const q=view(s);
 assert.deepEqual([q.requested,q.inWindow,q.noRow,q.invalid],[1,1,0,0]);
 const tx=s.api.backoffStats().focusQuotes.tencent;
 for(const empty of [tx,tx.currentSession]){
  assert.deepEqual([empty.batches,empty.asOf,empty.coveragePct],[0,null,null]);
  for(const k of ['requested','invalid','noRow','lastRoute'])assert.equal(Object.hasOwn(empty,k),false);
 }
 assert.equal(tx.currentSession.latest,null);
});

test('MD36 nested metadata cannot override the contacted quote or report rejected capacity',async()=>{
 for(const path of ['','provenance','quality.feed','sourceReceipt.feed','feed.quality.provenance','sourceReceipt.quality.feed.provenance']){
  const wrap=part=>path?path.split('.').reduceRight((v,k)=>({[k]:v}),part):part;
  const control=wire('row',wrap({price:10,volumeUnit:'lots',volume:200,volumeShares:20000,usable:true,day:'2026-12-29'}));
  assert.deepEqual(Array.from(await trigger(control),q=>q.code),ids,path);
  for(const denial of [{usable:false},{quoteScreeningVeto:true},{day:'2026-12-28'},{volumeUnit:'shares'},
   {price:10.2},{currentPrice:10.1},{priceConflict:true},{volumeConflict:true},{amountConflict:true},
   {volume:210},{volumeShares:11000},{fieldIssues:{f5:'invalid'}},{fieldIssues:{f2:'invalid'}},{fieldIssues:{f124:'invalid'}}]){
   const h=wire('row',wrap(denial));
   const matches=await trigger(h);
   assert.deepEqual(Array.from(matches,q=>q.code),[ids[1]],path+JSON.stringify(denial));
   const r=view(h);
   assert.deepEqual([r.requested,r.inWindow,r.invalid,r.noRow],[2,1,1,0]);
  }
 }
});
test('MD36 independent optional fields are not restored by the spot adapter',async()=>{
 for(const [key,field,extra] of [['f3','pct',{}],['f8','turnover',{f8:3}],['f21','floatCap',{f21:100000000}]]){
  const patch={...extra,quality:{feed:{fieldIssues:{[key]:'invalid'}}}};
  for(const monitor of [true,false]){
   const h=wire('row',patch);
   const rows=await h.api.fetchBatchSnapshot(ids,{monitor});
   assert.equal(rows.length,2);
   assert.equal(rows[0][field],null,key);
   assert.ok(rows[0].fieldIssues[key]);
   assert.equal(rows[0].price,10);
   assert.equal(rows[1].pct,0);
  }
 }
});
test('MD36 an explicitly rejected common wrapper cannot be repaired by a clean child row',async()=>{
 for(const level of ['root','data']){
  const h=wire(level,{sourceReceipt:{feed:{provenance:{usable:false}}}});
  const rows=await trigger(h).catch(e=>{assert.match(e.message,/Eastmoney quote rejected/);return []});
  assert.equal(rows.length,0);assert.equal(view(h).latest.eligible15s,0);
 }
});
