'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {projectRecoveryOrder,projectRecoveryResearchCandidate}=require('../src/core/observed-market-regime');
const {readCloseMarketResearchEvidence}=require('../src/core/factor-daily-research-cycle');

// Boundary controls only. These are not supplied QS definitions or real observations.
const dates=['2026-12-01','2026-12-02','2026-12-03'];
const asOf=Date.parse('2026-12-04T00:00:00+08:00');
const declaration={hypothesis:'观察恢复次序',target:'第三天复核',refutation:'未按顺序恢复',budget:{maxTrials:1}};
const threshold={direction:'at-or-above',value:0.5};
function observations(){
 return dates.map((tradeDate,i)=>{
  const knownAt=Date.parse(tradeDate+'T16:00:00+08:00');
  return {tradeDate,source:'declared-close',snapshotScope:'close',licenseScope:'research',knownAt,
   recordedAt:knownAt+1,receiptHash:String(i+1).repeat(64),universeBasis:'pool-a',
   universeCount:10,advancers:i?8:2,decliners:i?2:8,flat:0,volume:i?120:40,volumeScope:'pool-a',volumeUnit:'shares'};
 });
}
function reader(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-dimension-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return (snapshots,thresholds,decl=declaration,capitalThresholds)=>{
  const filename=path.join(dir,'market.json');
  fs.writeFileSync(filename,JSON.stringify({schemaVersion:1,mode:'v6-dtl-close-market-research-evidence',
   researchOnly:true,canTrade:false,calendar:dates,snapshots,qs:{troughDate:dates[0],
    recoveryThresholds:thresholds,recoveryDeclaration:decl,capitalThresholds}}),{mode:0o600});
  return readCloseMarketResearchEvidence(filename,{asOf});
 };
}
test('30.h observed order binds underlying values and versions, not just the crossing date',()=>{
 const rows=dates.map((date,i)=>({date,knownAt:date,source:'declared-close',version:'v1',value:i?0.8:0.2}));
 const candidate=series=>projectRecoveryResearchCandidate({declaration,recovery:projectRecoveryOrder({
  tradeDates:dates,troughDate:dates[0],asOf:dates[2],dimensions:{breadth:series},thresholds:{breadth:threshold}})});
 const result=candidate(rows);
 assert.equal(result.status,'pending-qs-ruling');assert.equal(result.candidate.validated,false);
 assert.deepEqual(result.candidate.dimensions,['breadth']);
 for(const delta of [{version:'v2'},{source:'other'},{value:0.3}]){
  const changed=rows.map((x,i)=>delta.value&&i?x:{...x,...delta});
  assert.notEqual(candidate(changed).evidenceFingerprint,result.evidenceFingerprint);
 }
 for(const missing of ['source','version']){
  const gap=structuredClone(rows);delete gap[0][missing];
  assert.equal(candidate(gap).candidate,null);
 }
});
test('30.h the private reader consumes breadth and share volume without net flow',t=>{
 const read=reader(t),rows=observations(),thresholds={breadth:threshold,volume:{...threshold,value:100}};
 const out=read(rows,thresholds);
 assert.equal(out.capital.status,'unknown');assert.equal(out.recovery.dimensions.funds.status,'unknown');
 assert.equal(out.recoveryCandidate.status,'pending-qs-ruling');
 assert.deepEqual(out.recoveryCandidate.dimensions,['breadth','volume']);
 assert.equal(out.qsRulingVerified,false);assert.equal(out.canTrade,false);
 const changed=structuredClone(rows);changed[1].receiptHash='b'.repeat(64);
 assert.notEqual(read(changed,thresholds).recoveryCandidate.evidenceFingerprint,out.recoveryCandidate.evidenceFingerprint);
 rows[0].volumeUnit='lots';
 assert.deepEqual(read(rows,thresholds).recoveryCandidate.dimensions,['breadth']);
 for(const dimensions of [['volume'],['funds'],['breadth','funds'],['breadth','breadth'],[]])
  assert.equal(read(rows,thresholds,{...declaration,dimensions}).recoveryCandidate.status,'rejected');
});
test('30.h a complete negative window remains testable, without a positive recovery date',t=>{
 const out=reader(t)(observations(),{breadth:{...threshold,value:0.9}});
 assert.equal(out.recovery.dimensions.breadth.status,'not-recovered-in-window');
 assert.equal(out.recovery.dimensions.breadth.recoveredDate,null);
 assert.equal(out.recoveryCandidate.status,'pending-qs-ruling');
});
test('30.h no candidate from gaps, invalid clock, missing threshold, definition or budget',t=>{
 const read=reader(t),rows=observations(),th={breadth:threshold};
 assert.equal(read(rows,th,null).recoveryCandidate.status,'no-declaration');
 assert.equal(read(rows,{}).recoveryCandidate.status,'rejected');
 for(const extra of [{refutation:''},{budget:{maxTrials:0}},{target:''}])
  assert.equal(read(rows,th,{...declaration,...extra}).recoveryCandidate.status,'rejected');
 for(const bad of [rows.slice(1),[...rows,rows[0]],rows.map(x=>({...x,synthetic:true})),rows.map((x,i)=>i?x:{...x,knownAt:asOf+1})])
  assert.equal(read(bad,th).recoveryCandidate.status,'rejected');
});
test('30.h additional series need original measurements of consistent scope and timely provenance',t=>{
 const read=reader(t);
 for(const dim of ['sector','coreStocks','strategySignals']){
  const rows=observations().map((x,i)=>({...x,recoveryDimensions:{[dim]:{
   source:'daily-measurement',version:'v1',scope:'fixed',unit:'ratio',knownAt:x.knownAt,value:i?0.6:0.1}}}));
  const check=rs=>read(rs,{[dim]:threshold},{...declaration,dimensions:[dim]});
  const r=check(rows);
  assert.equal(r.recoveryCandidate.status,'pending-qs-ruling');
  assert.equal(r.recovery.dimensions[dim].recoveredDate,dates[1]);
  for(const patch of [{unit:'CNY'},{scope:'other'},{source:''},{version:''},{knownAt:asOf+1},
    {tradeDate:dates[2]},{retracted:true},{conflict:true},{value:null}]){
   const bad=structuredClone(rows);Object.assign(bad[0].recoveryDimensions[dim],patch);
   assert.equal(check(bad).recoveryCandidate.status,'rejected');
  }
 }
});
test('30.h late or withdrawn nested data do not borrow an accepted parent timestamp',t=>{
 const read=reader(t);
 const inputs=observations().map(x=>({...x,recoveryDimensions:{sector:{source:'original',version:'v1',
  scope:'fixed',unit:'ratio',knownAt:x.knownAt,value:0.6}}}));
 for(const patch of [{receivedAt:asOf+1},{firstKnownAt:asOf+1},{recordedAt:asOf+1},
    {date:dates[2]},{synthetic:true},{retracted:true}]){
  const rows=structuredClone(inputs);Object.assign(rows[0].recoveryDimensions.sector,patch);
  const result=read(rows,{sector:threshold}).recoveryCandidate;
  assert.equal(result.status,'rejected',Object.keys(patch)[0]);
 }
});
test('30.h supplied capital threshold and amount series remain separate and selectable',t=>{
 const read=reader(t),rows=observations().map(x=>({...x,fundScope:'pool-a',fundNetFlow:3,fundUnit:'CNY'}));
 const selected={...declaration,dimensions:['funds']};
 const out=read(rows,{breadth:threshold},selected,{cumulativeRecoveryThreshold:5});
 assert.equal(out.capital.recoveryDate,dates[2]);
 assert.deepEqual(out.recoveryCandidate.dimensions,['funds']);
 assert.equal(read(rows,{breadth:threshold},selected).recoveryCandidate.status,'rejected');
});
