'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {seedPickLinkage}=require('./helpers/pick-linkage-fixture');
const {readPickReviewResearch,dailyReview}=require('../src/core/daily-pick-review');
const {frozenPickStrategyEvaluation}=require('../src/core/strategy-health-monitor');
const S=require('../src/core/research-workspace-store');
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-l32-link-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return {dir,...seedPickLinkage(dir)};}
const first=r=>r.strategyEvaluation.groups.find(g=>g.strategy==='volume'&&g.horizon===1);
test('L32 original multi-day outcomes reach strategy evaluation with losses and missing frozen samples retained',t=>{
 const f=fixture(t),r=readPickReviewResearch(f.cfg),e=r.strategyEvaluation,g=first(r);
 assert.equal(e.mode,'original-frozen-strategy-evidence-v1');assert.equal(e.summary.expectedDays,25);assert.equal(e.summary.noFreezeDays,22);assert.equal(e.readWindow.readWindowSessions,40);assert.equal(e.readWindow.calendarShortfallSessions,15);
 assert.equal(e.summary.selected,3);assert.equal(g.expectedSamples,3);assert.equal(g.observed,2);assert.equal(g.up,1);assert.equal(g.down,1);assert.equal(g.unknown,1);
 assert.equal(g.completeDays,2);assert.equal(g.incompleteDays,1);assert.ok(Math.abs(g.meanCompleteDayGrossPct)<1e-8);assert.equal(g.coverage,2/3);
 assert.equal(e.changesWeights,false);assert.equal(e.canTrade,false);assert.equal(g.netStrategyReturnPct,null);assert.equal(g.independentEffect,null);
 assert.equal(e.summary.manualSettled,0);assert.equal(e.summary.executionUnknown,3);assert.deepEqual(e.groups.map(g=>g.horizon).sort((a,b)=>a-b),[1,3,5,10,20]);
});
test('L32 original source corrections invalidate current evaluation without rewriting its archived outcomes or historical cutoff',t=>{
 const f=fixture(t),old=readPickReviewResearch(f.cfg),before=S.readEvents(path.join(f.cfg.root,f.selectionDays[0]));
 const changed=structuredClone(f.bars);changed[0].close=12;f.append(changed,f.after+2000);
 const current=readPickReviewResearch({...f.cfg,now:f.after+3000});assert.equal(first(current).observed,1);assert.equal(first(current).unknown,2);
 assert.ok(first(current).references.some(r=>r.status==='conflict'));assert.notEqual(current.strategyEvaluation.evidenceFingerprint,old.strategyEvaluation.evidenceFingerprint);
 assert.equal(readPickReviewResearch(f.cfg).strategyEvaluation.evidenceFingerprint,old.strategyEvaluation.evidenceFingerprint);
 assert.deepEqual(S.readEvents(path.join(f.cfg.root,f.selectionDays[0])),before);
});
test('L32 revoked source and unavailable daily journal retain unknown coverage instead of a successful-only cohort',t=>{
 const f=fixture(t);f.append(f.bars,f.after+2000,{status:'withdrawn'});
 const r=readPickReviewResearch({...f.cfg,now:f.after+3000});assert.equal(first(r).observed,0);assert.equal(first(r).unknown,3);assert.equal(first(r).meanCompleteDayGrossPct,null);
 const dir=path.join(f.cfg.root,f.selectionDays[0]),file=fs.readdirSync(dir).find(n=>n.endsWith('.json'));assert.ok(file);fs.writeFileSync(path.join(dir,file),'{}');
 const bad=readPickReviewResearch({...f.cfg,now:f.after+3000});assert.equal(bad.strategyEvaluation.summary.unavailableDays,1);assert.equal(bad.strategyEvaluation.status,'partial');
});
test('L32 an explicit source withdrawal with no replacement bars cannot leave old positive windows current',t=>{
 const f=fixture(t),prior=readPickReviewResearch(f.cfg);f.append([],f.after+2000,{status:'withdrawn'});
 const current=readPickReviewResearch({...f.cfg,now:f.after+3000});assert.equal(first(current).observed,0);assert.equal(first(current).unknown,3);
 assert.equal(readPickReviewResearch(f.cfg).strategyEvaluation.evidenceFingerprint,prior.strategyEvaluation.evidenceFingerprint);
});
test('L32 identical names with different original rule versions or protocol phases cannot pool strategy evidence',t=>{
 const f=fixture(t),a=dailyReview({...f.cfg,day:f.selectionDays[0]}),b=dailyReview({...f.cfg,day:f.selectionDays[1]}),spec={test:'isolated protocol'};
 a.rows[0].protocol={fingerprint:S.digest(spec),phase:'training',spec};b.rows[0].protocol={fingerprint:S.digest(spec),phase:'holdout',spec};
 let e=frozenPickStrategyEvaluation([a,b],{asOf:f.cfg.now,expectedDays:[a.day,b.day]});assert.equal(e.groups.filter(g=>g.horizon===1).length,2);
 delete a.rows[0].protocol;delete b.rows[0].protocol;b.rows[0].ruleFingerprint='d'.repeat(64);
 e=frozenPickStrategyEvaluation([a,b],{asOf:f.cfg.now,expectedDays:[a.day,b.day]});assert.equal(e.groups.filter(g=>g.horizon===1).length,2);
 b.rows[0].ruleFingerprint=null;e=frozenPickStrategyEvaluation([b],{asOf:f.cfg.now,expectedDays:[b.day]});assert.equal(e.status,'partial');assert.equal(e.summary.missingIdentity,1);assert.equal(e.groups[0].observed,0);
});
test('L32 duplicate frozen evidence is quarantined and incomplete days do not enter complete-day means',t=>{
 const f=fixture(t),a=dailyReview({...f.cfg,day:f.selectionDays[0]});a.rows.push(structuredClone(a.rows[0]));a.rows[1].windows[0].changePct=99;
 const e=frozenPickStrategyEvaluation([a],{asOf:f.cfg.now,expectedDays:[a.day]});const g=e.groups.find(g=>g.horizon===1);
 assert.equal(e.summary.selected,1);assert.equal(e.summary.duplicateRows,1);assert.equal(g.observed,0);assert.equal(g.unknown,1);assert.equal(g.meanCompleteDayGrossPct,null);assert.equal(g.references[0].status,'conflict');
});
test('L32 within-budget original cohorts above ten thousand references retain a complete stable fingerprint',()=>{
 const day='2026-11-02',rows=Array.from({length:501},(_,i)=>({role:'selected',code:String(600000+i),freezeHash:S.digest(['freeze',i]),decisionId:S.digest(['decision',i]),
  ruleFingerprint:'b'.repeat(64),rule:'original',source:'tencent',priceBasis:'unadjusted',strategies:['a','b','c','d'].map(id=>({id})),
  windows:[1,3,5,10,20].map(days=>({days,status:'observed',changePct:i%2?-1:1,archiveHash:S.digest(['source',i]),receivedAt:1}))}));
 const cfg={asOf:Date.now(),expectedDays:[day]},r=frozenPickStrategyEvaluation([{day,rows,status:'selected'}],cfg);
 assert.equal(r.referenceCount,10020);assert.equal(r.summary.selected,501);assert.equal(r.groups.length,20);assert.equal(r.truncatedGroups,0);
 const reversed=frozenPickStrategyEvaluation([{day,rows:[...rows].reverse(),status:'selected'}],cfg);assert.equal(reversed.evidenceFingerprint,r.evidenceFingerprint);
 rows[0].windows[0].changePct=-2;assert.notEqual(frozenPickStrategyEvaluation([{day,rows,status:'selected'}],cfg).evidenceFingerprint,r.evidenceFingerprint);
 for(const row of rows)row.ruleFingerprint=S.digest(row.code);
 const bounded=frozenPickStrategyEvaluation([{day,rows,status:'selected'}],cfg);assert.equal(bounded.groups.length,200);assert.equal(bounded.totalGroups,10020);assert.equal(bounded.truncatedGroups,9820);assert.equal(bounded.status,'partial');assert.equal(bounded.referenceCount,10020);
});
test('L32 real worker and private HTTP expose original evaluation, preserve journals, and reject invalid pagination and viewer access',{timeout:45000},async t=>{
 const f=fixture(t),{createFixture}=require('./helpers/v6-studio-fixture');
 const env={V6_DAILY_PICK_DIR:f.cfg.root,V6_RESEARCH_WORKSPACE_DIR:f.cfg.workspaceRoot,V6_RESEARCH_CALENDAR_FILE:f.cfg.calendarFile};
 const prior=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));let server;
 try{Object.assign(process.env,env);server=await createFixture({count:0,clockFile:f.clockFile});}
 finally{for(const k of Object.keys(env))if(prior[k]===undefined)delete process.env[k];else process.env[k]=prior[k];}
 t.after(()=>server.close());const url='/api/decision-center/pick-review?day='+f.day,before=S.readEvents(f.cfg.workspaceRoot);
 const a=await server.request(url);assert.equal(a.status,200);assert.equal(a.body.ok,true,JSON.stringify(a.body));assert.match(a.headers['cache-control'],/private.*no-store/);
 assert.equal(first(a.body.result).expectedSamples,3);assert.equal(first(a.body.result).down,1);assert.equal(a.body.result.strategyEvaluation.changesWeights,false);
 const b=await server.request(url);assert.equal(b.body.result.strategyEvaluation.evidenceFingerprint,a.body.result.strategyEvaluation.evidenceFingerprint);
 assert.equal(a.body.result.reviewHistory.rows.length,1);const cutoff=a.body.result.reviewHistory.rows[0].recordedAt;
 const historical=await server.request(url+'&asOf='+cutoff);assert.equal(historical.body.ok,true);assert.equal(historical.body.result.asOf,cutoff);
 assert.equal((await server.request(url+'&asOf='+(f.cfg.now+1))).body.ok,false);
 assert.deepEqual(S.readEvents(f.cfg.workspaceRoot),before);
 for(const q of ['&caseLimit=101','&caseOffset=-1'])assert.equal((await server.request(url+q)).body.ok,false);
 for(const token of ['',server.viewerToken])assert.equal((await server.request(url,'GET',null,token)).body.result,undefined);
});

