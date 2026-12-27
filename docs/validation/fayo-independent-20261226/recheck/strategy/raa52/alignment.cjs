'use strict';
// Recompute post-fit memberships without consulting labels. No writes to candidate, profiles or trial budgets.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js')),root=path.resolve('..'),O=__dirname;
const E=req('./src/core/wb129-research-evidence.cjs'),C=req('./src/core/total-taskbook-closure-runtime.cjs');
const H=b=>crypto.createHash('sha256').update(b).digest('hex'),sha=k=>H(fs.readFileSync(k)),hash=v=>H(JSON.stringify(v));
const A=E.loadEvidenceArchives(root),defs=E.factorFormulaRegistry(A),frame=E.buildFrozenPanels(A,defs);
const all=defs.definitions.map(d=>d.id),ic=E.dailyCrossSectionRankIC(frame,all),fit=E.fitTrainingOnly(ic,all,1,frame.split,A.files.wb122.sha256),ids=fit.retainedFactorIds;
const business=C.businessLoop(root),fixed=business.fixedHorizon,dates=frame.dates.slice(frame.split),n=dates.length,hold=fixed.candidate.holdDays;
const names=['withCandidateFactor','withoutCandidateFactor'],lists=[ids,ids.slice(0,-1)];
const info={pin:'aa526144453b477752f72deb06c00f3418e3e3d7',source:Object.fromEntries(['wb129-research-evidence.cjs','total-taskbook-closure-runtime.cjs','taskbook-real-verification-runtime.cjs','evolution-research-statistics.js','factor-redundancy.js'].map(k=>[k,sha('src/core/'+k)])),
 archive:A.files.wb122.sha256,runAt:new Date().toISOString(),training:{idList:ids,excluded:all.filter(k=>!ids.includes(k)),counts:fit.fitDayCounts,lastTrainingSignal:frame.dates[frame.split-2],lastTrainingTarget:frame.dates[frame.split-1],firstEvaluation:dates[0],lastDate:dates.at(-1),method:fit.mode,fingerprint:fit.fingerprint,weights:fit.weights,orientation:fit.orientation},
 membership:{},outcomes:[],controls:{},masked:[],eligibility:'Historical replay. Not a witnessed holdout, executable P&L, calibrated probability or approval.'};
