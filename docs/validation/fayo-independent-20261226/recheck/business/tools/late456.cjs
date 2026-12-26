'use strict';
// The signal IDs, days and baselines below belong to the historical WB129 research ledger only.
// A fresh Sina control must use the parser's own provider name and actual receipt timestamp.
// Positive corporate event overlay uses original fresh Tencent + Sohu observations and leaves
// every unconfirmed date unknown. This is a sensitivity test, without modification of any ledger.
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const req=require('node:module').createRequire(path.resolve('server.js'));
const {fetchSinaHistory,archivedSinaRows}=req('./src/research/public-history-fallback');
const {reviewOriginalPriceWindow}=req('./src/core/daily-pick-review');
const L=req('./src/core/wb129-learning-ledger.cjs'),ctx=L.loadContext('..'),queue=L.frozenSignalQueue(ctx);
const web=path.resolve(process.argv[2]),actions=fs.readFileSync(process.argv[3]),action=JSON.parse(actions);
const input=fs.readFileSync('../docs/validation/fayo-wb122-real-market-input-20261225.json'),stocks=JSON.parse(input).stocks;
const read=f=>fs.readFileSync(path.join(web,f)),sha=x=>crypto.createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
assert.equal(action.exDatesInReport,11);assert.equal(action.unexpectedBreaks.length,0);
const out={sha:process.env.AUDIT_SHA,node:process.version,scope:'Original research ID and baseline. Historical provider alias is kept distinct from the live parser identifier. Dated post-period receipt and only positive Tencent ex-annotations with independent reference breaks as controls. No backdating, attribution, original journal writes or approved learning.',
 wb122SHA256:sha(input),actionSource:'strategy/action-source.json',actionSourceSHA256:sha(actions),receipts:[],
 controls:{symbols:stocks.length,reportBars:0,reportOhlcMatched:0,reportVolumeMatched:0,frozenResearchIds:queue.signals.length,
 rawCurrentParser:0,oldProviderControlMissing:0,atOriginalBoundaryMissing:0,eligibleForAttribution:0},
 horizons:Object.fromEntries([1,3,5,10,20].map(h=>[h,{total:0,due:0,notDue:0,matchedFreshRaw:0,corporateActionPresent:0,corporateActionUnknown:0}]))};