test('complete sessions keep loss, gain and missing days separate in the original strategy distribution',t=>{
 const f=fixture(t),group=first(readPickReviewResearch(f.cfg)),d=group.completeDayDistribution;
 assert.equal(d.n,2);assert.equal(group.incompleteDays,1);
 for(const [key,expected] of Object.entries({minPct:-10,medianPct:0,maxPct:10,returnIqrPctPoints:10,returnPopulationSdPctPoints:10}))
  assert.ok(Math.abs(d[key]-expected)<1e-8,key);
 const corrected=structuredClone(f.bars);corrected[0].close=10;
 f.append(corrected,f.after+2000);
 const revised=first(readPickReviewResearch({...f.cfg,now:f.after+3000})).completeDayDistribution;
 assert.equal(revised.n,1);assert.equal(revised.returnIqrPctPoints,null);
 assert.deepEqual(first(readPickReviewResearch(f.cfg)).completeDayDistribution,d);
});
test('central strategy groups reject premature, altered and unbound observations, even with observed status',t=>{
 const f=fixture(t),review=dailyReview({...f.cfg,day:f.selectionDays[0]});
 const check=r=>frozenPickStrategyEvaluation([r],{asOf:f.cfg.now,expectedDays:[r.day]}).groups.find(g=>g.horizon===1);
 assert.equal(check(review).observed,1);
 for(const patch of [{changePct:19},{receivedAt:f.cfg.now+1},{target:review.day},{archiveHash:null},{source:'other'},{status:'pending-close'}]){
  const changed=structuredClone(review);Object.assign(changed.rows[0].windows[0],patch);
  const g=check(changed);
  assert.equal(g.observed,0);assert.equal(g.pending,0);assert.equal(g.unknown,1);assert.equal(g.completeDayDistribution,null);
 }
 const bad=structuredClone(review);
 delete bad.rows[0].windows.find(w=>w.days===3).windowEvidenceDates[1];
 assert.equal(frozenPickStrategyEvaluation([bad],{asOf:f.cfg.now,expectedDays:[bad.day]}).groups.find(g=>g.horizon===3).observed,0);
});

