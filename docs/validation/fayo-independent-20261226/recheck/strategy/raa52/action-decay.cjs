'use strict';
// Sensitivity only: in a private copy, exclude known ex-dates both in the prefix and on the forward path.
// No first-publication times are inferred or inserted. No independent no-action claim for other dates.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const O=__dirname,req=require('node:module').createRequire(path.resolve('server.js')),F='src/core/taskbook-real-verification-runtime.cjs';
const V=req('./'+F),B=req('./src/core/factor-global-trial-budget.js'),input='../docs/validation/fayo-wb122-real-market-input-20261225.json';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),sha=p=>hash(fs.readFileSync(p)),get=p=>JSON.parse(fs.readFileSync(p));
const src=path.resolve(O,'../action-source.json'),ev=get(src).events,old=path.resolve(O,'../dedup-health.csv'),ax=require('../r1973/dedup-health.json'),record=require('../r1973/restore.json');
assert.equal(sha(old),ax.csv);assert.equal(sha(input),ax.wb122);assert.equal(sha('../docs/validation/fayo-1151-browser/learning-restore.json'),record.boundReceipt);
const prior=fs.readFileSync(old,'utf8').trim().split('\n').slice(1).map(r=>r.split(','));
const {tradeDates:ds,stocks,splitDay:split}=get(input),syms=stocks.map(s=>s.symbol),by=new Map(stocks.map(s=>[s.symbol,new Map(s.bars.map(r=>[r.date,r]))]));
const ids=V.factorDefinitions('..').defs.map(d=>d.id),horizons=[1,3,5,10,20,60],repeated=new Set([1,5,20]);
assert.equal(ev.length,27);assert.equal(ds.length,389);assert.equal(syms.length,24);assert.equal(ds.length-split,109);
const n=()=>({base:0,exOnSignal:0,laterEx:0,rawSurvives:0,removedPrefixOnly:0,usableForCorrelation:0});
const report={pin:require('./label.json').pin,runAt:new Date().toISOString(),source:sha(F),wb122:sha(input),exSource:sha(src),baselineState:sha(old),baselineLedger:record.coldClock.diagnosticLedger,
 events:ev.length,originalExFields:0,rescoredDays:ds.length-split,byHorizon:Object.fromEntries(horizons.map(h=>[h,n()])),differences:{icSign:0,state:0,status:0,reasonSets:0,decayOnlyOriginal:0,decayOnlyAdjusted:0},
 baselineDecay:record.decayCount,adjustedDecay:0,systemSwitch:[],inspections:[],scope:'Retrospective only. Session exclusion is conditional, not a restated economic return, correction to the original registry, new trial or prospective observation.'};
