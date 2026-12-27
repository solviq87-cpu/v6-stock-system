import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createOpportunityRadar} from '../src/server/opportunity-radar.js';
import {projectPublicStrategyReview} from '../src/core/radar-public-strategy-review.js';
import {readRadarNextSessionReview} from '../src/core/radar-next-session-review.js';
import {readRadarStrategyCohort} from '../src/core/radar-strategy-cohort.js';
import {appendEvent} from '../src/core/research-workspace-store.js';
import {strategyReadout,publicReadoutClocks,createNextSessionReader,nextSessionReadout} from '../public/nova/radar-receipt-view.mjs';
import {cohortReadout} from '../public/nova/radar-cohort-view.mjs';

const code='600001',day='2026-12-04',target='2026-12-07',request={fromDay:day,day,code};
const first=Date.parse(day+'T10:30:00+08:00'),second=first+10000;
const mature=Date.parse(target+'T15:10:00+08:00'),received=Date.parse(target+'T16:00:00+08:00');
const version='live-signal-v3:complete:'+'f'.repeat(64);
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'radar-receipt-'));
 t.after(()=>rmSync(dir,{force:true,recursive:true}));
 const root=join(dir,'signals'),workspaceRoot=join(dir,'reviews');
 let ts=first;
 const radar=createOpportunityRadar({root,clock:()=>ts,canWrite:()=>true,activeVersion:version});
 function observe(at,id){
  ts=at;
  const q={code,name:'样本股份',price:10,quoteAt:ts-500,receivedAt:ts-200,quoteSource:'tencent',
   quoteMode:'public-live-unverified',priceBasis:'unadjusted',pct:0,canNotify:true,canTrade:true};
  const signal={...q,ts,type:'趋势票',publicMarketDiscovery:true,signalId:id.repeat(64),evidenceArchiveStatus:'archived',
   qualityEvidence:{canNotify:true},logic:'原条件',strategyVersion:version,
   matchedStrategies:[{id:'radar/flow-trend',label:'A',family:'funds'},{id:'radar/limit-observation',label:'B',family:'relay'}]};
  radar.observe({signals:[signal],quotes:[q]});
  return q;
 }
 observe(first,'a');
 const q=observe(second,'b');
 const row=radar.view({day,quotes:[q],now:second}).items[0];
 function save(){
  appendEvent(workspaceRoot,'analysis',{asOf:received-1000,symbol:code,provider:'tencent',
   observationHash:'8'.repeat(64),priceBasis:'unadjusted',bars:[{date:target,open:10,high:11,low:9,close:10.5,
    volume:9000,knownAt:received-2000,corporateAction:false,corporateActionKnownAt:received-3000}]},
   {requestId:'radar_receipt',now:received});
 }
 return {row,save,review:()=>readRadarNextSessionReview({root,workspaceRoot,day,code,now:received}),
  cohort:(now=received)=>readRadarStrategyCohort({...request,root,workspaceRoot,now})};
}

test('R16 cached public confirmations must agree with the original public rule hits and clocks',t=>{
 const {row}=fixture(t),now=second+10;
 const clocks=x=>publicReadoutClocks({items:[x],day,asOf:now},now);
 const read=x=>strategyReadout(x,day,now).join(' ');
 assert.match(read(row),/同股同价共振.*2 条原规则/);
 assert.equal(clocks(row).length,2);
 for(const mutate of [
  p=>p.observedAt=second-501,p=>p.firstDiscoveredAt=second+86400000,p=>p.firstQuoteAt=first+1,
  p=>p.strategyEvidence[0].firstSeenAt=second+1,p=>p.strategyEvidence[0].quoteAt=second+86400000,
  p=>p.strategyEvidence[0].price=11,p=>delete p.strategyEvidence[0].price,p=>p.strategyEvidence[0].version='v2',
  p=>p.strategyEvidence[0].code='000001',(p,v)=>v.currentPrice=999,(p,v)=>v.currentQuoteSource='other',
  (p,v)=>v.currentQuoteAt=second-1,(p,v)=>{delete p.observedAt;v.observedAt=now+1;}
 ]){
  const v=structuredClone(row);
  mutate(v.sourceConclusions[0],v);
  assert.equal(read(v),'公开策略证据待核验',String(mutate));
  assert.deepEqual(clocks(v),[]);
 }
 for(const change of [{firstDiscoveredAt:second+1},{firstQuoteAt:first+1},{observedAt:second-1}]){
  const v=structuredClone(row);
  Object.assign(v.sourceConclusions[0],change);
  const out=projectPublicStrategyReview(v,{day,now});
  assert.equal(out.available,false);
  assert.equal(out.familyReview,null);
 }
 const legacy=structuredClone(row);
 delete legacy.sourceConclusions[0].observedAt;
 assert.match(read(legacy),/同股同价共振.*2 条原规则/);
 const merged=structuredClone(row);
 merged.sourceConclusions.push({scope:'private',observedAt:now});
 Object.assign(merged,{observedAt:now,currentValid:false});
 assert.match(read(merged),/同股同价共振.*2 条原规则/);
});

test('R18 R19 the selected public root and calendar constrain the original close readout',async t=>{
 const f=fixture(t);f.save();
 const result=f.review(),origin=f.row.sourceConclusions[0],states=[];
 assert.equal(result.rows[0].targetDay,target);
 const reader=createNextSessionReader({role:'edit',api:async()=>({ok:true,result})},s=>states.push(s));
 reader.sync(day);
 assert.equal(await reader.load(code,day,origin),true);
 assert.match(states.at(-1).lines.join(' '),/收盘 10.50 元/);
 for(const weekend of ['2026-12-05','2026-12-06']){
  result.rows[0].targetDay=weekend;
  assert.deepEqual(nextSessionReadout(result,request),['次日复盘结果待核验']);
 }
 result.rows[0].targetDay=target;
 result.rows[0].anchor.source='other';
 assert.equal(await reader.load(code,day,origin),false);
 assert.deepEqual(states.at(-1).lines,['次日复盘结果待核验']);
});

test('R20 a Friday cohort cannot mature during the weekend or before the next possible close',t=>{
 const f=fixture(t);f.save();
 const r=f.cohort();
 assert.equal(f.cohort(received-1).counts.observed,0);
 assert.match(cohortReadout(r,request).join(' '),/已观察 1\/1/);
 for(const asOf of [second,mature-86400000,mature-1]){
  assert.deepEqual(cohortReadout({...r,asOf},request),['跨日战绩回执待核验']);
 }
 // Validate an exact intake clock only if an enriched daily receipt declares it.
 Object.assign(r.daily[0],{latestTargetDay:target,latestReceivedAt:received});
 assert.deepEqual(cohortReadout({...r,asOf:received-1},request),['跨日战绩回执待核验']);
 assert.match(cohortReadout(r,request).join(' '),/已观察 1\/1/);
});