test('the chart uses whole frozen days, never the reference preview or an incomplete daily mean',async t=>{
 const {readDaySeries}=await import('../public/nova/review-day-series.mjs');
 const f=fixture(t),r=readPickReviewResearch(f.cfg),e=r.strategyEvaluation,g=first(r);
 const chart=readDaySeries({...g,references:[]},e);
 assert.ok(chart);
 assert.deepEqual(chart.rows.map(d=>d.meanGrossPct===null?null:Math.round(d.meanGrossPct)).sort(),[-10,10,null]);
 assert.equal(chart.rows.find(d=>d.meanGrossPct===null).unknown,1);
 assert.ok(Math.abs(chart.scale-10)<1e-8);
 for(const change of [
  x=>x.daySeries.reverse(),x=>x.daySeries[0].expected++,x=>x.meanCompleteDayGrossPct++,
  x=>x.daySeries.find(d=>d.unknown).meanGrossPct=0,x=>x.completeDayDistribution.maxPct++,
  x=>x.daySeries[0].day='2026-02-30',x=>x.versionVerified=false,x=>x.daySeries[1]=x.daySeries[0],
  x=>x.daySeries[0].pending++,x=>x.daySeries[0].observed=Infinity,x=>x.priceBasis='qfq',
 ]){
  const edited=structuredClone(g);change(edited);assert.equal(readDaySeries(edited,e),null);
 }
 assert.equal(readDaySeries(g,{...e,sourceStatus:'unavailable'}),null);
 assert.equal(readDaySeries(g,{...e,asOf:1}),null);
 assert.equal(readDaySeries(g,{...e,canTrade:true}),null);
 const corrected=structuredClone(f.bars);corrected[0].close=10;
 f.append(corrected,f.after+2000);
 const revised=readPickReviewResearch({...f.cfg,now:f.after+3000});
 const recheck=readDaySeries(first(revised),revised.strategyEvaluation);
 assert.equal(recheck.rows.filter(d=>d.meanGrossPct===null).length,2);
 assert.deepEqual(first(readPickReviewResearch(f.cfg)).daySeries,g.daySeries);
});
