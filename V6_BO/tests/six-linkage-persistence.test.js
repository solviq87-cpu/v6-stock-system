'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scanUniverse}=require('../src/strategy/universe-scanner');
const {freezeSignals,evaluateForwardOutcomes}=require('../src/strategy/signal-outcome-journal');
const {createSixLinkageRunner}=require('../src/core/six-linkage-research-runner');
const {main}=require('../scripts/run-six-linkages');
const asOf=d=>Date.parse(d+'T07:15:00Z');
function bars(last='2026-02-04',n=35){
 const end=Date.parse(last+'T00:00:00Z');
 const a=Array.from({length:n},(_,i)=>({date:new Date(end-(n-1-i)*86400000).toISOString().slice(0,10),
  open:10,close:10,low:9.8,high:10.2,volume:1000000,amount:120000000}));
 a.splice(-3,3,
  {...a.at(-3),open:9.8,close:10.1,low:9.7,high:10.15},
  {...a.at(-2),open:9.95,close:10.3,low:9.8,high:10.35},
  {...a.at(-1),open:10.1,close:10.5,low:9.9,high:10.55});
 return a;
}
const calendarByExchange={SSE:{schemaVersion:1,exchange:'SSE',source:'synthetic-test',from:'2026-02-04',to:'2026-02-06',
 sessions:['2026-02-04','2026-02-05','2026-02-06'].map(date=>({date,open:true}))}};