assert.equal(ids.length,4);assert.equal(hold,3);assert.equal(n,109);assert.equal(fixed.baseline.holdDays,hold);
const market=A.wb122.stocks.map(s=>s.symbol);assert.equal(market.length,24);
const costs=(fixed.candidate.feeBps*2+fixed.candidate.sellTaxBps)/10000;assert.equal(costs,.0021);
const daily=frame.panels.slice(frame.split);
function rank(p,list){
 // Higher scores rank first. Use exact integer midrank numerators and decimal weights.
 const eligible=p.rows.filter(r=>r.values&&list.every(k=>Number.isFinite(r.values[k])));
 const scores=eligible.map(r=>list.reduce((s,k)=>{
   let [a,b='']=String(fit.weights[k]).split('.');assert(b.length<=24&&/^\d+$/.test(a));
   const w=(BigInt(a)*10n**24n+BigInt(b.padEnd(24,'0')))*BigInt(fit.orientation[k]);
   const v=r.values[k];const twice=1+eligible.reduce((n,x)=>n+(x.values[k]<v?2:x.values[k]===v?1:0),0);
   return s+w*BigInt(twice);
 },0n));
 const cut=[...scores].sort((a,b)=>a>b?-1:a===b?0:1)[2],tie=scores.filter(x=>x===cut).length;
 const fraction=(3-scores.filter(x=>x>cut).length)/tie;
 return eligible.flatMap((r,i)=>scores[i]<cut?[]:[{symbol:r.symbol,w:scores[i]>cut?1:fraction}]);
}
const members=lists.map(list=>daily.map(p=>rank(p,list)));
for(const [i,k]of names.entries()){
 assert(members[i].every(g=>Math.abs(g.reduce((s,t)=>s+t.w,0)-3)<1e-10));
 info.membership[k]={n:members[i].length,daysWithTies:members[i].filter(v=>v.length>3).length,sha:hash(members[i]),first:members[i][0]};
}
const eq=Object.fromEntries(['candidate','baseline'].map(key=>[key,new Map(fixed[key].equityCurve.map(v=>[v.day,v.equity]))]));
for(const s of Object.values(eq))assert.equal(s.size,n);
const calc=(f,h)=>E.ablationNetGain(f,fit,ids,h,business),study=(a,b=business,h=1)=>E.overfittingStudyLocal(frame,a,b,fit,ids,h);
const base=calc(frame,1),orig=study(base);assert(!orig.overfittingCertified&&!orig.independenceVerified&&orig.scenarioOnly);
const verifySeries=(v,i,h,excluded=new Map())=>{
 const actual=v.variants[names[i]],expect=[],skip=[];
 for(const [j,group]of members[i].entries()){
  if(j+h>=dates.length)continue;
  if(group.some(m=>excluded.get(dates[j])?.has(m.symbol))){skip.push(dates[j]);continue;}
  const r=group.reduce((n,m)=>{
   const q=frame.bySym.get(m.symbol);
   return n+m.w*(q.get(dates[j+h]).close/q.get(dates[j]).close-1);
  },0)/3;
  expect.push({day:dates[j],grossReturnPct:+(r*100).toFixed(6),unrounded:r});
 }
 assert.deepEqual(actual.days,expect.map(({unrounded,...r})=>r));
 assert.deepEqual(actual.missingSelectedLabelDays||[],skip);
 assert.equal(actual.costRatePerRebalance,costs);assert.equal(actual.evaluationStart,dates[0]);
 const gross=expect.reduce((s,r)=>s+r.unrounded,0),net=gross-expect.length*costs;
 assert.equal(actual.cumulativeGrossReturnPct,+(gross*100).toFixed(4));assert.equal(actual.cumulativeNetReturnPct,+(net*100).toFixed(4));
 assert.equal(actual.meanGrossReturnPct,+(gross*100/expect.length).toFixed(6));
 return {arm:names[i],tradingDays:expect.length,first:expect[0].day,last:expect.at(-1).day,arithmeticGrossPct:actual.cumulativeGrossReturnPct,arithmeticNetPct:actual.cumulativeNetReturnPct,skipped:skip};
};
const action=require('../action-source.json').events;
for(const h of [1,3,5,10,20]){
 const a=h===1?base:calc(frame,h);assert(!a.provesIndependentGain&&!a.formalWeightsChanged);
 info.outcomes.push({h,arms:[0,1].map(i=>verifySeries(a,i,h)),marginal:a.marginal.status});
 const f=structuredClone(frame),excluded=new Map();let count=0;
 for(let i=0;i<n-h;i++){
  const set=new Set(action.filter(e=>e.day>dates[i]&&e.day<=dates[i+h]).map(e=>e.symbol));if(!set.size)continue;
  excluded.set(dates[i],set);count+=set.size;
  for(const r of f.panels[f.split+i].rows)if(set.has(r.symbol)){r.labels[h]=null;r.targetDates[h]=null;}
 }
 const masked=calc(f,h),arms=[0,1].map(i=>verifySeries(masked,i,h,excluded));
 const holdout=masked.variants;
 const arr=holdout.withCandidateFactor.days,cmp=new Map(holdout.withoutCandidateFactor.days.map(x=>[x.day,x.grossReturnPct]));
 const paired=arr.filter(x=>cmp.has(x.day)).map(x=>x.grossReturnPct-cmp.get(x.day));
 info.masked.push({h,flags:count,arms,pairedDays:paired.length,matchedMeanDifferenceBP:100*paired.reduce((n,v)=>n+v,0)/paired.length});
}
const stats={columns:orig.columns,blocks:orig.blocks,rows:orig.rows,censored:orig.excludedIntervals,clock:hold,stepFeeRate:costs,sharpes:orig.trialSharpes,dsr:orig.dsr,pbo:orig.pbo,bootstrap:orig.bootstrap,scenarioOnly:orig.scenarioOnly,independenceVerified:orig.independenceVerified,certified:orig.overfittingCertified};
info.native=stats;
const m=[];for(let i=0;i+hold<n;i+=hold){
 const start=dates[i],end=dates[i+hold],g=Object.values(eq).map(c=>c.get(end)/c.get(start)-1);
 const q=names.map(k=>base.variants[k].days.slice(i,i+hold).reduce((e,r)=>e*(1+r.grossReturnPct/100-costs),1)-1);
 m.push({from:start,to:end,used:m.length<stats.rows,values:[...g,...q]});
}
assert.equal(m.length,stats.rows+stats.censored);assert.equal(orig.invalidIntervals.length,0);
info.intervals=m;
for(const [id,change]of Object.entries({
 missing:a=>a.variants.withCandidateFactor.days.splice(11,1),
 duplicated:a=>a.variants.withoutCandidateFactor.days.push(a.variants.withoutCandidateFactor.days[17]),
 clipped:a=>a.variants.withCandidateFactor.days[0].grossReturnPct=null,
 negativeCost:a=>a.variants.withCandidateFactor.costRatePerRebalance=-.1,
 tailOnly:a=>a.variants.withoutCandidateFactor.days.at(-1).grossReturnPct=null,
 noValues:a=>a.variants.withoutCandidateFactor.days.length=0
})){
 const x=structuredClone(base);change(x);const r=study(x);
 const expected=id==='tailOnly'?32:['noValues','negativeCost'].includes(id)?0:31;
 assert.equal(r.rows,expected);assert.equal(r.completeTrialHistory,id==='tailOnly');assert(!r.independenceVerified&&!r.overfittingCertified);
 if(id!=='tailOnly')assert(r.pbo.status!=='evaluated'&&r.dsr.status!=='evaluated');
 info.controls[id]={n:r.rows,excluded:r.excludedIntervals,firstMissing:r.invalidIntervals[0]||null,invalid:r.invalidIntervals.length,pbo:r.pbo.status,dsr:r.dsr.status,complete:r.completeTrialHistory};
}
const early=structuredClone(business);for(const k of Object.keys(eq))early[k].equityCurve.forEach(p=>p.equity=null);
assert.deepEqual(study(base,early),orig);
info.fixedHorizonIndependentOfLegacy=true;
info.reviewScopes={legacy:base.netGainVsBaseline,fixedRealized:+(fixed.candidate.realizedPnl-fixed.baseline.realizedPnl).toFixed(2),fixedMarkToMarket:+(fixed.candidate.finalEquity-fixed.baseline.finalEquity).toFixed(2),h1FitUsedAllLabelHorizons:true,fullHistoricalTrialInventoryProven:false};
fs.writeFileSync(path.join(O,'alignment.json'),JSON.stringify(info,null,2)+'\n');console.log(info.reviewScopes,orig.rows,orig.dsr.status,orig.pbo.status);
