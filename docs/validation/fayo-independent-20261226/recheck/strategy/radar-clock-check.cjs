'use strict';
// Owner-only synthetic fixture adapted from tests/radar-public-review-clock.test.js. All local dates are Beijing.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const req=require('node:module').createRequire(path.resolve('server.js')),hash=b=>crypto.createHash('sha256').update(b).digest('hex'),sha=p=>hash(fs.readFileSync(p));
const load=x=>import(pathToFileURL(path.resolve('public/nova',x+'.mjs')).href);
const pin=process.argv[2];
const files=['src/server/opportunity-radar.js','src/core/radar-public-strategy-review.js','public/nova/radar-receipt-view.mjs','public/nova/radar-cohort-view.mjs','src/core/radar-next-session-review.js','src/core/radar-strategy-cohort.js','config/research-calendar-2026.json'];
const sources=Object.fromEntries(files.map(p=>[p,sha(p)]));
const paths=[];
process.on('exit',()=>{for(const p of paths)fs.rmSync(p,{force:true,recursive:true})});
const {createOpportunityRadar}=req('./src/server/opportunity-radar');
const {projectPublicStrategyReview}=req('./src/core/radar-public-strategy-review');
const {readRadarNextSessionReview}=req('./src/core/radar-next-session-review');
const {readRadarStrategyCohort}=req('./src/core/radar-strategy-cohort');
const {appendEvent}=req('./src/core/research-workspace-store');
const day='2026-12-04',target='2026-12-07',start=Date.parse(day+'T10:30:00+08:00'),second=start+10000,
 end=Date.parse(target+'T16:00:00+08:00'),code='600001';