const records=[],affected=new Set(),dayCodes=new Set();
const mk=(symbol,bars,at,provenance)=>{
 const e={kind:'analysis',recordedAt:at,data:{symbol,provider:'sina',priceBasis:'unadjusted',currency:'CNY',asOf:at,observationHash:digest(bars),bars,provenance}};
 e.hash=digest(e);return e;
};
(async()=>{
 for(const stock of stocks){
  const {symbol}=stock,old=stock.provider;assert.equal(old,'sina-cn-marketdata');
  const f='review-'+symbol+'.raw',raw=read(f),r=JSON.parse(read(f+'.json')),at=Date.parse(r.receivedAt);
  assert.equal(r.status,200);assert.equal(sha(raw),r.sha256);
  const parsed=await fetchSinaHistory({symbol,historyDays:180},{clock:()=>at,request:async url=>{assert.equal(url,r.url);return {raw,status:r.status}}});
  assert.equal(parsed.status,'observed-unverified');assert.equal(parsed.rawHash,r.sha256);
  const bars=parsed.stock.bars;
  assert.ok(bars.every(b=>b.knownAt===at));assert.equal(parsed.provider,'sina');
  const originals=new Map(stock.bars.map(b=>[b.date,b])),byDate=archivedSinaRows(symbol,parsed.provenance,raw);
  assert.equal(bars.length,byDate.size);
  for(const d of ctx.days){
   const a=originals.get(d),b=byDate.get(d);assert.ok(a&&b);
   const same=['open','high','low','close'].every(k=>Math.round(a[k]*100)===Math.round(b[k]*100));
   out.controls.reportBars++;if(same)out.controls.reportOhlcMatched++;
   if(a.volume===b.volume)out.controls.reportVolumeMatched++;
  }
  out.receipts.push({symbol,status:r.status,url:r.url,sha256:r.sha256,receivedAt:r.receivedAt,bytes:r.size,n:bars.length,first:bars[0].date,last:bars.at(-1).date});
  const ev=mk(symbol,bars,at,parsed.provenance);
  const facts=action.events.filter(y=>y.symbol===symbol&&!y.beforeReporting);assert.ok(facts.every(y=>y.independentNonzeroReferenceChange));
  const eventDays=new Set(facts.map(y=>y.day)),support=action.receipts.filter(q=>q.symbol===symbol&&['tencent','sohu'].includes(q.part));
  assert.equal(support.length,2);assert.ok(support.every(q=>q.http==='200'&&q.sha256.length===64));
  const known=Math.max(...support.map(q=>Date.parse(q.knownAt))),now=Math.max(at,known);
  const overlay=mk(symbol,bars.map(b=>eventDays.has(b.date)?{...b,corporateAction:true,corporateActionKnownAt:known}:b),now,{rawHash:r.sha256,positiveSource:support.map(s=>s.sha256)});
  for(const s of queue.signals.filter(y=>y.symbol===symbol)){
   const start=ctx.dates.indexOf(s.signalDate);assert.ok(start>=0);
   const p={code:symbol,source:parsed.provider,priceBasis:'unadjusted',price:s.baselineClose};
   assert.equal(byDate.get(s.signalDate).close,p.price);
   for(const h of L.REVIEW_HORIZONS){
    const stat=out.horizons[h],target=ctx.dates[start+h];stat.total++;
    if(!target){stat.notDue++;continue;}
    stat.due++;const dates=ctx.dates.slice(start+1,start+h+1);assert.equal(target,dates.at(-1));
    const nowWin=reviewOriginalPriceWindow(p,dates,h,[ev],now,true);
    const originalAlias=reviewOriginalPriceWindow({...p,source:old},dates,h,[ev],now,true);
    const historical=reviewOriginalPriceWindow(p,dates,h,[ev],Date.parse(target+'T16:00:00+08:00'));
    const supported=reviewOriginalPriceWindow(p,dates,h,[ev,overlay],now,true);
    assert.equal(originalAlias.status,'missing-bar');out.controls.oldProviderControlMissing++;
    assert.equal(historical.status,'missing-bar');out.controls.atOriginalBoundaryMissing++;
    assert.equal(nowWin.status,'corporate-action-unknown');out.controls.rawCurrentParser++;
    const compare=(originals.get(target).close/s.baselineClose-1)*100;assert.ok(Math.abs(nowWin.rawChangePct-compare)<1e-8);
    assert.equal(nowWin.changePct,null);stat.matchedFreshRaw++;
    const hit=dates.filter(d=>eventDays.has(d));assert.ok(hit.every(d=>d>s.signalDate&&d<=target));
    assert.equal(supported.rawChangePct,nowWin.rawChangePct);assert.equal(supported.changePct,null);assert.equal(supported.netReturn,null);
    if(hit.length){
     assert.equal(supported.status,'corporate-action-present');assert.deepEqual(supported.corporateActionDates,hit);stat.corporateActionPresent++;
     affected.add(s.signalId);for(const d of hit)dayCodes.add(symbol+'#'+d);
    }else{assert.equal(supported.status,'corporate-action-unknown');stat.corporateActionUnknown++;}
    records.push([s.signalId,h,target,nowWin.rawChangePct,supported.status,hit]);
   }
  }
 }
 assert.equal(records.length,2064);assert.equal(out.controls.reportBars,2616);assert.equal(out.controls.reportOhlcMatched,2616);
 out.summary={due:records.length,notDue:2280-records.length,withSupportedEvent:records.filter(r=>r[5].length).length,otherwiseUnknown:records.filter(r=>!r[5].length).length,
  affectedResearchIds:affected.size,uniqueSupportedEventsInWindows:dayCodes.size,actionEventsInSample:action.exDatesInReport,recordDigest:digest(records)};
 console.log(JSON.stringify(out,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
