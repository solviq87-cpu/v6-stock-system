'use strict';
// Historical diagnostics only. No registry, proposal, trial or promotion writes.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const load=require('node:module').createRequire(process.cwd()+'/V6_BO/src/core/index.js');
const E=load('./wb129-research-evidence.cjs');
const L=load('./wb129-learning-ledger.cjs');
const {assessShadowDecay,assessShadowRecovery}=load('./factor-learning-reliability');
const {spearman}=load('./factor-redundancy');
const sha=b=>createHash('sha256').update(b).digest('hex');
const average=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
function compare(days,ids,base,weights){
  const scores=([row],_,w)=>{
    const ic=row[ids.every(id=>w[id]===base[id])?'baseline':'shadow'];
    return Number.isFinite(ic)?{days:1,meanIC:ic}:{days:0,meanIC:null};
  };
  const events=[],byDay=[],prefix=[];
  let cooldown=null;
  for(const row of days){
    prefix.push(row);
    const decay=assessShadowDecay(prefix.slice(-10),ids,base,weights,scores);
    let recovery=null;
    if(cooldown){
      // Do not reuse any observation from the alert window.
      const fresh=prefix.filter(x=>x.day>cooldown);
      recovery=assessShadowRecovery(fresh.slice(-10),ids,base,weights,scores);
      if(recovery.recovered&&!decay.alert){
        assert.ok(fresh.length>=10 && recovery.coverageComplete);
        events.push({day:row.day,type:'recovered-unverified',since:cooldown,recovery});
        cooldown=null;
      }
    }else if(decay.alert){
      cooldown=row.day;
      events.push({day:row.day,type:decay.status,decay});
    }
    byDay.push({...row,decay:decay.status,recovery:recovery?.status??null,cooldown});
  }
  const summary=rows=>({n:rows.length,meanDeltaRankIC:average(rows.map(r=>r.shadow-r.baseline))});
  const eligible=byDay.filter(r=>Number.isFinite(r.shadow)&&Number.isFinite(r.baseline));
  return {mature:days.length,comparable:eligible.length,missing:days.length-eligible.length,
    warnings:events.filter(e=>e.decay).length,daysPaused:byDay.filter(x=>x.cooldown).length,
    lastCooldown:cooldown,byRegime:Object.fromEntries(['down','flat','up','unknown'].map(regime=>
      [regime,summary(eligible.filter(d=>d.regime===regime))])),events,byDay};
}
function run() {
  const bytes=fs.readFileSync(__dirname+'/../../../docs/validation/fayo-c/factors/action-days.json');
  assert.equal(sha(bytes),'6f4442b58ead64fcef61e6a8fe7c85010dfd6982e91692808c4a58c006ee3df4');
  const events=JSON.parse(bytes).days;
  const archive=E.loadEvidenceArchives(process.cwd());
  assert.equal(archive.files.wb122.sha256,'0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6');
  const defs=E.factorFormulaRegistry(archive),frame=E.buildFrozenPanels(archive,defs);
  const all=defs.definitions.map(d=>d.id),daily=E.dailyCrossSectionRankIC(frame,all);
  const fit=E.fitTrainingOnly(daily,all,1,frame.split,archive.files.wb122.sha256);
  const ids=fit.retainedFactorIds,base=Object.fromEntries(ids.map(id=>[id,1]));
  const rows=[];
  for(const p of frame.panels.slice(frame.split,-1)){
    const scores=w=>E.syntheticScores(p.rows,ids,fit.orientation,w);
    const a=scores(base),b=scores(fit.weights);
    assert.deepEqual(a.rows.map(r=>r.symbol),frame.syms);
    assert.deepEqual(b.rows,a.rows);
    const outcomes=a.rows.map(r=>r.labels[1]);
    assert.ok(outcomes.every(Number.isFinite));
    const day=p.targetDates[1];
    assert.ok(p.day<day);
    const action=events.some(([,d])=>d>=p.rows[0].inputFirstDay&&d<=day);
    rows.push({signal:p.day,day,regime:p.regime,action,baseline:spearman(a.scores,outcomes),
      shadow:spearman(b.scores,outcomes)});
  }
  const monitor=xs=>compare(xs,ids,base,fit.weights);
  const raw=monitor(rows);
  assert.deepEqual(monitor(rows.slice(0,50)).byDay,raw.byDay.slice(0,50));
  // Drop whole paired days in sensitivity analysis. Never re-rank a smaller universe.
  const sensitivity=monitor(rows.map(x=>x.action?{...x,shadow:null,baseline:null}:x));
  const ctx=L.loadContext(process.cwd()),q=L.frozenSignalQueue(ctx);
  const view=L.forwardForDay(ctx,q,ctx.lastRealDay);
  const windows={};
  for(const record of view.records)for(const w of record.windows){
    const t=windows[w.tradingDays]??={observed:0,crossAction:0,calendarIncomplete:0};
    if(w.status==='calendar-incomplete'){t.calendarIncomplete++;continue;}
    assert.equal(w.status,'observed');
    assert.equal(ctx.dates.indexOf(w.targetDate)-ctx.dates.indexOf(record.signalDate),w.tradingDays);
    assert.ok(w.targetDate<=ctx.lastRealDay);
    t.observed++;
    if(events.some(([s,d])=>s===record.symbol&&d>record.signalDate&&d<=w.targetDate))t.crossAction++;
  }
  return {ids:['09.p','53.e','STR13','SYS46','C23'],mode:'historical diagnostic only',
    canTrade:false,productionWeightsChanged:false,acceptedModel:false,forwardDaysAdded:0,
    archive:archive.files.wb122,fit:fit.fingerprint,orientation:fit.orientation,weights:fit.weights,
    windows,raw,sensitivity};
}
if(require.main===module)console.log(JSON.stringify(run(),null,2));
module.exports={compare};
