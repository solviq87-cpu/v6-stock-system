'use strict';
// Run from the V6_BO directory of the disposable checkout. No live services.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict'),path=require('node:path');
const req=require('node:module').createRequire(path.resolve('server.js'));
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const input='../docs/validation/fayo-wb122-real-market-input-20261225.json';
const plan=JSON.parse(fs.readFileSync(path.join(__dirname,'plan.json')));
assert.equal(sha(input),plan.wb122);
const T=req('./src/core/total-taskbook-closure-runtime.cjs');
const V=req('./src/core/taskbook-real-verification-runtime.cjs');
const F=req('./src/core/forward-signal-observer.js');
const G=req('./src/core/overnight-gap-risk-evaluation.js');
const data=JSON.parse(fs.readFileSync(input)),{tradeDates:dates,stocks,splitDay:split}=data;
const syms=stocks.map(s=>s.symbol);
const bySym=new Map(stocks.map(s=>[s.symbol,new Map(s.bars.map(b=>[b.date,b]))]));
const L=V.dailyLearning('..',dates,syms,bySym,split,V.factorDefinitions('..').defs.map(d=>d.id));
const B=T.businessLoop('..');
const chain=V.freezeDailyCohorts(dates,syms,bySym,split);
const labels=V.maturedLabelsForDay(dates.length-1,dates,syms,bySym,chain).labels;
const d0=dates.length-61, end=dates.length-1;
const cohort=chain.cohorts.get(d0).cohort;
function observe(i,mutate) {
 const m=V.marketPayload(chain.feed,dates,syms,bySym,i,d0);
 if(mutate)mutate(m);
 const r=F.evaluateForward(cohort,m,{now:m.observedAt});
 assert.equal(r.canTrade,false);assert.equal(r.prospectiveCertified,false);
 return r.records[0].windows.find(w=>w.tradingDays===60);
}
const controls={
 symbol:syms[0],day:dates[d0],base:cohort.signals[0].baselineClose,final:bySym.get(syms[0]).get(dates[end]).close,
 h59:observe(end-1),h60:observe(end),
 missing:observe(end,m=>m.stocks[0].bars.pop()),
 halt:observe(end,m=>m.stocks[0].bars.at(-1).suspended=true),
 action:observe(end,m=>m.stocks[0].corporateActions.push(dates[end-3])),
 flat:observe(end,m=>m.stocks[0].bars.at(-1).close=cohort.signals[0].baselineClose)
};
assert.deepEqual(['h59','h60','missing','halt','action','flat'].map(k=>controls[k].status),['pending','observed','missing-or-suspended','missing-or-suspended','corporate-action-unresolved','observed']);
assert.equal(controls.flat.priceReturnPct,0);
assert.ok(controls.h60.priceReturnPct!=null && Math.abs(controls.h60.priceReturnPct - (controls.final/controls.base-1)*100)<1e-8);
const panelTime=[];
const sampleDay=dates[end-1],stock=bySym.get(syms[0]),row=stock.get(sampleDay);
for(const change of [{},{observedAt:dates[end]+'T15:00:00+08:00'},{knownAt:null},{closed:false},{corporateAction:true},{priceBasis:'qfq'},{halt:true}]) {
 stock.set(sampleDay,{...row,...change});
 const panel=V.factorPanel(bySym,dates,[syms[0]],end-1);
 const freeze=V.freezeDailyCohorts(dates,[syms[0]],bySym,dates.length-1);
 panelTime.push({symbol:syms[0],signalDay:sampleDay,change,cohort:freeze.cohorts.has(end-1),factor:panel.rows[0].values?.qlib_cord20??null});
}
stock.set(sampleDay,row);
const gap=[];
const base={code:'605179',tradeDate:'2026-12-14',prevClose:26.08,phase:'pre-close',asOf:Date.parse('2026-12-14T15:00:00+08:00')};
base.knownAt=base.asOf;
const next=Date.parse('2026-12-15T09:25:15+08:00');
for(const change of [{},{openGapPct:(24.51/26.08-1)*100,openGapUnit:'percent',openPrice:24.51},{phase:'auction-0925',tradeDate:'2026-12-15',asOf:next,knownAt:next,openGapPct:-6.019939,openGapUnit:'percent'}]) {
 const r=G.evaluateOvernightGapRisk({...base,...change});
 gap.push({change,status:r.status,level:r.level,reason:r.reason??r.reasons,gate:G.gateOpportunity(92,r)});
 assert.notEqual(r.status,'evaluated');
}
const days=L.dailyReport.map(r=>({
 day:r.day,prior:r.version.previousVersionId,version:r.version.versionId,approved:r.version.approval.approvedByOwner,
 first:r.preRegistration?.frozenAt,verified:r.preRegistration?.verified,prospective:r.preRegistration?.prospectiveCertified,
 count:r.newSamples,changes:r.patternChanges,states:r.candidateStates,ic:r.factorEffect.map(x=>[x.id,x.pairedSamples,x.ic,x.status]),drift:r.returnDrift,
 budget:r.budgetSnapshot,trial:r.shadowTrial.inspectedTrial
}));
const hashes=Object.fromEntries(['src/core/total-taskbook-closure-runtime.cjs','src/core/taskbook-real-verification-runtime.cjs','src/core/forward-signal-observer.js','src/core/overnight-gap-risk-evaluation.js'].map(f=>[f,sha(f)]));
const business=Object.fromEntries(['candidate','baseline'].map(k=>[k,Object.fromEntries(Object.entries(B[k]).filter(([name])=>!['constraintChecks','ledgerFillsSample','reviews'].includes(name)))]));
const registration=L.preRegistrationProtocol;
const gate={formalWeightsChanged:L.productionWeightsChanged,approvedPromotions:L.approvedPromotions,chainIntact:L.versionChainIntact,rollback:L.recoveryDrill,shadowTrialDays:L.shadowTrialDays,budget:L.budget};
assert.equal(gate.approvedPromotions,0); assert.equal(gate.formalWeightsChanged,false);
const dup=labels.filter(x=>x.symbol===syms[0]&&[1,5,20].includes(x.horizon));
fs.writeFileSync(process.argv[2],JSON.stringify({node:process.version,hashes,days,controls,panelTime,gap,dup,gate,registration,business}));
