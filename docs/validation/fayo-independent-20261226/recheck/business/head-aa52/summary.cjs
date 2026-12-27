'use strict';
// Run the actual paper generator and owner-facing read projections, excluding the web server and all I/O except read-only local evidence.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const req=require('node:module').createRequire(path.resolve('server.js')),sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const C=req('./src/core/total-taskbook-closure-runtime.cjs'),I=req('./src/core/fayo-integration-runtime.cjs');
const pin='aa526144453b477752f72deb06c00f3418e3e3d7';assert.equal(process.env.AUDIT_SHA,pin);
const root=path.resolve(process.argv[2]),raw=fs.readFileSync(path.join(root,'docs/validation/fayo-wb122-real-market-input-20261225.json')),x=JSON.parse(raw);
const docs=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../settlement/costs.json'))),dates=x.tradeDates;
const input=new Map(x.stocks.map(s=>[s.symbol,new Map(s.bars.map(b=>[b.date,b]))]));
const out={sha:pin,input:sha(raw),node:process.version,
 scope:'Native owner route handlers and four original arms. No running listener, model approval, simulated import, account, production or external transport. All malformed variants exist only after copying the computed in-memory result.',
 sources:Object.fromEntries(['src/core/total-taskbook-closure-runtime.cjs','src/core/fayo-integration-runtime.cjs','src/core/taskbook-real-verification-runtime.cjs','src/core/daily-pick-review.js'].map(f=>[f,sha(fs.readFileSync(f))])),arms:{},views:[],controls:[]};
