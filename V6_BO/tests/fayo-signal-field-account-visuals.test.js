'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=import('../public/nova/account-readout.mjs');
const epoch='a'.repeat(64),hash='b'.repeat(64),now=Date.parse('2026-12-04T10:00:00+08:00');
function fixture(){
 const report={protocol:'fayo-risk-workbench-v1',readOnly:true,canTrade:false,writesAccount:false,account:{id:'pool'},accountEpoch:epoch,accountRevision:2,generatedAt:now,
  equity:{protocol:'fayo-account-equity-evidence-v1',accountId:'pool',accountEpoch:epoch,observedAt:now,source:{accountRevision:2,snapshotFingerprint:hash},fingerprint:hash,status:'complete',cashMovements:{status:'reconciled'},manualHoldingsIncluded:false,accountMutated:false,canTrade:false,coverage:{positions:1,pricedPositions:1},cash:40,marketValue:60,observedMarketValue:60,equity:100},
  risks:[{id:'1',status:'open',assessmentState:'risk-detected'},{id:'2',status:'open',assessmentState:'not-triggered'},{id:'3',status:'unknown'},{id:'4',status:'resolved',assessmentState:'risk-detected'}]};
 const points=[{at:now-180000,equity:100,drawdownPct:null,segment:1},{at:now-120000,equity:90,drawdownPct:10,segment:1},{at:now-60000,equity:92,drawdownPct:8,segment:1},{at:now,equity:93,drawdownPct:7,segment:1}].map((p,i)=>({...p,evidenceId:String(i+1).repeat(64)}));
 report.equityHistory={protocol:'fayo-account-equity-evidence-v1',accountId:'pool',accountEpoch:epoch,canTrade:false,accountMutated:false,history:{protocol:'fayo-observed-equity-history-v1',accountId:'pool',accountEpoch:epoch,canTrade:false,accountMutated:false,points,gaps:[{from:points[1].at,to:points[2].at,code:'OBSERVATION_GAP'}],from:points[0].at,to:points[3].at,sampleCount:4,maxObservationGapMs:90000,truncated:false}};
 return report;
}
test('composition binds authoritative complete account and preserves raw amounts',async()=>{const {riskAssetComposition:f}=await api;const r=fixture(),before=JSON.stringify(r);assert.deepEqual(f(r),{cash:40,marketValue:60,equity:100,cashPct:40,marketPct:60,positions:1});assert.equal(JSON.stringify(r),before);});
test('partial marks, cross-account, different epoch or revision cannot create allocation',async()=>{const {riskAssetComposition:f}=await api;for(const change of [r=>r.equity.status='partial',r=>r.equity.accountId='pre',r=>r.equity.accountEpoch=hash,r=>r.equity.source.accountRevision++,r=>r.equity.equity=101,r=>r.equity.coverage.pricedPositions=0,r=>r.equity.manualHoldingsIncluded=true]){const r=fixture();change(r);assert.equal(f(r),null);}});
test('zero complete equity has no percentage denominator',async()=>{const {riskAssetComposition:f}=await api;const r=fixture();Object.assign(r.equity,{cash:0,marketValue:0,observedMarketValue:0,equity:0});r.equity.coverage={positions:0,pricedPositions:0};assert.equal(f(r).cashPct,null);assert.equal(f(r).marketPct,null);});
test('risk assessments count unresolved rows exactly, unknown is never safe',async()=>{const {riskAssessmentReadout:f}=await api;const r=fixture();assert.deepEqual(f(r),{total:3,counts:{detected:1,notTriggered:1,unable:1}});r.risks.push(r.risks[0]);assert.equal(f(r),null);});
test('risk chart breaks original observations at gaps, retains exact drawdown values',async()=>{const {riskEquityChartRuns:f}=await api;const r=fixture(),before=JSON.stringify(r),v=f(r);assert.deepEqual(v.equityRuns.map(g=>g.map(p=>p.value)),[[100,90],[92,93]]);assert.deepEqual(v.drawdownRuns.map(g=>g.map(p=>p.value)),[[10],[8,7]]);assert.equal(JSON.stringify(r),before);});
test('missing valuation, new segment and elapsed gap break without interpolation',async()=>{const {riskEquityChartRuns:f}=await api;const r=fixture(),h=r.equityHistory.history;h.gaps=[];Object.assign(h.points[1],{equity:null,drawdownPct:null,segment:null});h.points[3].segment=2;assert.deepEqual(f(r).equityRuns.map(g=>g.map(p=>p.value)),[[100],[92],[93]]);});
test('wrong history identity, duplicate or future observation, invalid drawdown stay unavailable',async()=>{const {riskEquityChartRuns:f}=await api;for(const change of [r=>r.equityHistory.accountId='pre',r=>r.equityHistory.history.accountEpoch=hash,r=>r.equityHistory.history.points[1].at=r.equityHistory.history.points[0].at,r=>{const h=r.equityHistory.history;h.points[3].at=now+1;h.to=now+1;},r=>r.equityHistory.history.points[1].drawdownPct=-1]){const r=fixture();change(r);assert.equal(f(r),null);}});
test('SYS41 uses the largest complete holding and only its own same-epoch receipts',async()=>{
 const {riskHoldingConcentration:f}=await api;
 const r=fixture(),position=(symbol,price)=>({symbol,quantity:2,price,marketValue:price*2,evidenceStatus:'available',
  quote:{quoteSource:'tencent',quoteAt:now-15000,observedPrice:price,quoteStatus:'recent-unverified',missingReason:null}});
 r.equity.positions=[position('600884',10),position('603228',20)];
 r.equity.coverage={positions:2,pricedPositions:2};
 const news=(code,id,accountEpoch=epoch)=>({rootCauseId:'news/holding/'+id,canTrade:false,canNotify:false,sourceAt:now,
  references:{holdingSymbols:[code],accountEpoch,eventHash:id.repeat(64),receivedAt:now-1,recordedAt:now}});
 r.risks.push(news('603228','a'),news('603228','a'),news('600884','b'),news('603228','c',hash));
 assert.deepEqual(f(r),{code:'603228',pct:40,links:1,lastKnownAt:now});
 r.selectedCode='600884';
 assert.equal(f(r).links,0);
 for(const patch of [{symbol:'603228'},{quantity:1},{marketValue:null},{quote:null},{price:NaN}]){
  const copy=structuredClone(r);
  Object.assign(copy.equity.positions[0],patch);assert.equal(f(copy),null);
 }
 r.equity.positions[0].quote.quoteAt--;assert.equal(f(r),null);
});
