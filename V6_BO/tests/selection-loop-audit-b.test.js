'use strict';
// Selection-loop audit B: same-fact identity linkage across sector,
// six-pattern, technical-pattern and DTL final-evaluation formation.
const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../analysis');
const {projectSectors}=require('../src/core/decision-sector-context');
const {projectNativeTechnicalPatterns}=require('../src/core/native-technical-pattern-evidence');
const {capturePatternChecks,PATTERNS}=require('../src/core/radar-pattern-execution');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
const {declaredLeaves}=require('../src/core/strategy-registry-coverage');

const now=Date.parse('2026-11-25T10:00:00+08:00');
const sectorRow=(o={})=>({code:'BK0001',name:'半导体',mainInflow:100,source:'eastmoney',
 fundsUnit:'CNY',fundsMethod:'vendor-order-size-estimate',
 retrievedAt:Date.parse('2026-11-25T09:59:00+08:00'),...o});

test('name-only sector withdrawal fences the coded board of the same name',()=>{
 const res=projectSectors({day:'20261125',rows:[sectorRow(),
  {name:'半导体',retracted:true,retrievedAt:Date.parse('2026-11-25T09:59:30+08:00')}]},
  {day:'2026-11-25',now});
 assert.equal(res.rows.length,0);
});

test('same sector code under a different name is an identity conflict, not a relabel',()=>{
 const res=projectSectors({day:'20261125',rows:[sectorRow(),
  sectorRow({name:'芯片概念',mainInflow:200,retrievedAt:Date.parse('2026-11-25T09:59:30+08:00')})]},
  {day:'2026-11-25',now});
 assert.equal(res.rows.length,0);assert.ok(res.rejected>=1);
});

const bars=(n,flags={})=>Array.from({length:n},(_,i)=>{const p=10+i*.05;return{
 date:new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),
 open:p,high:p+.1,low:p-.1,close:p,volume:1000,pct:.5,code:'600001',...flags};});

test('explicit per-bar limited identity wins over today\'s global no-limit hook',t=>{
 A.setNoLimitFn(()=>true);t.after(()=>A.setNoLimitFn(null));
 const stock={code:'600001',name:'测试股份'};
 const explicit=projectNativeTechnicalPatterns({stock,rows:bars(60,{noPriceLimit:false,ipoNoLimit:false})});
 assert.equal(explicit.patterns.find(p=>p.id==='analysis/strong-trend-shape').status,'fail');
 assert.equal(explicit.patterns.find(p=>p.id==='analysis/n-limit-window').status,'fail');
 // Legacy bars without the flags still defer to the hook (unknown, not guessed).
 const legacy=projectNativeTechnicalPatterns({stock,rows:bars(60)});
 assert.equal(legacy.patterns.find(p=>p.id==='analysis/strong-trend-shape').status,'unknown');
});

test('six-pattern capture keeps declared identity and window end',()=>{
 const checks={};capturePatternChecks(checks,{stock:{code:'600001',name:'测试股份'},
  rows:bars(80,{noPriceLimit:false,ipoNoLimit:false})});
 assert.equal(checks.patternChecks.length,PATTERNS.length);
 for(const p of checks.patternChecks){
  const declared=PATTERNS.find(d=>d.id===p.id);
  assert.equal(p.version,declared.version);assert.equal(p.kind,declared.kind);
  assert.ok(['pass','fail','unknown'].includes(p.status));}
});

function history(){return {source:'fixture',asOf:'2026-04-30',stocks:[{symbol:'000001',market:'main',
 volumeUnit:'shares',bars:Array.from({length:65},(_,i)=>{const p=10+i*.03;return{
 date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),open:p,high:p+.2,low:p-.2,
 close:p+.05,volume:100000,amount:1000000};})}]};}

test('future-window caller cell cannot enter finalEvaluation80 as observed',()=>{
 const wired=declaredLeaves().find(l=>l.supportStatus==='wired');
 const cell={declaredKey:wired.declaredKey,environment:'牛',status:'observed',sampleCount:999,
  metric:42,windowStart:'2099-01-01',windowEnd:'2099-12-31',benchmarkId:'fake',
  executionBasis:'fake',dataFingerprint:'not-this-history'};
 const r=runCompleteWorkbench({history:history(),environmentMatrix:{cells:[cell]}});
 const m=r.finalEvaluation80.environmentMatrix80d;
 assert.equal(m.observedCells,0);assert.equal(m.status,'unknown');
 assert.equal(m.rejectedCells.length,1);
 assert.equal(r.finalEvaluation80.historyAsOf,'2026-04-30');
 assert.ok(r.finalEvaluation80.dataFingerprint);
 // A past-window cell is admitted descriptively but stays caller-supplied.
 const past=runCompleteWorkbench({history:history(),environmentMatrix:{cells:[
  {...cell,windowStart:'2026-01-01',windowEnd:'2026-03-01'}]}});
 assert.equal(past.finalEvaluation80.environmentMatrix80d.observedCells,1);
 assert.match(past.finalEvaluation80.environmentMatrix80d.suppliedCellIdentity,/caller-supplied/);
});