const cents=n=>Math.round(100*n);
const book=C.buildClosure(root);
const all=book.business;
for(const mode of ['legacy','fixed'])for(const arm of ['candidate','baseline']){
 const a=(mode==='legacy'?all:all.fixedHorizon)[arm],ref=docs[mode][arm];
 const events=a.fillsDetail,closed=a.closedTradeDetails;
 assert.equal(sha(JSON.stringify(events)),ref.digestOriginalFills);
 assert.equal(sha(JSON.stringify(closed)),ref.digestClosed);
 const used=new Set(),byId=new Map(events.map(f=>[f.tradeId,f])),held=new Map();
 let cash=cents(a.initialCash),fees=0,net=0,peak=null,worst=0,days=0;
 assert.equal(byId.size,events.length);
 for(const r of closed){
  const b=byId.get(r.buyTradeId),s=byId.get(r.sellTradeId);assert.ok(b&&s&&b.side==='BUY'&&s.side==='SELL'&&b.code===s.code);
  assert.equal(b.quantity,s.quantity);assert.equal(r.shares,b.quantity);
  for(const f of [b,s]){assert.ok(!used.has(f.tradeId));used.add(f.tradeId)}
  const n=cents(s.amount)-cents(b.amount)-cents(b.fee)-cents(s.fee);assert.equal(n,cents(r.netPnl));net+=n;
 }
 for(const eq of a.equityCurve){
  for(const f of events.filter(f=>f.tradingDay===eq.day)){
   assert.equal(cents(f.price)*f.quantity,cents(f.amount));fees+=cents(f.fee);cash-=cents(f.fee);
   if(f.side==='BUY'){assert.ok(!held.has(f.code));held.set(f.code,f);cash-=cents(f.amount)}
   else{assert.equal(held.get(f.code).quantity,f.quantity);held.delete(f.code);cash+=cents(f.amount)}
   assert.ok(cash>=0);
  }
  const market=[...held.values()].reduce((s,f)=>s+f.quantity*cents(input.get(f.code).get(eq.day).close),0);
  const equity=cash+market;assert.equal(equity,cents(eq.equity));days++;
  peak=Math.max(peak??0,equity);worst=Math.max(worst,(peak-equity)/peak);
 }
 assert.equal(days,109);assert.equal(Number((worst*100).toFixed(4)),a.maxDrawdownPct);
 assert.equal(fees,cents(a.feeTotal));assert.equal(net,cents(a.realizedPnl));assert.equal(held.size,a.openAtEnd.length);
 assert.equal(2*closed.length+held.size,events.length);
 for(const r of a.openAtEnd){
  const f=held.get(r.code);assert.equal(f.tradingDay,r.buyDay);assert.equal(f.quantity,r.shares);
  assert.equal(r.realizedPnl,null);assert.ok(!used.has(f.tradeId));
 }
 out.arms[mode+'.'+arm]={days,verifiedFills:events.length,closed:closed.length,unsettled:held.size,fees:fees/100,realized:net/100,
  endCashBeforeDistributions:cash/100,finalEquity:a.finalEquity,drawdown:a.maxDrawdownPct,hashDaily:sha(JSON.stringify(a.equityCurve))};
}
const f=all.fixedHorizon,r=f.nextSessionReview,strict=C.paperReviewSummary(all);
const counts={},seen=new Set(),windowStats={};
const buys=new Map(f.candidate.fillsDetail.filter(t=>t.side==='BUY').map(t=>[t.id,t]));
for(const h of r.horizonDetail){
 assert.ok(!seen.has(h.fillId));seen.add(h.fillId);const t=buys.get(h.fillId);assert.ok(t&&h.buyDay===t.tradingDay&&h.code===t.code);
 assert.deepEqual(Object.keys(h.windows),['1','3','5','10','20']);
 for(const [k,w]of Object.entries(h.windows)){
  const day=dates[dates.indexOf(t.tradingDay)+Number(k)];
  const item=(windowStats[k]??={raw:0,observed:0,unknown:0,notDue:0});
  counts[w.status]=(counts[w.status]||0)+1;
  assert.equal(w.changePct,null);
  if(day){
   assert.equal(w.status,'corporate-action-unknown');assert.equal(w.targetDay,day);
   const pct=(input.get(t.code).get(day).close/t.price-1)*100;
   assert.ok(Math.abs(w.rawChangePct-pct)<.000000501);
   item.raw++;item.unknown++;
  }else{
   assert.equal(w.targetDay,null);assert.ok(w.rawChangePct==null);
   assert.ok(['no-next-session','insufficient-real-sessions'].includes(w.status));item.notDue++;
  }
 }
}
assert.equal(seen.size,133);assert.equal(counts['corporate-action-unknown'],614);
out.windows={counts,windowStats,next:strict.fixedHorizon.nextSessionReview};
for(const s of [C.ROUTE,C.ROUTE+'?view=detail',C.ROUTE+'?section=business',I.VERIFY_ROUTE,'/api/fayo/lineage-acceptance?id=FN043','/api/fayo/lineage-acceptance?id=STR06']){
 const u=new URL(s,'http://localhost'),v=I.replyFor(root,u.pathname,u,'edit',{taskbook:book});
 assert.equal(v.status,200);const body=v.body.liveBusinessVerification??v.body;
 assert.equal(body.preferredReview,'fixedHorizon');assert.deepEqual(body.fixedHorizon,strict.fixedHorizon);
 assert.ok(!body.formalSignoff&&body.fixedHorizon.performanceCertified===false&&!body.fixedHorizon.canTrade);
 if(s.endsWith('section=business'))assert.equal(sha(JSON.stringify(body.data.fixedHorizon)),sha(JSON.stringify(f)));
 out.views.push({route:s,summaryHash:sha(JSON.stringify(body.fixedHorizon)),legacyFills:body.simulatedFills??body.summary?.businessTotalFills??null,strictFills:body.fixedHorizon.candidate.totalFills});
}
for(const [label,mod]of Object.entries({
 absent:x=>x.fixedHorizon=null,wrongPreference:x=>x.preferredReview='candidate',trading:x=>x.fixedHorizon.canTrade=true,
 weights:x=>x.fixedHorizon.productionWeightsChanged=true,certified:x=>x.fixedHorizon.performanceCertified=true,
 early:x=>x.fixedHorizon.candidate.earlyExitCount=1,badCashAudit:x=>x.fixedHorizon.baseline.auditOk=false,
 lostTrade:x=>x.fixedHorizon.candidate.totalFills--,lostRow:x=>x.fixedHorizon.nextSessionReview.detail.pop(),
 lostSaleBalancedCount:x=>{x.fixedHorizon.candidate.sellFills--;x.fixedHorizon.candidate.totalFills--},
 lostPhysicalFill:x=>x.fixedHorizon.candidate.fillsDetail.pop(),missingWindow:x=>delete x.fixedHorizon.nextSessionReview.horizonDetail[0].windows[3]
})){
 const copy=structuredClone(all);mod(copy);const result=C.paperReviewSummary(copy);
 out.controls.push({label,preferred:result.preferredReview,withheld:result.fixedHorizon===null,legacySubstituted:result.preferredReview==='candidate'});
}
console.log(JSON.stringify(out,null,2));
