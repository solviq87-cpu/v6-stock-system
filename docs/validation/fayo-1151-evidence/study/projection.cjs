// All variants use copies of the original computed historical review and local handlers only.
'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const req=require('node:module').createRequire(path.resolve('server.js'));
const C=req('./src/core/total-taskbook-closure-runtime.cjs'),I=req('./src/core/fayo-integration-runtime.cjs');
const sha=require('node:child_process').execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();assert.equal(process.env.AUDIT_SHA,sha);
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const root=path.resolve(process.argv[2]),book=C.buildClosure(root),b=book.business,origin=b.fixedHorizon;
const out={sha,node:process.version,scope:'Read-only local route handlers. The archive is unmodified. Mutations below are isolated copies of the calculated review, not observed production incidents. No login, transport, production ledger or money.',
 files:Object.fromEntries(['total-taskbook-closure-runtime.cjs','fayo-integration-runtime.cjs','taskbook-real-verification-runtime.cjs','wb129-research-evidence.cjs'].map(f=>[f,hash(fs.readFileSync('src/core/'+f))])),
 views:[],contexts:[],windows:{},controls:[]};
const raw=JSON.parse(fs.readFileSync(path.join(root,'docs/validation/fayo-wb122-real-market-input-20261225.json'))),dates=raw.tradeDates;
const src=new Map(raw.stocks.map(s=>[s.symbol,new Map(s.bars.map(r=>[r.date,r]))]));
for(const arm of ['candidate','baseline']){
 const a=origin[arm];
 assert.equal(a.holdDays,3);assert.equal(a.earlyExitCount,0);
 assert.equal(a.equityCurve.length,109);
 const days=a.equityCurve.map(r=>r.day),fills=new Map(a.fillsDetail.map(x=>[x.tradeId,x]));
 for(const r of a.closedTradeDetails){
  const n=days.indexOf(r.sellDay)-days.indexOf(r.buyDay);
  assert.equal(n,r.holdDays);assert.ok(n>=3);assert.ok(r.simulated);
  for(const side of ['buy','sell']){
   const x=fills.get(r[side+'TradeId']);
   assert.equal(x.tradingDay,r[side+'Day']);assert.equal(x.code,r.code);
   assert.equal(Math.round(x.price*100),Math.round(100*r[side+'Price']));
   assert.equal(x.fee,r[side+'Fee']);
  }
 }
 out.contexts.push({arm,days:days.length,pairDatesAndFees:a.closedTradeDetails.length,held:a.openAtEnd.length,holdDays:a.holdDays});
}
const review=origin.nextSessionReview,buys=origin.candidate.fillsDetail.filter(x=>x.side==='BUY');
let nativeFields=0,windows=0,known=0;
for(const [i,fill]of buys.entries()){
 const u=review.detail[i],v=review.horizonDetail[i],one=v.windows[1];
 assert.equal(v.code,fill.code);assert.equal(v.fillId,fill.id);
 assert.equal(v.buyDay,fill.tradingDay);assert.equal(u.fillId,fill.id);
 if(u.status!=='no-next-session'){
  assert.equal(u.buyPrice,fill.price);assert.equal(u.simulatedFill,true);
  for(const k of ['status','targetDay','changePct','rawChangePct','targetClose','recomputedChangePct','corporateActionEvidence','windowEvidenceVersion','arithmeticConsistent']){
   assert.equal(u[k]??null,one[k]??null);nativeFields++;
  }
 }
 const i0=dates.indexOf(fill.tradingDay);
 assert.equal(v.sessionsAvailable,Math.min(20,dates.length-i0-1));
 for(const d of [1,3,5,10,20]){
  const w=v.windows[d],day=dates[i0+d];windows++;
  assert.equal(w.targetDay,day??null);assert.equal(w.changePct,null);
  if(!day)continue;
  const original=src.get(fill.code).get(day);
  assert.equal(w.targetClose,original.close);
  assert.equal(w.corporateActionEvidence,'unknown');
  assert.equal(w.rawChangePct,w.recomputedChangePct);
  assert.ok(Math.abs((w.targetClose/fill.price-1)*100-w.rawChangePct)<0.000000501);
  known++;
 }
}
out.windows={windows,rawChecked:known,nextFieldsChecked:nativeFields};
const routeId=id=>'/api/fayo/lineage-acceptance?id='+id;
const routes=[C.ROUTE,C.ROUTE+'?view=detail',...['foundation','business','distillation','learning','architecture','acceptance','verification'].map(s=>C.ROUTE+'?section='+s),
 I.VERIFY_ROUTE,...book.verification.phases8.map(s=>I.VERIFY_ROUTE+'?phase='+s.id),...book.verification.checkpoints24.map(s=>I.VERIFY_ROUTE+'?checkpoint='+s.id),
 ...['FN043','STR06','REVIEW10','REVIEW11','STR12','C23','SYS46'].map(routeId)];
