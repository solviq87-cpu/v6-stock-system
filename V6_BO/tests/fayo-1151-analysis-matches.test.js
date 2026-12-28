'use strict';
// #168 SYS42. Only generated workspace receipts, no live inputs or actions.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {fixture,native,dates}=require('./helpers/research-workspace-fixtures');
const {buildWorkspaceDecision}=require('../src/core/research-workspace-decision');
const {compileObservation}=require('../src/strategy/research36-observation');
const {readStrategyMatches}=require('../src/core/strategy-match-history');
const {buildEvaluationProtocol}=require('../src/core/research-evaluation-protocol');
const {analysisReceipt}=require('../src/core/strategy-analysis-receipt');
const S=require('../src/core/research-workspace-store');
const sys=(d,id)=>d.systems.find(s=>s.id===id);
const cond=(d,id)=>d.conditions.find(c=>c.system===id);
const proof=(d,id)=>d.evidence.find(n=>n.id===cond(d,id).evidenceIds[0]);
function seed(){
 const f=fixture(),input=native();
 input.fourteenEvidence={symbol:f.stock.symbol,date:f.stock.bars.at(-1).date,knownAt:f.asOf,source:'isolated-confirmation',
  stock:{floatCap:7000000000,limitUpCount:1,breakCount:0,sealAmount:1000,amount:2000},
  sector:{name:'示例',ztCount:4,pct:8},profitRatio:60};
 // One failed component does not necessarily negate the original verdict.
 input.gptEvidence.scores.trendScore=0;
 f.research36=compileObservation(f,{tradingDates:dates,config:{}}).result;
 const run=buildWorkspaceDecision(f,input);
 assert.deepEqual(run.systems.filter(s=>s.verdict==='pass').map(s=>s.id),['fourteen','gpt','python']);
 assert.equal(sys(run,'fourteen').missing.length,5);
 assert.equal(sys(run,'gpt').opposition.length,1);
 return run;
}
function reader(t){
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'original-workspace-matches-'));
 t.after(()=>fs.rmSync(parent,{recursive:true,force:true}));
 const roots={historyRoot:path.join(parent,'history'),dailyRoot:path.join(parent,'daily'),
  signalRoot:path.join(parent,'signals'),displayFile:path.join(parent,'display.json')};
 let index=0;
 return (d,ids,tag)=>{
  const workspaceRoot=path.join(parent,String(++index)),now=d.asOf+1250;
  const saved=S.appendEvent(workspaceRoot,'analysis',d,{now,requestId:'read_back'});
  const result=readStrategyMatches({...roots,workspaceRoot,tradeDate:d.tradeDate,now:now+1,limit:100});
  const signals=result.items.flatMap(r=>r.signals);
  assert.deepEqual(signals.map(h=>h.strategyId).sort(),ids.slice().sort(),tag);
  for(const s of signals){
   assert.equal(s.reference,saved.hash);assert.equal(s.at,d.asOf);assert.equal(s.basisDay,d.tradeDate);
   if(s.kind==='analysis'){
    assert.equal(s.version,sys(d,s.strategyId).version);
    assert.deepEqual(s.conditions.map(c=>c.id),d.conditions.filter(c=>c.system===s.strategyId&&c.status==='pass').map(c=>c.id));
   }
  }
  assert.equal(S.readEvents(workspaceRoot)[0].hash,saved.hash);
 };
}
const ids=['fourteen','gpt','python','ma_trend'];
test('SYS42 partial fourteen, aggregated GPT and three original Python rounds survive an independent later journal write',t=>{
 const read=reader(t),d=seed();
 d.evaluationProtocol=buildEvaluationProtocol(d,{recordedAt:d.asOf+1250});
 assert.ok(d.evaluationProtocol);
 read(d,ids,'unmodified');
 delete d.evaluationProtocol;
 const original=sys(d,'gpt'),old='gpt/1212121212121212';
 original.version=old;
 for(const c of d.conditions.filter(c=>c.system==='gpt'))c.version=old;
 read(d,ids,'coherent earlier edition');
 const withoutInput=buildWorkspaceDecision(fixture());
 read(withoutInput,[],'no native evidence');
 const later=seed();later.nativeInputs.gpt.scores.sourceReceipt={quality:{firstKnownAt:d.asOf}};
 later.nativeInputs.python.rounds[0].decisionAt=d.asOf;
 read(later,ids,'exact cutoffs');
});
test('SYS42 a local authority, timestamp, identity or proof contradiction removes only its own hits',t=>{
 const read=reader(t),base=seed(),future=base.asOf+1;
 for(const [id,changes] of Object.entries({
  python:{
   renamed:d=>sys(d,'python').id='unregistered',
   duplicate:d=>d.systems.push(structuredClone(sys(d,'python'))),
   support:d=>sys(d,'python').support=[],
   version:d=>sys(d,'python').version='python/1111111111111111',
   stale:d=>sys(d,'python').feed={quality:{expired:true}},
   source:d=>d.nativeInputs.python.provenance='python-runtime:another-source',
   summary:d=>d.decisionAssessment.systems.find(s=>s.system==='python').verdict='fail',
   protocol:d=>{d.evaluationProtocol=buildEvaluationProtocol(d,{recordedAt:d.asOf+1250});
    d.evaluationProtocol.scope.systems.find(s=>s.id==='python').version='foreign';},
   flag:d=>d.nativeInputs.python.sourceReceipt={quality:{revoked:true}},
   missing:d=>delete d.nativeInputs.python,
   recovered:d=>d.nativeInputs.python.rounds[1].sourceReceipt={quality:{readOnlyBackup:true}},
   context:d=>d.nativeInputs.python.rounds[1].feed={quality:{quoteWithdrawnAt:d.asOf}},
   boundary:d=>d.nativeInputs.python.rounds[1].firstKnownAt=future,
   digest:d=>proof(d,'python').source='another',
   round:d=>d.nativeInputs.python.rounds[2].verdict='fail',
   invisible:d=>d.nativeInputs.python.rounds[0].decisionAt=future,
   clock:d=>d.nativeInputs.python.rounds[0].feed={quality:{publishedAt:future}},
   reason:d=>d.nativeInputs.python.rounds[1].reason='未记录的判断',
   node:d=>proof(d,'python').sourceTimestamp=future,
   unbound:d=>cond(d,'python').evidenceIds=[proof(d,'gpt').id],
   altered:d=>cond(d,'python').value='fail',
   revoked:d=>cond(d,'python').revoked=true,
  },
  gpt:{
   quality:d=>d.nativeInputs.gpt.quality={withdrawn:true},
   market:d=>d.nativeInputs.gpt.market.riskScore=101,
   score:d=>d.nativeInputs.gpt.scores.trendScore=100,
   deadline:d=>d.nativeInputs.gpt.scores.firstKnownAt=future,
   unavailable:d=>delete d.nativeInputs.gpt.market,
   sourceClock:d=>d.nativeInputs.gpt.market.feed={quality:{capturedAt:future}},
   evidence:d=>proof(d,'gpt').availableAt=future,
   copied:d=>sys(d,'gpt').opposition[0].value=100,
   decision:d=>sys(d,'gpt').known--,
   provider:d=>d.nativeInputs.gpt.source='other-source',
  },
  fourteen:{
   cancelled:d=>d.nativeInputs.fourteen.stock.withdrawn=true,
   excluded:d=>d.nativeInputs.fourteen.stock.limitUpCount=5,
   contingent:d=>sys(d,'fourteen').missing.pop(),
   mark:d=>sys(d,'fourteen').coverageOnly=true
  },
  ma_trend:{
   receipt:d=>d.research36.receiptHash='c'.repeat(64),
   withdrawn:d=>d.research36.withdrawn=true
  }
 })){
  for(const [key,mutate] of Object.entries(changes)){
   // Serialize before mutating. Evidence in a ledger is independent of its
   // duplicates in the strategy summary, even when they shared an input.
   const d=JSON.parse(JSON.stringify(base));mutate(d);
   read(d,ids.filter(x=>x!==id),id+'/'+key);
  }
 }
});
test('SYS42 a contradiction in the common dated stock record cannot authorize a system or a rule',t=>{
 const read=reader(t),base=seed();
 for(const [key,patch] of Object.entries({
  provider:d=>d.provider='eastmoney',basis:d=>d.priceBasis='qfq',authority:d=>d.productionWeightsChanged=true,
  owner:d=>d.symbol='600009',date:d=>d.tradeDate=d.bars.at(-2).date,
  superseded:d=>d.feed={quality:{superseded:true}},late:d=>d.sourceReceipt={quality:{publishedAt:d.asOf+1}},
  removed:d=>d.bars.at(-1).revoked=true,close:d=>d.bars.at(-1).close+=.01,
  retroactive:d=>d.bars.at(-1).publishedAt=d.asOf+1,
  priorInvalid:d=>d.bars.at(-2).sourceReceipt={quality:{publishedAt:d.asOf+1}},
  // Already-incompatible reports stay quarantined by classifyAnalysisReads.
  malformed:d=>cond(d,'python').status='withdrawn',
  incompatible:d=>sys(d,'python').version=3,
  schema:d=>d.schemaVersion=9,
  hash:d=>d.observationHash='0'.repeat(64)
 })){
  const d=structuredClone(base);patch(d);read(d,[],key);
 }
});
test('SYS42 an originally unknown bazi or fourteen summary never becomes a pass by changing a verdict',()=>{
 const d=buildWorkspaceDecision(fixture(),native());
 for(const id of ['fourteen','bazi']){
  const original=sys(d,id);assert.equal(original.verdict,'unknown');original.verdict='pass';
  d.decisionAssessment.systems.find(v=>v.system===id).verdict='pass';
  d.decisionAssessment.support.push(id);
  assert.equal(analysisReceipt(d)(original),null);
 }
});
