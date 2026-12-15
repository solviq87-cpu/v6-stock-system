'use strict';
// Private inputs stay outside git. The persisted output is aggregate only.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {projectDataKindContribution}=require('../../../../src/core/factor-shadow-evolution');
const {pairedReceipt,qualityPct}=require('../../../../src/core/data-kind-paired-evidence');
const {fetchReviewLimitPool}=require('../../../../src/core/public-market-context');
const {assessAblationEvidence}=require('../../../../src/core/research-stats-validity');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const hash=x=>sha(JSON.stringify(x));
const modelHash='31cbd2f7d8d3d8cd95dbe626348270acbf9712fb134daa0de6bba16bebb68e72';
const sourceHash='9e556db5b841633fa50a5439aec86ee1eff4079e58036a8c135cad6f43305122';
const targetHash='347cf769d0cf18a0521fb3f954033b94ad009e56f5a333becd787508bffe84a0';
const signalDate='2026-12-14',targetDate='2026-12-15',cutoff=1797312724717;
const files=process.argv[2];
function load(file,expected){
 const raw=fs.readFileSync(path.join(files,file));assert.equal(sha(raw),expected);
 return JSON.parse(raw);
}
function score({level,sealAmount,amount,breakCount,firstSeal,turnover,floatCap,aboveMa5},sectorZT){
 const formula=require('../../../../analysis').nextDayLimitProb;
 const quote={limitUpCount:level,sealRatio:Math.min(sealAmount/amount,1.5),
  sealStrength:+(sealAmount/floatCap*100).toFixed(2),capYi:floatCap/1e8,
  breakCount,firstSeal:firstSeal.replaceAll(':',''),turnover};
 const fixed={sigDate:signalDate};
 // Removing all quote terms also removes the mandatory streak and turnover
 // terms, for which the original missing-input fallback has nonzero effects.
 // Keep the original intercept, sector, pattern and Monday logit only.
 assert.equal(new Date(signalDate).getUTCDay(),1);
 const withoutQuote=-2.1-.15+.16*Math.min(sectorZT,8)+(aboveMa5 ? .2 : 0);
 return {full:formula({...fixed,...quote,aboveMa5,sectorZT}),
  'market-quote':+(100/(1+Math.exp(-withoutQuote))).toFixed(0),
  sector:formula({...fixed,...quote,aboveMa5}),
  'technical-pattern':formula({...fixed,...quote,sectorZT})};
}
async function run(){
 assert.equal(sha(fs.readFileSync(require.resolve('../../../../analysis'))),modelHash);
 const w=load('market-recovery-public.json',sourceHash).state.closeWatch;
 assert.equal(w.day,signalDate);assert.equal(w.complete,true);assert.equal(w.knownAt,cutoff);
 assert.equal(w.source,'东方财富收盘封板池');assert.equal(w.scope,'东方财富涨停专题统计池');
 assert.equal(w.items.length,50);assert.equal(new Set(w.items.map(r=>r.code)).size,50);
 const members=new Map();
 for(const r of w.items){
  assert.match(r.code,/^[0-9]{6}$/);assert.ok(r.sector.trim());
  assert.ok(r.level>0&&Number.isInteger(r.level)&&r.breakCount>=0&&Number.isInteger(r.breakCount));
  assert.match(r.firstSeal,/^\d{2}:[0-5]\d:[0-5]\d$/);
  assert.ok([r.amount,r.floatCap,r.sealAmount].every(v=>Number.isFinite(v)&&v>0));
  assert.ok(Number.isFinite(r.turnover)&&r.turnover>=0&&r.turnover<=100);
  assert.equal(r.detailSource,'eastmoney');assert.ok(['sina','tencent'].includes(r.barSource));
  assert.equal(typeof r.aboveMa5,'boolean');
  for(const t of [r.detailKnownAt,r.barKnownAt])assert.ok(Number.isSafeInteger(t)&&t<=cutoff&&t>=Date.parse(signalDate+'T15:00:00+08:00'));
  if(!members.has(r.sector))members.set(r.sector,[]);
  members.get(r.sector).push(r.code);
 }
 const scored=w.items.map(r=>score(r,members.get(r.sector).length));
 const meta=load('original-factor/sealed.meta.json','bc4db45a4d31f76ca1635201dbb0ac3563943ebd43f5b0c322eeed00871d427f');
 const raw=load('original-factor/sealed.raw',targetHash);
 const pool=await fetchReviewLimitPool(targetDate,'sealed',async()=>({json:raw}));
 assert.ok(pool.complete&&pool.totalCount===40&&pool.tradeDate===targetDate&&pool.source==='eastmoney');
 assert.ok(meta.sha256===targetHash&&meta.status===200&&meta.complete&&meta.total===pool.totalCount);
 const outcomeKnownAt=meta.receivedAt;
 assert.ok(meta.startedAt>Date.parse(targetDate+'T15:10:00+08:00')&&outcomeKnownAt>=meta.startedAt&&outcomeKnownAt<=Date.now());
 const labels=new Set(pool.records.map(r=>r.symbol));
 const vector=w.items.map((r,i)=>[r.code,Number(labels.has(r.code)),...Object.values(scored[i])]);
 const costBasis='binary-event-only-no-execution',cohortFingerprint=hash(w.items.map(r=>[r.code,signalDate]));
 const windowFingerprint=hash([signalDate,cutoff,targetDate,outcomeKnownAt,targetHash]);
 const groups={'market-quote':'market',sector:'sector','technical-pattern':'pattern'};
 const arms=Object.keys(groups).map(dataKind=>{
  const arm={dataKind,scope:'with-vs-without-data-kind',source:'V6/closeWatch',
   cohortFingerprint,costFingerprint:hash(costBasis),windowFingerprint,horizonDays:1};
  const pairs=w.items.map((r,i)=>{
   const observed=labels.has(r.code),withPct=scored[i].full,withoutPct=scored[i][dataKind];
   const commonInputHash=hash([modelHash,sourceHash,signalDate,r.code,dataKind,cutoff]);
   const pair={symbol:r.code,pairId:r.code+'-'+signalDate,signalDate,targetDate,cutoff,outcomeKnownAt,
    withValuePct:qualityPct(withPct,observed),withoutValuePct:qualityPct(withoutPct,observed),
    quality:{withPct,withoutPct,observed,commonInputHash,modelHash,targetHash}};
   // This is the first local research projection of this specific byte
   // snapshot. Its effective/recorded clock is the envelope's knownAt,
   // not a claim about the provider's classification or publication.
   if(dataKind==='sector')pair.evidence={source:arm.source,symbol:r.code,tradeDate:signalDate,sourceHash,
    knownAt:cutoff,recordedAt:cutoff,revision:1,classificationVersion:sourceHash,
    membersKnownAt:cutoff,membersEffectiveAt:cutoff,sectorId:r.sector,
    members:members.get(r.sector),count:members.get(r.sector).length};
   return {...pair,receiptHash:pairedReceipt(arm,pair)};
  });
  return {...arm,pairs};
 });
 const projection=projectDataKindContribution({asOf:outcomeKnownAt,arms});
 const comparisons=arms.map((a,i)=>{
  const summary=projection.results[i];assert.equal(summary.pairedSamples,50);
  assert.equal(summary.verdict,'unknown');
  const side=k=>({cohortHash:cohortFingerprint,windowStart:signalDate,windowEnd:targetDate,
    benchmarkId:'same-source-sealed-membership',executionBasis:'none',costBasis,
    sampleCount:a.pairs.length,metric:a.pairs.reduce((s,r)=>s+r[k],0)/a.pairs.length});
  const baseline=side('withValuePct'),ablated=side('withoutValuePct');
  return {...summary,withQuality:baseline.metric,withoutQuality:ablated.metric,
   pairedHash:hash(a.pairs),gate:assessAblationEvidence({kind:groups[a.dataKind],
    subjectId:a.dataKind,baseline,ablated,independentPeriods:1})};
 });
 return {sourceHash,modelHash,targetHash,signalDate,cutoff,targetDate,outcomeKnownAt,
  sectorGroups:members.size,sourceCount:w.items.length,targetCount:labels.size,retained:vector.filter(r=>r[1]).length,
  vectorHash:hash(vector),comparisons,contributionVerified:projection.contributionVerified,
  acceptanceRegistered:false,prospective:false,canTrade:false};
}
run().then(result=>console.log(JSON.stringify(result,null,2)));