function snapshot(date='2026-02-04',list=bars(date)){
 return {calendarByExchange,asOfMs:asOf(date),stocks:[{symbol:'600001',name:'测试股',feed:{source:'imported',timestamp:asOf(date)},
   bars:list,market:'main',tradable:true}],market:{}};
}
test('signal journal freezes actual observed signal and never records duplicate same-date events',()=>{
 const input=snapshot();
 const scan=scanUniverse({stocks:input.stocks,now:input.asOfMs});
 const frozen=freezeSignals({items:scan.items,stocks:input.stocks,now:input.asOfMs});
 assert.equal(frozen.added.length,1);
 assert.equal(frozen.added[0].code,'600001');
 assert.equal(frozen.added[0].date,'2026-02-04');
 assert.ok(frozen.added[0].names.includes('red_three_soldiers'));
 assert.equal(frozen.added[0].researchOnly,true);
 assert.equal(frozen.added[0].scoreBonus,0);
 assert.equal(frozen.added[0].strategyVersion,scan.items[0].strategy.version??'v6-research-only');
 assert.deepEqual(frozen.added[0].strategyEvidence,{version:scan.items[0].strategy.version,configHash:scan.items[0].strategy.configHash});
 assert.equal(frozen.added[0].strategyEvidenceStatus,'producer-config-bound');
 assert.match(frozen.added[0].signalFingerprint,/^[a-f0-9]{64}$/);
 assert.equal(JSON.stringify(frozen).includes('shares'),false);
 const repeat=freezeSignals({items:scan.items,stocks:input.stocks,now:input.asOfMs,journal:frozen.journal});
 assert.equal(repeat.added.length,0);
});
test('future price cannot leak into a point-in-time forward label before its observation date',()=>{
 const input=snapshot();
 const scan=scanUniverse({stocks:input.stocks,now:input.asOfMs});
 const frozen=freezeSignals({items:scan.items,stocks:input.stocks,now:input.asOfMs});
 const later=[...input.stocks[0].bars];
 for(let i=1;i<=16;i++){
  const d=new Date(Date.parse('2026-02-04T00:00:00Z')+i*86400000).toISOString().slice(0,10);
  later.push({date:d,open:10.5,close:10.5+i*.1,low:10.3,high:10.7+i*.1,volume:1000000,amount:100000000});
 }
 const future={symbol:'600001',bars:later};
 const calendarByExchange={SSE:{schemaVersion:1,exchange:'SSE',source:'synthetic-weekday-test-only',from:later[0].date,to:later.at(-1).date,sessions:later.map(b=>({date:b.date,open:![0,6].includes(new Date(b.date+'T00:00:00Z').getUTCDay())}))}};
 const start=evaluateForwardOutcomes({journal:frozen.journal,stocks:[future],calendarByExchange,now:input.asOfMs});
 assert.equal(start.outcomes.length,0,'cannot record outcomes not yet known');
 const tomorrow=evaluateForwardOutcomes({journal:frozen.journal,stocks:[future],calendarByExchange,now:asOf('2026-02-05')});
 assert.deepEqual(tomorrow.outcomes.map(x=>x.horizon),[1]);
 const complete=evaluateForwardOutcomes({journal:frozen.journal,stocks:[future],calendarByExchange,now:asOf('2026-02-18')});
 assert.deepEqual(complete.outcomes.map(x=>x.horizon),[1,3,5,10]);
 assert.ok(complete.metrics[10].averageReturnPct>0);
 assert.equal(complete.outcomes.find(x=>x.horizon===3).exitDate,'2026-02-09');
 assert.equal(complete.outcomes.find(x=>x.horizon===10).exitDate,'2026-02-18');
 assert.equal(complete.horizonBasis,'exchange-trading-sessions');
 assert.equal(complete.metrics[1].evaluated,1);
 assert.equal(complete.outcomes[0].evidence,'historical-close, pre-cost');
});
test('runtime research state survives restart, rejects corruption and rejects backward snapshot',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-six-links-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const runner=createSixLinkageRunner({outputDir:dir}),input=snapshot();
 const first=runner.runOnce(input);
 assert.equal(first.scanTotal,1);
 assert.equal(first.newSignals,1);
 assert.equal(first.canTrade,false);
 assert.equal(first.canNotify,false);
 assert.equal(first.observations,1);
 const persisted=createSixLinkageRunner({outputDir:dir}).read(),observed=persisted.lifecycle.find(x=>x.symbol==='600001');
 assert.equal(persisted.journal.length,1);assert.ok(observed);
 assert.deepEqual(persisted.journal[0].strategyEvidence,observed.strategyEvidence);
 const frozenBytes=JSON.stringify(persisted.journal);
 const second=createSixLinkageRunner({outputDir:dir}).runOnce(input);
 assert.equal(second.newSignals,0,'replaying a snapshot must not create a second event');
 assert.equal(second.recordedSignals,1);
 assert.equal(JSON.stringify(createSixLinkageRunner({outputDir:dir}).read().journal),frozenBytes);
 assert.throws(()=>runner.runOnce({...input,asOfMs:input.asOfMs-86400000}),/倒序/);
 const file=runner.stateFile;
 const tampered=fs.readFileSync(file,'utf8').replace('"revision":2','"revision":999');
 fs.writeFileSync(file,tampered);
 assert.throws(()=>runner.runOnce(input),/校验失败/);
});
test('command-line entry saves research output without private portfolio, and invalid input does not create a report',t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'v6-six-cli-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const inputPath=path.join(folder,'snapshot.json'),dir=path.join(folder,'out');
 fs.writeFileSync(inputPath,JSON.stringify(snapshot()));
 const reply=main([inputPath,dir]);
 assert.equal(reply.newSignals,1);
 assert.equal(reply.canTrade,false);
 assert.equal(reply.canNotify,false);
 const saved=fs.readFileSync(path.join(dir,'six-linkages-state.json'),'utf8');
 assert.ok(!saved.includes('"holdings"'));
 assert.throws(()=>main(['relative/file.json',dir]),/用法/);
 const invalidPath=path.join(folder,'broken.json');fs.writeFileSync(invalidPath,'{}');
 assert.throws(()=>main([invalidPath,dir]),/研究快照/);
});
test('research pipeline cannot introduce scores or push endpoints via the journal interface',()=>{
 const moduleText=fs.readFileSync(require.resolve('../src/strategy/signal-outcome-journal'),'utf8');
 assert.ok(!moduleText.includes('pushAll('));
 assert.ok(!moduleText.includes('sendOrder('));
 const script=fs.readFileSync(require.resolve('../scripts/run-six-linkages'),'utf8');
 assert.match(script,/离线研究文件已写入/);
});