for(const st of stocks)for(const b of st.bars)if(Object.hasOwn(b,'corporateAction'))report.originalExFields++;
assert.equal(report.originalExFields,0);
const blocked=new Map(syms.map(s=>[s,new Set()]));
for(const e of ev){const b=by.get(e.symbol).get(e.day);assert(b);blocked.get(e.symbol).add(ds.indexOf(e.day));b.corporateAction=true;}
const mean=x=>x.length?x.reduce((a,b)=>a+b,0)/x.length:null;
const trigger='recent-factor-decay-or-sign-reversal';
// Independent raw-prefix tests. This original path supplies no market regime.
function audit(x) {
 const n=x.length,m=mean(x),dir=Math.sign(m||0),early=mean(x.slice(0,n>>1)),late=mean(x.slice(n>>1));
 const reasons=[];
 if(n<15)reasons.push('insufficient-independent-days');
 else{
  const block=[];for(let j=5;j<=n;j+=5)block.push(mean(x.slice(j-5,j)));
  const agreement=y=>y.filter(v=>v*dir>0).length/y.length;
  if(Math.abs(m)<.03)reasons.push('weak-average-information');
  if(agreement(x)<.6)reasons.push('unstable-daily-sign');
  if(early*late<=0||dir*late<.05)reasons.push(trigger);
  if(agreement(block)<.75)reasons.push('unstable-five-session-block-direction');
  if(dir*block.at(-1)<=0)reasons.push('latest-five-session-block-reversal');
  if(dir*mean(x.slice(-5))<=0)reasons.push('latest-five-observation-rolling-reversal');
  const omit=f=>{const a=x.map(f),i=a.indexOf(Math.max(...a));return dir*mean(x.filter((_,j)=>j!==i));};
  if(Math.min(omit(Math.abs),omit(v=>v*dir))<.02)reasons.push('single-day-influence-dominates');
 }
 const alert=reasons.includes(trigger),state=n<15?'待评价':alert?'冷却/暂停':reasons.length?'研究':'观察';
 return {reasons,alert,state,early,late,m,n};
}
const rnd=v=>+v.toFixed(6);
const ranks=xs=>xs.map(v=>1+xs.reduce((s,w)=>s+(w<v?2:w===v?1:0),0));
function ic(pairs){
 if(pairs.length<5)return null;
 const x=ranks(pairs.map(r=>r[0])),y=ranks(pairs.map(r=>r[1])),center=x.length+1;
 const xx=x.reduce((s,v)=>s+(v-center)**2,0),yy=y.reduce((s,v)=>s+(v-center)**2,0);
 return xx*yy>0?rnd(x.reduce((s,v,j)=>s+(v-center)*(y[j]-center),0)/Math.sqrt(xx*yy)):null;
}
const bank=new Map();
for(const s of syms){
 const b=by.get(s);for(let i=split-60;i<ds.length;i++){
  const ys=ds.slice(i-20,i+1).map(t=>b.get(t));if(!ys.some(r=>r.corporateAction))bank.set(s+'/'+i,V.independentFactorValues(ys).values);
 }
}
const adjusted=V.dailyLearning('..',ds,syms,by,split,ids),watch=Object.fromEntries(ids.map(k=>[k,[]]));
assert.equal(adjusted.dailyReport.length,109);assert(!adjusted.approvedPromotions&&!adjusted.productionWeightsChanged&&adjusted.versionChainIntact);
const ledger=adjusted.trialLedger.entries,pack=ledger[0].packFingerprint,lines=['day,factor,inputs,icBefore,icExcluded,originalState,excludedState,originalAlert,excludedAlert,originalSystem,excludedSystem,inspected,remaining'];
const byDate=Object.fromEntries(ledger.map(e=>[e.lastObservationDay,[]]));for(const e of ledger)byDate[e.lastObservationDay].push(e);
const totals={seen:0,duplicates:0,matured:0,skippedSource:0,dropped:0,keptForCorrelationPerPriceFactor:0};
for(const [j,r]of adjusted.dailyReport.entries()){
 const target=j+split,day=ds[target],p=Object.fromEntries(ids.map(id=>[id,[]])),current={seen:0,duplicates:0,matured:0,skippedSource:0,dropped:0,keptForCorrelationPerPriceFactor:0};
 for(const h of horizons){
  const k=target-h,summary=report.byHorizon[h],raw=[];
  for(const s of syms){
   const b=by.get(s),events=[...blocked.get(s)];summary.base++;
   if(events.includes(k)){summary.exOnSignal++;current.skippedSource++;continue;}
   current.seen+=repeated.has(h)?2:1;current.duplicates+=+repeated.has(h);
   if(events.some(i=>i>k&&i<=target)){summary.laterEx++;current.dropped++;continue;}
   const change=rnd((b.get(day).close/b.get(ds[k]).close-1)*100);raw.push(change);summary.rawSurvives++;current.matured++;
   if(events.some(i=>i<=k&&i>=k-20)){summary.removedPrefixOnly++;continue;}
   const values=bank.get(s+'/'+k);assert(values);summary.usableForCorrelation++;current.keptForCorrelationPerPriceFactor++;
   for(const id of ids)if(Number.isFinite(values[id]))p[id].push([values[id],change]);
  }
  const v=r.strategyEvaluation.byHorizon[h];assert.equal(raw.length,v.observed,day+'/'+h);
  assert(Math.abs(mean(raw)-v.meanReturnPct)<.00000051);
 }
 for(const k in current)totals[k]+=current[k];
 assert.equal(r.newSamples.protocolReceipts,current.seen);assert.equal(r.newSamples.repeatedTargets,current.duplicates);
 assert.equal(r.newSamples.maturedLabels,current.matured);assert.equal(r.dropped.count,current.dropped);
 const calc=B.assessGlobalTrialBudget(ledger.filter(z=>z.lastObservationDay<=day),ds.slice(0,target+1),pack);
 const hist=prior.slice(5*j,5*j+5),system=byDate[day][0].status,before=hist[0][13],inspect=r.shadowTrial.inspectedTrial;
 assert.equal(+hist[0][16],calc.usedTrials);assert.equal(+hist[0][17],calc.remainingTrials);assert(!r.version.approval.approvedByOwner&&!r.shadowTrial.promoted);
 if(system!==before)report.systemSwitch.push([day,before,system]);
 if(system==='paused-shadow-decay')report.adjustedDecay++;
 if(inspect)report.inspections.push({day,system,index:calc.usedTrials,retained:byDate[day].at(-1).status});
 for(const [k,id]of ids.entries()){
  const e=r.factorEffect[k],priorRow=hist[k],v=ic(p[id]),a=priorRow[3]?Number(priorRow[3]):null,oldState=priorRow[7],flag=priorRow[9]==='1';assert.equal(priorRow[0],day);assert.equal(priorRow[1],id);
  assert.equal(e.id,id);assert.equal(e.pairedSamples,p[id].length);assert.equal(v,e.ic,day+'/'+id);
  if(v!==null)watch[id].push(v);const y=audit(watch[id]);assert.deepEqual(y.reasons,e.reasons);assert.equal(y.state,r.candidateStates[k].state);
  const q=report.differences;q.icSign+=+(v*a<0);q.state+=+(y.state!==oldState);q.status+=+(e.status!==priorRow[5]);q.reasonSets+=+(e.reasons.join('|')!==priorRow[11]);q.decayOnlyOriginal+=+(flag&&!y.alert);q.decayOnlyAdjusted+=+(!flag&&y.alert);
  lines.push([day,id,p[id].length,a,v,oldState,y.state,+flag,+y.alert,before,system,+inspect,calc.remainingTrials].join(','));
 }
}
report.recomputed=totals;report.effectsCompared=lines.length-1;report.controls={trialLedgerCount:ledger.length,trialLedgerHash:hash(JSON.stringify(ledger)),budget:adjusted.budget,approval:adjusted.approvedPromotions,head:adjusted.versionChainHead,restored:adjusted.recoveryDrill.restoredTo,
 chainPreserved:adjusted.recoveryDrill.chainPreserved,dataPreserved:adjusted.recoveryDrill.dataPreserved,budgetPreserved:adjusted.recoveryDrill.budgetPreserved};
assert.deepEqual(report.inspections.map(x=>x.day),ax.unique.charged);
const target=path.join(O,'action-decay.csv');fs.writeFileSync(target,lines.join('\n')+'\n');report.cells=sha(target);
fs.writeFileSync(path.join(O,'action-decay.json'),JSON.stringify(report,null,2)+'\n');console.log(totals,report.differences,report.systemSwitch);