const version='live-signal-v3:complete:'+'f'.repeat(64);
function fixture(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-review-rollback-'));
 paths.push(dir);
 const root=path.join(dir,'signals'),workspaceRoot=path.join(dir,'reviews');
 let now=start;
 const radar=createOpportunityRadar({root,clock:()=>now,canWrite:()=>true,activeVersion:version});
 function observe(ts,id){
  now=ts;
  const q={code,name:'样本股份',price:10,quoteAt:ts-500,receivedAt:ts-200,quoteSource:'tencent',quoteMode:'public-live-unverified',priceBasis:'unadjusted',pct:0,canNotify:true,canTrade:true};
  const s={...q,ts,type:'趋势票',publicMarketDiscovery:true,signalId:id.repeat(64),evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},
   logic:'原条件',strategyVersion:version,matchedStrategies:[{id:'radar/flow-trend',label:'A',family:'funds'},{id:'radar/limit-observation',label:'B',family:'relay'}]};
  radar.observe({signals:[s],quotes:[q]});
  return q;
 }
 observe(start,'a');const q=observe(second,'b');
 const request={fromDay:day,day,code};
 return {view:time=>radar.view({day,quotes:[q],now:time,publicOnly:false,actor:'edit'}).items[0],request,
  review:(time=end)=>readRadarNextSessionReview({root,workspaceRoot,day,code,now:time}),
  cohort:(asOf=end)=>readRadarStrategyCohort({...request,root,workspaceRoot,now:asOf}),
  save:(patch={})=>appendEvent(workspaceRoot,'analysis',{asOf:end-1000,symbol:code,provider:'tencent',
   observationHash:'8'.repeat(64),priceBasis:'unadjusted',bars:[{date:target,open:10,high:11,low:9,close:10.5,
    volume:9000,knownAt:end-2000,corporateAction:false,corporateActionKnownAt:end-3000,...patch}]},
   {requestId:'radar_examples',now:end})};
}
(async()=>{
const R=await load('radar-receipt-view'),C=await load('radar-cohort-view');
const f=fixture(),raw=f.view(second),nr=t=>R.nextSessionReadout(t,{day,code}).join(' '),cr=t=>C.cohortReadout(t,f.request).join(' ');
f.save();const root=f.review(),cohort=f.cohort();
const as={signal:second,finalQuote:second-500,received:second-200,due:Date.parse(target+'T15:10:00+08:00'),observation:end};
const unknown=s=>s.includes('回执待核验')||s.includes('结果待核验');
const moments=[second-201,second-200,second-1,second,second+14500,second+14501,second+86400000];
const response=(v,t)=>{const r=v.publicStrategyReview,lines=R.strategyReadout(v,day,t),clocks=R.publicReadoutClocks({items:[v],day,asOf:t},t);
 return {kind:v.kind,stage:v.stage,currentValid:v.currentValid,observedAt:v.observedAt,priority:r.priority,aligned:r.currentAlignedRuleCount,
  revisionAt:v.sourceConclusions.find(p=>p.scope==='public').observedAt,hasConfluence:lines.some(x=>/同股同价共振.*2 条原规则/.test(x)),receiptClocks:clocks.length,heading:lines[0]};};
const reverse=moments.map(now=>({now,live:response(f.view(now),now),cached:response(raw,now)}));
const changed={
 revisionBeforeQuote:r=>r.observedAt=second-501,
 ruleSeenAfterRevision:r=>r.strategyEvidence[0].firstSeenAt=second+1,
 firstDiscoveryNextDay:r=>r.firstDiscoveredAt=second+86400000,
 firstQuoteAfterDiscovery:r=>r.firstQuoteAt=start+1,
 hitTomorrow:r=>r.strategyEvidence[0].quoteAt=second+86400000,
 hitPriceConflict:r=>r.strategyEvidence[0].price=11,
 hitVersionConflict:r=>r.strategyEvidence[0].version='v2',
 sourceCodeConflict:r=>r.strategyEvidence[0].code='000001',
 noHitPrice:r=>delete r.strategyEvidence[0].price,
 noRevisionTime:r=>delete r.observedAt,
 nullRevisionTime:r=>r.observedAt=null,
 topTimeFuture:(r,v)=>v.observedAt=second+11,
 topQuoteChanged:(r,v)=>v.currentQuoteAt=second-1,
 topSourceChanged:(r,v)=>v.currentQuoteSource='other',
 noNestedButRealTopFuture:(r,v)=>{delete r.observedAt;v.observedAt=second+11},
 staleTopPrice:(r,v)=>v.currentPrice=999
};
const cached=[];
for(const [id,mutate]of Object.entries(changed)){
 const v=structuredClone(raw);mutate(v.sourceConclusions[0],v);
 const now=second+10,r=projectPublicStrategyReview(v,{day,now});
 const w=response(v,now);
 cached.push({id,backendAligned:r.currentAlignedRuleCount,backendConfluence:r.confluence?.ruleCount??null,cachedConfluence:w.hasConfluence,cachedClocks:w.receiptClocks});
}
const boundary=[second,as.due-1,as.due,end-1,end].map(asOf=>{
 const n=f.review(asOf),c=f.cohort(asOf);return {asOf,observed:n.observedCount,firstState:n.rows[0]?.status,cohortCount:c.counts?.observed,output:nr(n).slice(0,67),cohortHeadline:cr(c).slice(0,42)};
});
const checks={forecast:r=>r.asOf=Date.now()+86400000,earlyPrice:r=>r.asOf=as.due-1,atSignal:r=>r.asOf=second,wrongDay:r=>r.day='2026-12-03'};
const numerics=[];
for(const [id,mutate] of Object.entries(checks)){
 const v=structuredClone(root),w=structuredClone(cohort);mutate(v);mutate(w);
 const next=nr(v),co=cr(w);
 numerics.push({id,originalNextRejected:unknown(next),cohortRejected:unknown(co),cohortLines:co.slice(0,150)});
}
const origin=[];
for(const [id,mutate]of Object.entries({
 weekend:x=>x.targetDay='2026-12-05',sunday:x=>x.targetDay='2026-12-06',lateTarget:x=>x.targetDay='2026-12-08',
 earlierClose:x=>x.receivedAt=as.due-1,discoveryTomorrow:x=>x.anchor.discoveredAt=as.signal+86400000,
 sourceChange:x=>x.anchor.source='stale',differentRuleVersion:x=>x.rules[0].version='v2',
 removeRules:x=>delete x.rules
})){
 const r=structuredClone(root);mutate(r.rows[0]);const read=nr(r);
 origin.push({id,priceVisible:read.includes('收盘 10.50 元'),statsVisible:read.includes('平均价格变化'),rejected:unknown(read)});
}
const delays=[];
for(const at of [second,as.due-1,as.due,end-1,end]){
 const v=structuredClone(cohort);v.asOf=at;
 delays.push({at,visible:!unknown(cr(v)),header:cr(v).substring(0,65)});
}
const outcome={pin,sources,fixture:'synthetic original test mechanism only, 12/04 Fri to 12/07 Mon, temporary owner role; no identity proxy and no external operations.',as,reverse,cached,boundary,numerics,origin,delays,
 signed:{rootId:root.rows[0].rootSignalId,nextHash:hash(JSON.stringify(root)),cohortHash:hash(JSON.stringify(cohort)),asOf:cohort.asOf,firstSeenAt:raw.sourceConclusions[0].strategyEvidence[0].firstSeenAt,version:raw.sourceConclusions[0].strategyVersion}};
if(process.argv[4])fs.writeFileSync(process.argv[4],JSON.stringify({raw,root,cohort},null,2));
assert.equal(root.observedCount,1);assert.equal(cohort.counts.observed,1);assert.ok(!unknown(cr(cohort)));assert.ok(nr(root).includes('收盘 10.50 元'));
fs.writeFileSync(process.argv[3],JSON.stringify(outcome,null,2)+'\n');
console.log({pin,reverse:reverse.map(r=>[r.now-second,r.live.currentValid,r.live.aligned,r.cached.hasConfluence]),delays:delays.map(d=>[d.at,d.visible]),origin:origin.map(x=>[x.id,x.priceVisible,x.statsVisible])});
})().catch(e=>{console.error(e);process.exitCode=1});