test('original frozen calendar retains a missing target rather than using a later bar',()=>{
 const input=snapshot(),scan=scanUniverse({stocks:input.stocks,now:input.asOfMs});
 const frozen=freezeSignals({items:scan.items,stocks:input.stocks,now:input.asOfMs,tradeDates:['2026-02-04','2026-02-05','2026-02-06','2026-02-09']});
 const later=[...input.stocks[0].bars,{date:'2026-02-06',open:10.5,close:10.6,low:10.4,high:10.7,volume:1000000}];
 const r=evaluateForwardOutcomes({journal:frozen.journal,stocks:[{symbol:'600001',bars:later}],now:asOf('2026-02-06')});
 assert.equal(r.outcomes.length,0);assert.equal(r.attempts.find(a=>a.horizon===1).targetDate,'2026-02-05');
 assert.equal(r.attempts.find(a=>a.horizon===1).reason,'missing-fixed-session-bar');
 assert.equal(r.attempts.find(a=>a.horizon===5).reason,'calendar-incomplete-at-freeze');
 assert.equal(r.prospectiveCertified,false);
});
test('late or contradictory outcomes and a changed frozen baseline are blocked',()=>{
 const input=snapshot(),scan=scanUniverse({stocks:input.stocks,now:input.asOfMs}),frozen=freezeSignals({items:scan.items,stocks:input.stocks,now:input.asOfMs});
 const target={date:'2026-02-05',open:10.5,close:10.6,low:10.4,high:10.7,volume:1000000};
 const now=asOf('2026-02-05'),evaluate=(patch={},basePatch={})=>{const rows=structuredClone(input.stocks[0].bars);Object.assign(rows.at(-1),basePatch);rows.push({...target,...patch});
  return evaluateForwardOutcomes({journal:frozen.journal,stocks:[{symbol:'600001',bars:rows}],calendarByExchange,now});};
 for(const patch of [{receivedAt:now+1},{receivedAt:asOf('2026-02-04')},{sourceConflict:true},{symbol:'600002'},{final:false},{corporateAction:true}]){
  const r=evaluate(patch);assert.equal(r.metrics[1].evaluated,0);assert.equal(r.coverage[1].blocked,1,JSON.stringify(patch));
 }
 assert.equal(evaluate({}, {close:10.4}).attempts.find(a=>a.horizon===1).reason,'frozen-baseline-price-conflict');
 const legacy=evaluate();assert.equal(legacy.outcomes[0].horizonBasis,'exchange-trading-sessions');
 assert.equal(legacy.outcomes[0].originalReceiptCertified,false);
});
test('original runner retains initial outcome, quarantines revision, is idempotent and refuses concurrent writer',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-six-outcome-archive-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const runner=createSixLinkageRunner({outputDir:dir}),input=snapshot();runner.runOnce(input);
 const firstId=runner.read().journal[0].id,rows=structuredClone(input.stocks[0].bars);
 rows.push({date:'2026-02-05',open:10.5,close:10.6,low:10.4,high:10.8,volume:1000000,amount:120000000});
 runner.runOnce(snapshot('2026-02-05',rows));
 const first=runner.read().outcomeReceipts.find(r=>r.attempt.signalId===firstId&&r.attempt.horizon===1&&r.attempt.status==='observed');
 assert.ok(first);const original=JSON.stringify(first);
 rows.at(-1).close=10.7;runner.runOnce(snapshot('2026-02-05',rows));
 const after=runner.read(),history=after.outcomeReceipts.filter(r=>r.attempt.signalId===firstId&&r.attempt.horizon===1&&r.attempt.status==='observed');
 assert.equal(history.length,2);assert.equal(JSON.stringify(history[0]),original);assert.notEqual(history[0].attempt.outcome.returnPct,history[1].attempt.outcome.returnPct);
 assert.equal(after.outcomeArchiveSummary.revisedObserved,1);assert.equal(after.outcomeArchiveSummary.prospectiveCertified,false);
 const count=after.outcomeReceipts.length;runner.runOnce(snapshot('2026-02-05',rows));assert.equal(runner.read().outcomeReceipts.length,count);
 const bytes=fs.readFileSync(runner.stateFile);fs.writeFileSync(runner.stateFile+'.lock','other writer',{flag:'wx'});
 assert.throws(()=>runner.runOnce(snapshot('2026-02-05',rows)),{code:'EEXIST'});
 assert.deepEqual(fs.readFileSync(runner.stateFile),bytes);assert.equal(fs.readFileSync(runner.stateFile+'.lock','utf8'),'other writer');
});
