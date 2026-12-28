'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const {projectPublicStrategyReview}=require('../src/core/radar-public-strategy-review');
const {readRadarNextSessionReview}=require('../src/core/radar-next-session-review');
const {readRadarStrategyCohort}=require('../src/core/radar-strategy-cohort');
const {appendEvent}=require('../src/core/research-workspace-store');
const day='2026-12-04',target='2026-12-07',start=Date.parse(day+'T10:30:00+08:00'),second=start+10000,
 end=Date.parse(target+'T16:00:00+08:00'),code='600001';
const version='live-signal-v3:complete:'+'f'.repeat(64);
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-review-rollback-'));
 t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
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
 return {view:time=>radar.view({day,quotes:[q],now:time}).items[0],request,
  review:(time=end)=>readRadarNextSessionReview({root,workspaceRoot,day,code,now:time}),
  cohort:()=>readRadarStrategyCohort({...request,root,workspaceRoot,now:end}),
  save:(patch={})=>appendEvent(workspaceRoot,'analysis',{asOf:end-1000,symbol:code,provider:'tencent',
   observationHash:'8'.repeat(64),priceBasis:'unadjusted',bars:[{date:target,open:10,high:11,low:9,close:10.5,
    volume:9000,knownAt:end-2000,corporateAction:false,corporateActionKnownAt:end-3000,...patch}]},
   {requestId:'radar_examples',now:end})};
}
test('R16 a later observation cannot supply original rule confirmation after a clock reversal even while the quote is fresh',async t=>{
 const {view}=fixture(t),{strategyReadout,publicReadoutClocks}=await import('../public/nova/radar-receipt-view.mjs');
 const orig=view(second);
 a.equal(orig.revision,2);
 a.equal(orig.strategyEvidence[0].firstSeenAt,start);
 a.equal(orig.publicStrategyReview.confluence.ruleCount,2);
 a.equal(orig.publicStrategyReview.familyReview.distinctFamilies,2);
 for(const n of [second-1,second-200]){
  const v=view(n);
  a.equal(v.publicStrategyReview.available,false);
  a.equal(v.publicStrategyReview.currentAlignedRuleCount,null);
  // A cached response produced earlier cannot be promoted after client clock reversal either.
  a.deepEqual(strategyReadout(orig,day,n),['公开策略证据待核验']);
  a.deepEqual(publicReadoutClocks({items:[orig],day,asOf:n},n),[]);
 }
 a.match(strategyReadout(view(second),day,second).join(' '),/同股同价共振.*2 条原规则/);
 a.equal(view(second+14500).publicStrategyReview.currentAlignedRuleCount,2);
 a.equal(view(second+14501).publicStrategyReview.currentAlignedRuleCount,0);
 a.equal(view(second+86400000).publicStrategyReview.archivedRuleCount,2);
});
test('R16 public source clocks and versions bind all hits to the same revision; display time is unrelated',t=>{
 const {view}=fixture(t),v=view(second),run=x=>projectPublicStrategyReview(x,{day,now:second+1});
 a.equal(run({...v,generatedAt:end}).currentAlignedRuleCount,2);
 for(const mutate of [p=>p.observedAt=second-501,p=>p.strategyEvidence[0].firstSeenAt=second+1,
  p=>p.strategyVersion=null,p=>p.strategyEvidence[0].version='v2',p=>p.strategyEvidence[0].price='10']){
  const row=structuredClone(v);mutate(row.sourceConclusions[0]);
  const out=run(row);
  a.ok(!out.currentAlignedRuleCount);a.ok(!out.confluence?.ruleCount);
  a.equal(out.familyReview,null);
 }
});
test('R18 R19 reject arithmetic and rule version drift in the rule summary while preserving the same original prices',async t=>{
 const f=fixture(t);f.save();
 const {nextSessionReadout}=await import('../public/nova/radar-receipt-view.mjs');
 const original=f.review(),read=r=>nextSessionReadout(r,{day,code}).join(' ');
 a.equal(original.observedCount,1);a.equal(original.attribution.strategies.length,2);
 a.match(read(original),/平均价格变化 \+5.00%/);
 for(const mutate of [s=>s.averagePriceChangePct=42,s=>s.version='v2',s=>s.id='other',
  s=>Object.assign(s,{positive:0,negative:1,positiveRatePct:0})]){
  const r=structuredClone(original);mutate(r.attribution.strategies[0]);
  a.match(read(r),/策略统计回执异常/);a.match(read(r),/收盘 10.50 元/);
 }
 const reordered=structuredClone(original);
 reordered.attribution.strategies.reverse();a.match(read(reordered),/平均价格变化 \+5.00%/);
});
test('R19 observed and price-only receipts cannot bypass a contradictory declared original anchor',async t=>{
 const f=fixture(t);f.save({corporateActionKnownAt:end+1});
 const {nextSessionReadout}=await import('../public/nova/radar-receipt-view.mjs');
 const original=f.review(),read=r=>nextSessionReadout(r,{day,code}).join(' ');
 a.match(read(original),/公司行为证据未知/);a.equal(original.observedCount,0);a.doesNotMatch(read(original),/\+5.00%/);
 for(const key of ['quoteAt','receivedAt','discoveredAt']){
  const r=structuredClone(original);r.rows[0].anchor[key]=end+1;
  a.equal(read(r),'次日复盘结果待核验');
 }
});
test('R18 R19 R20 future dated receipts must clear prior observations on the same real readers',async t=>{
 const f=fixture(t);f.save();
 const {createNextSessionReader}=await import('../public/nova/radar-receipt-view.mjs');
 const {createCohortReader}=await import('../public/nova/radar-cohort-view.mjs');
 const next=f.review(),cohort=f.cohort();
 const knownAt=Date.now();
 t.mock.method(Date,'now',()=>knownAt);
 for(const [factory,result,request]of [[createNextSessionReader,next,[code,day]],[createCohortReader,cohort,[f.request]]]){
  const states=[],ctx={role:'edit',api:async()=>({ok:true,result})};
  const reader=factory(ctx,s=>states.push(s));reader.sync(day);
  a.equal(await reader.load(...request),true);a.match(states.at(-1).lines.join(' '),/\+5.00%/);
  result.asOf=knownAt+86400000;
  a.equal(await reader.load(...request),false);
  a.equal(states.at(-1).status,'unavailable');a.doesNotMatch(states.at(-1).lines.join(' '),/\+5.00%/);
 }
});
test('R20 an individual strategy cannot contain more negative outcomes than the entire same-day cohort',async t=>{
 const f=fixture(t);f.save();
 const {cohortReadout}=await import('../public/nova/radar-cohort-view.mjs');
 const r=f.cohort(),g=r.strategies[0],p=g.providers[0];
 for(const s of [g,g.early,p,p.early])Object.assign(s,{positive:0,negative:1,averagePriceChangePct:-7,positiveRatePct:0});
 a.deepEqual(cohortReadout(r,f.request),['跨日战绩回执待核验']);
});

test('R18 R19 R20 SYS06 public radar confirmation waits for the actual revision clock',t=>{
 const {view}=fixture(t);
 for(const time of [second-200,second-1]){
  const row=view(time);
  a.equal(row.currentValid,false);
  a.equal(row.kind,'waiting');
  a.equal(row.canTrade,false);
 }
 a.equal(view(second).currentValid,true);
 a.equal(view(second).kind,'observed');
 a.equal(view(second+14501).currentValid,false);
});
