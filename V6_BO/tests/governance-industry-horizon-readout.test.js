'use strict';
// Read-only receipt wiring: the frozen industry/size-neutral multi-horizon IC
// audit must reach the real research governance consumer without changing any
// existing gate, threshold, weight, approval or trade authority.
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {freezeCohort,evaluateForward}=require('../src/core/forward-signal-observer');
const {freezeFeatureEpisode}=require('../src/core/factor-shadow-evolution');
const {auditFactorHorizonSeries,validateIndustryHorizonAudit}=require('../src/core/factor-industry-multihorizon');
const {buildIntelligenceResearch}=require('../src/core/intelligence-research');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const at=(day,time='16:00:00')=>Date.parse(day+'T'+time+'+08:00');
function weekdays(n){
 const days=[];let t=Date.parse('2026-05-04T00:00:00Z');
 while(days.length<n){
  const d=new Date(t);
  if(d.getUTCDay()!==0&&d.getUTCDay()!==6)days.push(d.toISOString().slice(0,10));
  t+=86400000;
 }
 return days;
}
const dates=weekdays(100),ids=['sector_heat','leader_strength'],
 source={source:'imported',provider:'synthetic-price-only',
  datasetId:'unadjusted-unit',priceBasis:'unadjusted'},
 factorFeed={source:'imported',provider:'synthetic-factor-only',datasetId:'factor-unit'};
const now=at('2026-11-10'),day='2026-11-10';
function episode(index=0,{industry=true,last=60,flipH20=false,
 missingH5=false,corporateH5=false,duplicates=false,size=false}={}){
 const d=dates[index],signals=[],rows=[],stocks=[];
 for(let j=0;j<6;j++){
  const symbol='60000'+j,id=d+'-'+symbol,sector=j<3?'SW_A':'SW_B',
   within=j%3,base=j<3?-4:6,
   vals={sector_heat:j<3?20+within:80+within,
    leader_strength:j<3?80-within:20-within};
  signals.push({signalId:id,symbol,system:'manual',cohort:'industry-unit',
   provenance:'synthetic-not-stock-market',signalDate:d,
   signalAt:at(d),baselineClose:10});
  const row={signalId:id,symbol,signalDate:d,values:vals,evidence:{
   sector_heat:{source:factorFeed.provider,observedAt:at(d)},
   leader_strength:{source:factorFeed.provider,observedAt:at(d)}
  }};
  if(industry)row.industry={code:sector,source:factorFeed.provider,
   observedAt:at(d),classificationVersion:'unit-industry-2026'};
  if(size)row.sizeEvidence={symbol,tradeDate:d,source:factorFeed.provider,datasetId:factorFeed.datasetId,evidenceId:id+'-size',
   basis:'total-market-cap',unit:'CNY',valueYuan:(j+1)*1000000000,observedAt:at(d,'15:00:00'),knownAt:at(d,'15:10:00')};
  rows.push(row);
  const future=[1,5,20,60],bars=[{date:d,close:10,volume:100,suspended:false}];
  for(const h of future){
   if(index+h>=dates.length||h>last)continue;
   if(h===5&&missingH5&&j===0){bars.push({
    date:dates[index+h],close:null,volume:0,suspended:true});continue;}
   const withinComponent=h===20&&flipH20?within*.25:(2-within)*.25;
   const pct=base+withinComponent;
   bars.push({date:dates[index+h],close:10*(1+pct/100),
    volume:100,suspended:false});
  }
  stocks.push({symbol,bars,corporateActions:corporateH5&&j===0?
   [dates[index+3]]:[]});
 }
 if(duplicates){
  const duplicate={...signals[0],signalId:signals[0].signalId+'-repeat'};
  signals.push(duplicate);
  rows.push({...rows[0],signalId:duplicate.signalId});
 }
 const cohort=freezeCohort({schemaVersion:1,feed:source,signals},
  {now:at(d,'16:01:00')});
 const features=freezeFeatureEpisode({cohort,feed:factorFeed,
  factorIds:ids,rows},{now:at(d,'16:01:00')});
 const lastDate=dates[index+last];
 const market={schemaVersion:1,feed:source,
  asOf:lastDate,observedAt:at(lastDate,'16:03:00'),
  calendar:dates.slice(index,index+61),stocks};
 const report=evaluateForward(cohort,market,{now:at(lastDate,'16:04:00')});
 return {cohort,features,report,market};
}
const audit=auditFactorHorizonSeries(
 Array.from({length:15},(_,i)=>episode(i,{flipH20:true})),{now});
const reseal=payload=>{const {fingerprint,...body}=payload;return {...body,fingerprint:hash(body)};};
const readoutOf=input=>buildIntelligenceResearch({day,now,industryHorizonAudit:input}).governance.industryHorizonReadout;
const FLAGS=['canTrade','canNotify','canApprove','productionWeightsChanged','writesAccount'];