assert.equal(new Set(routes).size,49);
function run(s,copy=b){
 const u=new URL(s,'http://localhost'),ans=I.replyFor(root,u.pathname,u,'edit',{taskbook:{...book,business:copy}});
 assert.equal(ans.status,200);
 if(s.includes('lineage'))assert.equal(ans.body.item.id,u.searchParams.get('id'));
 const v=ans.body.liveBusinessVerification??ans.body;
 assert.ok(!v.formalSignoff);return v;
}
const summary=C.paperReviewSummary(b);
assert.equal(summary.preferredReview,'fixedHorizon');
for(const s of routes){
 const body=run(s),fixed=body.fixedHorizon,legacy=body.nextSessionReview??null;
 assert.equal(body.preferredReview,'fixedHorizon');assert.deepEqual(fixed,summary.fixedHorizon);
 assert.ok(!fixed.performanceCertified&&!fixed.productionWeightsChanged&&!fixed.canTrade);
 out.views.push({route:s,summary:hash(JSON.stringify(fixed)),oldFills:body.simulatedFills??body.summary?.businessTotalFills??null,
   oldWindowCounts:legacy?.horizonStats?.map(t=>t.observed)??null,strictWindowCounts:fixed.nextSessionReview.horizonStats.map(t=>t.observed)});
}
const variants=[
 ['absent-open',f=>f.baseline.openAtEnd.pop()],
 ['stale-sale-id',f=>f.candidate.closedTradeDetails[0].sellTradeId=f.candidate.closedTradeDetails[1].sellTradeId],
 ['missing-T3',f=>delete f.nextSessionReview.horizonDetail[0].windows[3]],
 ['missing-receipt',f=>f.nextSessionReview.detail[0]=null],
 ['stale-count',f=>f.nextSessionReview.horizonStats[1].unavailable--],
 ['missing-policy-days',f=>f.candidate.holdDays=null],
 ['wrong-clock',f=>f.baseline.closedTradeDetails[0].holdDays++],
 ['missing-mode',f=>delete f.mode],
 ['wrong-receipt-price',f=>f.nextSessionReview.detail[0].buyPrice=f.nextSessionReview.detail[1].buyPrice],
 ['wrong-receipt-date',f=>f.nextSessionReview.detail[0].targetDay=f.nextSessionReview.horizonDetail[0].windows[3].targetDay],
 ['next-raw-only',f=>f.nextSessionReview.detail[0].rawChangePct=null],
 ['other-stock-T3',f=>f.nextSessionReview.horizonDetail[0].windows[3]=f.nextSessionReview.horizonDetail[1].windows[3]],
 ['stale-price-T3',f=>f.nextSessionReview.horizonDetail[0].windows[3].rawChangePct=f.nextSessionReview.horizonDetail[0].windows[1].rawChangePct],
 ['stale-date-T5',f=>f.nextSessionReview.horizonDetail[0].windows[5].targetDay=f.nextSessionReview.horizonDetail[0].windows[10].targetDay],
 ['old-T3-observation',f=>{
  const r=f.nextSessionReview,leg=r.horizonDetail[0],old=b.nextSessionReview.horizonDetail.find(v=>v.fillId===leg.fillId);
  assert.equal(old.code,leg.code);assert.equal(old.buyDay,leg.buyDay);
  assert.equal(old.windows[3].status,'observed');leg.windows[3]=structuredClone(old.windows[3]);r.horizonStats[1].observed++;r.horizonStats[1].unavailable--;
 }],
];
assert.notEqual(review.detail[0].code,review.detail[1].code);
assert.notEqual(review.detail[0].buyPrice,review.detail[1].buyPrice);
assert.equal(review.detail[0].buyDay,review.detail[1].buyDay);
const cmp=[C.ROUTE,C.ROUTE+'?view=detail',C.ROUTE+'?section=business',I.VERIFY_ROUTE,I.VERIFY_ROUTE+'?phase='+book.verification.phases8[0].id,I.VERIFY_ROUTE+'?checkpoint='+book.verification.checkpoints24[0].id,routeId('REVIEW10')];
out.controlRoutes=cmp;
const canonical=hash(JSON.stringify(origin));
for(const [name,change]of variants){
 const f=structuredClone(origin);change(f);
 assert.notEqual(hash(JSON.stringify(f)),canonical);const copy={...b,fixedHorizon:f},r=C.paperReviewSummary(copy);
 const held=r.fixedHorizon===null;
 assert.equal(r.preferredReview,held?null:'fixedHorizon');
 const v={name,held,publishedViews:0,rawDetails:0,publishedObservedT3:r.fixedHorizon?.nextSessionReview?.horizonStats[1].observed??null,canTrade:!!r.fixedHorizon?.canTrade,certified:!!r.fixedHorizon?.performanceCertified};
 for(const route of cmp){
  const cur=run(route,copy),raw=cur.business??cur.data;
  assert.equal(cur.preferredReview,r.preferredReview);
  assert.deepEqual(cur.fixedHorizon,r.fixedHorizon);
  if(cur.fixedHorizon)v.publishedViews++;
  if(raw?.fixedHorizon)v.rawDetails++;
 }
 out.controls.push(v);
}
assert.equal(hash(JSON.stringify(origin)),canonical);
const first=review.horizonDetail[0].windows[3],other=review.horizonDetail[1].windows[3];
const archive=b.nextSessionReview.horizonDetail.find(v=>v.fillId===review.horizonDetail[0].fillId).windows[3];
out.originalComparison={first:review.detail[0].code,other:review.detail[1].code,day:review.detail[0].buyDay,
 firstRaw:first.rawChangePct,otherRaw:other.rawChangePct,otherPriceOnFirst:Number(((other.targetClose/review.detail[0].buyPrice-1)*100).toFixed(6)),
 archiveStatus:archive.status,archivePct:archive.changePct,archiveDeclaration:archive.corporateActionDeclaration,strictStatus:first.status,strictDeclaration:first.corporateActionDeclaration};
console.log(JSON.stringify(out,null,2));