test('frozen audit validates against its own fingerprint and frozen protocol',()=>{
 assert.deepEqual(validateIndustryHorizonAudit(audit,{now}),{valid:true});
 assert.equal(audit.mode,'v6-factor-industry-multihorizon-audit');
 assert.equal(audit.sourceStatus,'imported-unverified');
 assert.equal(audit.canTrade,false);
 assert.equal(audit.researchOnly,true);
});

test('the real governance consumer projects the same-source descriptive readout without changing existing gates',()=>{
 const baseline=buildIntelligenceResearch({day,now});
 const report=buildIntelligenceResearch({day,now,industryHorizonAudit:audit});
 const readout=report.governance.industryHorizonReadout;
 assert.equal(readout.status,'descriptive-unverified');
 assert.equal(readout.asOf,now);
 assert.equal(readout.batchCount,audit.batchCount);
 assert.deepEqual(readout.factorIds,audit.factorIds);
 assert.equal(readout.feedFingerprint,audit.feedFingerprint);
 assert.equal(readout.fingerprint,audit.fingerprint);
 assert.deepEqual(readout.windows,audit.windows,'windows are projected from the frozen audit, never zero-filled');
 assert.deepEqual(readout.consistency,audit.consistency);
 assert.deepEqual(readout.limitations,audit.limitations);
 assert.equal(readout.sourceStatus,'imported-unverified');
 assert.equal(readout.researchOnly,true);
 for(const flag of FLAGS)assert.equal(readout[flag],false,flag);
 assert.match(readout.note,/不是行业中性化可成交净收益/);
 assert.match(readout.note,/不自动改正式权重、原四策略或模拟盘/);
 assert.ok(readout.limitations.some(x=>/不自动改正式权重、原四策略或模拟盘/.test(x)));
 assert.ok(readout.windows.every(w=>audit.windows.some(original=>
  original.tradingDays===w.tradingDays&&original.signalDays===w.signalDays)));
 // Existing governance fields are untouched; the report fingerprint changes
 // only because a new descriptive field is part of the sealed report.
 assert.deepEqual(report.governance.decay.reasons,baseline.governance.decay.reasons);
 assert.deepEqual(report.governance.decay,baseline.governance.decay);
 assert.deepEqual(report.governance.factors,baseline.governance.factors);
 assert.deepEqual(report.governance.modelComparison,baseline.governance.modelComparison);
 assert.deepEqual(report.governance.environments,baseline.governance.environments);
 assert.deepEqual(report.governance.probability,baseline.governance.probability);
 assert.equal(report.governance.canTrade,false);
 assert.equal(report.governance.canApprove,false);
 assert.equal(report.governance.canNotify,false);
 assert.equal(report.governance.productionWeightsChanged,false);
 assert.equal(report.governance.writesAccount,false);
 assert.equal(report.canTrade,false);
 assert.match(report.fingerprint,/^[a-f0-9]{64}$/);
 assert.match(baseline.fingerprint,/^[a-f0-9]{64}$/);
 assert.notEqual(report.fingerprint,baseline.fingerprint);
 // The existing projection consumer still accepts the resulting report.
 const {createResearchGovernanceCache}=require('../src/core/research-governance-cache');
 assert.equal(createResearchGovernanceCache().remember(report,{now}),true);
});

test('missing, tampered, promotion-claiming, tradable or future audits fall back to unknown',()=>{
 const future=reseal({...audit,asOf:'2099-01-01'});
 const tamperedConsistency=structuredClone(audit);
 tamperedConsistency.consistency.sector_heat.safeForAutomaticProductionPromotion=true;
 const cases=[
  [undefined,/missing-industry-horizon-audit/],
  [null,/missing-industry-horizon-audit/],
  [{...audit,fingerprint:'a'.repeat(64)},/fingerprint/],
  [reseal(tamperedConsistency),/consistency/],
  [reseal({...audit,canTrade:true}),/flag-canTrade/],
  [future,/future-as-of/]
 ];
 for(const [input,expected] of cases){
  const readout=readoutOf(input);
  assert.equal(readout.status,'unknown',String(expected));
  assert.equal(typeof readout.reason,'string');
  assert.match(readout.reason,expected,String(expected));
  assert.equal(readout.asOf,now);
  assert.equal(readout.batchCount,null);
  assert.equal(readout.feedFingerprint,null);
  assert.equal(readout.fingerprint,null);
  assert.deepEqual(readout.windows,[]);
  assert.deepEqual(readout.consistency,{});
  assert.deepEqual(readout.factorIds,[]);
  assert.equal(readout.researchOnly,true);
  for(const flag of FLAGS)assert.equal(readout[flag],false,flag);
  const report=buildIntelligenceResearch({day,now,industryHorizonAudit:input});
  assert.equal(report.canTrade,false);
  assert.deepEqual(report.governance.decay.reasons,
   buildIntelligenceResearch({day,now}).governance.decay.reasons);
  assert.match(report.fingerprint,/^[a-f0-9]{64}$/);
 }
 assert.equal(validateIndustryHorizonAudit(future,{now}).valid,false);
});
