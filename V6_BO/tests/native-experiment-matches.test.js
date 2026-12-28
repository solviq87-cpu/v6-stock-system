'use strict';
// Synthetic, local research inputs. These tests exercise the real four
// evaluators and the original journal. They do not certify a historical feed.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {runUnifiedStrategyProject:run}=require('../src/core/unified-strategy-project');
const S=require('../src/core/research-workspace-store'),E=require('../src/core/native-strategy-experiment');
const pack=require('../strategies/a-share-strategy-pack.json');
const {readExperimentMatches:read}=require('../src/core/native-experiment-matches');
const {experimentInput,dates,symbol,day,last,at}=require('./helpers/native-experiment-fixture.cjs');
function input(t){
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'native-matches-'));
 t.after(()=>fs.rmSync(parent,{recursive:true,force:true}));
 const root=path.join(parent,'journal');
 const {history,options,bars}=experimentInput(root);
 const execute=()=>{run(history,options);return S.readEventReceipt(root).rows;};
 return {root,history,options,execute,bars};
}
test('SYS42 real registered evaluator passes retain independent identities and conditions at the original day',t=>{
 const {execute,root,options,history}=input(t);
 const resolved=E.experimentOptions(history,options,require('../src/core/historical-validation').validateDataset(history));
 const normal=run(history,{...resolved,experiment:undefined});
 const events=execute(),[reg,done]=events,bytes=JSON.stringify(events);
 assert.deepEqual(events.map(e=>e.data.type),[E.REGISTER,E.RESULT]);
 const report=done.data.report;
 assert.deepEqual(report.audit,normal.audit);
 assert.deepEqual(report.coverage,normal.coverage);
 assert.deepEqual(report.subStrategyEvidenceFingerprint,normal.subStrategyEvidenceFingerprint);
 assert.deepEqual(report.strategyComparison.signalsFingerprint,normal.strategyComparison.signalsFingerprint);
 assert.equal(Object.hasOwn(normal.native,'matches'),false);
 assert.equal(done.data.matches?.schemaVersion,1,'registered passes are missing from the read-only journal');
 const r=read(events,day,done.recordedAt);
 assert.equal(r.runs,1);assert.equal(r.unknown,1);
 assert.equal(r.signals.length,7);
 for(const signal of r.signals){
  assert.equal(signal.basisDay,day);assert.equal(signal.at,done.recordedAt);assert.equal(signal.quoteAt,at(day));assert.equal(signal.reference,done.hash);
  assert.equal(signal.code,symbol);assert.equal(signal.name,'测试证券');assert.equal(signal.source,'fixture');
  assert.match(signal.quality,/模拟/);assert.match(signal.window,/历史回测.*账户信号窗口/);
  assert.ok(signal.conditions.length>0);assert.ok(!Object.hasOwn(signal,'canTrade'));
 }
 const fourteen=r.signals.find(x=>x.strategyId==='fourteen');
 assert.equal(fourteen.version,'v6-fourteen-native-2');
 assert.ok(fourteen.conditions.some(c=>c.id==='11'));assert.ok(fourteen.conditions.some(c=>c.id==='1'&&/流通市值/.test(c.text)));
 const trend=r.signals.find(x=>x.label==='trend');
 assert.equal(trend.strategyId,'["legacy","trend","trend"]');
 assert.ok(trend.version.includes(pack.version));assert.ok(trend.conditions.some(c=>c.id==='short_trend'&&/短中期趋势/.test(c.text)));
 assert.equal(new Set(r.signals.map(s=>s.strategyId)).size,7);
 assert.ok(!r.signals.some(x=>x.strategyId==='bazi'||x.strategyId==='python'));
 assert.deepEqual(read(events,day,reg.recordedAt-1),{runs:0,unknown:0,signals:[]});
 assert.deepEqual(read(events,day,done.recordedAt-1).signals,[]);
 assert.deepEqual(read(events,'2024-12-31',done.recordedAt),{runs:0,unknown:0,signals:[]});
 const final=read(events,last,done.recordedAt);
 assert.equal(final.signals.length,6);assert.ok(final.signals.every(x=>x.quoteAt===null&&/窗口外观察/.test(x.window)));
 assert.equal(read(events,dates[67],done.recordedAt).signals.length,0);
 assert.equal(JSON.stringify(events),bytes);
 assert.equal(run(history,options).experiment.reused,true);assert.equal(JSON.stringify(S.readEvents(root)),bytes);
});
test('SYS42 passing GPT child is independent of ensemble rejection, stock pass and next-session fill',t=>{
 const {execute,options,history}=input(t),snap=options.snapshots[symbol+'/'+day];
 const trend=new Set(['trendScore','relativeStrengthScore','maAlignmentScore']);
 for(const key of Object.keys(snap.gptSnapshot))snap.gptSnapshot[key]=trend.has(key)?90:0;
 delete snap.fourteenEvidence;
 // Another stock in the same experiment must not inherit these passes.
 history.stocks.push({code:'600001',bars:structuredClone(history.stocks[0].bars)});
 const events=execute(),result=read(events,day,Date.now());
 assert.equal(events[1].data.report.independentPortfolios.systems.gpt.fills.length,0);
 assert.deepEqual(result.signals.map(x=>[x.code,x.label]),[[symbol,'trend']]);
 assert.ok(result.signals[0].conditions.some(x=>x.id==='ma_alignment'));
});
test('SYS42 preserves original three-round evidence, never converting missing reasons to invented text',t=>{
 const {execute,options}=input(t);
 // One registered experiment requires a single evaluator version per system.
 options.pythonEvidence=Object.fromEntries(dates.map(date=>[symbol+'/'+date,{
  symbol,date,observedThrough:date,evaluatorVersion:'python-native/isolated-v1',provenance:'python-runtime:isolated-fixture',
  rounds:[1,2,3].map(round=>({round,observedThrough:date,verdict:date===day?'pass':'fail',reason:'第'+round+'轮原判断'}))
 }]));
 const events=execute(),r=read(events,day,Date.now()),py=r.signals.find(x=>x.strategyId==='python');
 assert.equal(py.version,'python-native/isolated-v1');
 assert.deepEqual(py.conditions,[1,2,3].map(i=>({id:String(i),text:'第'+i+'轮原判断'})));
 assert.equal(read(events,last,Date.now()).signals.some(x=>x.strategyId==='python'),false);
});
test('SYS42 new index respects original eligibility and clocks without changing the archived native verdict',t=>{
 const invalid=input(t);
 invalid.bars[68].retracted=true;
 assert.throws(invalid.execute,/历史行情冲突/);
 assert.deepEqual(read(S.readEvents(invalid.root),day,Date.now()),{runs:1,unknown:1,signals:[]});
 for(const patch of [{isST:true},{isST:null},{suspended:true},{tradable:false},{quoteAt:at(last)},{volume:0}]){
  const {execute,bars}=input(t);Object.assign(bars[68],patch);
  const events=execute();
  assert.equal(read(events,day,Date.now()).signals.length,0,JSON.stringify(patch));
  assert.equal(read(events,last,Date.now()).signals.length,6,'the separate next session is intact');
 }
 const {execute,history}=input(t);
 history.universeHistory=[{symbol,from:day,through:day,knownAt:day+'T09:00:00+08:00',eligible:false,source:'fixture'}];
 const events=execute();assert.equal(read(events,day,Date.now()).signals.length,0);
});
test('SYS42 unknown old, contradictory, incomplete and future receipts never provide hit identities',t=>{
 const {execute,root}=input(t),events=execute(),[reg,done]=events;
 const empty={runs:1,unknown:1,signals:[]};
 assert.deepEqual(read([reg],day,Date.now()),empty);
 assert.deepEqual(read([done],day,Date.now()),{runs:0,unknown:0,signals:[]});
 const legacy=path.join(path.dirname(root),'legacy');
 const copy=S.appendEvent(legacy,'diagnostic',reg.data,{requestId:'historical_registration'});
 const {matches,...old}=done.data;
 S.appendEvent(legacy,'diagnostic',{...old,registrationId:copy.hash},{requestId:'historical_complete'});
 const bytes=JSON.stringify(S.readEvents(legacy));
 assert.deepEqual(read(S.readEvents(legacy),day,Date.now()),empty);
 assert.equal(JSON.stringify(S.readEvents(legacy)),bytes);
 assert.equal(require('../src/core/native-strategy-experiment-view').readNativeExperiment(legacy,{experimentId:'registered',includeReport:true}).report.datasetFingerprint,old.report.datasetFingerprint);
 for(const damage of [
  ([r])=>r.data.canTrade=true,([,e])=>e.data.canTrain=true,([,e])=>e.data.report.audit.assertions.realOrdersPlaced=true,
  ([,e])=>e.data.matches.days[day].rows[0][2]=at(last),([,e])=>e.data.matches.days[day].rows[0][3].splice(0,1),
  ([,e])=>e.data.matches.dictionary[0][0].text='replacement',([,e])=>e.data.matches.reportHash='a'.repeat(64),
  ([,e])=>e.data.report.nativeEvaluatorVersions[0].version='later',([,e])=>e.data.historicalOnly=false
 ]){
  const altered=structuredClone(events);damage(altered);
  assert.deepEqual(read(altered,day,Date.now()),empty);
 }
 const beforeConflict=Date.now();
 const failed=S.appendEvent(root,'diagnostic',{type:E.FAILED,registrationId:reg.hash,...S.FLAGS,historicalOnly:true},{requestId:'contradictory_failure'});
 assert.deepEqual(read(S.readEvents(root),day,Date.now()),empty);
 if(failed.recordedAt>beforeConflict)assert.equal(read(S.readEvents(root),day,beforeConflict).signals.length,7);
 S.appendEvent(root,'diagnostic',reg.data,{requestId:'contradictory_registration'});
 assert.deepEqual(read(S.readEvents(root),day,Date.now()),{runs:2,unknown:2,signals:[]});
 for(const d of ['2025-02-30','2025-1-05',NaN])assert.throws(()=>read(events,d,Date.now()));
 assert.throws(()=>read(events,day,Date.now()+1e6));
});
test('SYS42 pause and resume carry no signals until the same original registration completes',t=>{
 const {execute,options,history,root}=input(t);
 options.experiment.action='pause';
 const paused=execute();
 assert.deepEqual(read(paused,day,Date.now()),{runs:1,unknown:1,signals:[]});
 options.experiment.action='resume';
 const done=run(history,options),events=S.readEvents(root);
 assert.deepEqual(events.map(e=>e.data.type),[E.REGISTER,E.PAUSED,E.RESUMED,E.RESULT]);
 const result=read(events,day,Date.now());
 assert.equal(result.signals.length,7);
 assert.ok(result.signals.every(s=>s.reference===done.experiment.resultId));
});
test('SYS42 complete bazi signal retains all four original dimensions without creating a trading decision',t=>{
 const {execute,bars,options}=input(t);
 bars.forEach((bar,i)=>{
  const close=10+i*.02+(i%2?-.06:.06);
  Object.assign(bar,{open:close-.02,close,low:close-.2,high:close+.02,volume:i%2?10000:15000});
 });
 Object.assign(options.snapshots[symbol+'/'+day],{mainInflow:1e8,sectorInfo:{secZT:8,streak:4,leaderPct:7}});
 const events=execute(),row=read(events,day,Date.now()).signals.find(x=>x.strategyId==='bazi');
 assert.deepEqual(row.conditions.map(c=>c.id),['trend','fund','position','support']);
 assert.match(row.conditions[1].text,/当日主力净流入/);assert.equal(row.risk,null);
 assert.ok(!read(events,last,Date.now()).signals.some(x=>x.strategyId==='bazi'));
});
test('SYS42 the original cutoff rejects late or revoked factor receipts without removing independent strategy evidence',t=>{
 for(const patch of [{capturedAt:at(last)},{revisedAt:at(last)},{quality:{withdrawn:true}},{feed:{status:'partial'}},{complete:false}]){
  const {execute,options}=input(t);
  Object.assign(options.snapshots[symbol+'/'+day].gptSnapshot,patch);
  const events=execute(),r=read(events,day,Date.now());
  assert.deepEqual(r.signals.map(x=>x.strategyId),['fourteen'],JSON.stringify(patch));
 }
 const f=input(t);
 f.options.snapshots[symbol+'/'+last].knownAt=at(last,'15:10:00.001');
 const events=f.execute();
 assert.equal(read(events,last,Date.now()).signals.length,0);
 assert.equal(read(events,day,Date.now()).signals.length,7);
});

test('SYS42 STR08 freeze global and per-program source clocks before recording original historical hits',t=>{
 const end=at(day,'23:59:59.999'),future=new Date(end+1).toISOString();
 const cases=[
  ['bar',({bars})=>bars[68],0],
  ['snapshot',(_,s)=>s,0],
  ['fourteen',(_,s)=>s.fourteenEvidence,6],
  ['fourteen-sector',(_,s)=>s.fourteenEvidence.sector,6],
  ['GPT',(_,s)=>s.gptSnapshot,1],
  ['GPT market',(_,s)=>s.market,1]
 ];
 for(const [label,target,expected]of cases){
  for(const patch of [{asOf:future},{decisionAt:end+1},{validUntil:end-1},{expiresAt:end},
   {sourceReceipt:{quality:{validUntil:end-1}}}]){
   const f=input(t),s=f.options.snapshots[symbol+'/'+day];
   Object.assign(target(f,s),patch);
   const events=f.execute(),r=read(events,day,events.at(-1).recordedAt);
   const why=label+JSON.stringify(patch);
   assert.equal(r.signals.length,expected,why);
   assert.equal(r.signals.some(x=>x.strategyId==='fourteen'),expected===1,why);
   assert.equal(r.signals.some(x=>x.strategyId==='gpt'),expected===6,why);
   assert.equal(read(events,last,Date.now()).signals.length,6,why);
   assert.deepEqual(S.readEvents(f.root),events);
  }
 }
 const f=input(t),s=f.options.snapshots[symbol+'/'+day];
 for(const [,target]of cases)Object.assign(target(f,s),{
  asOf:day+'T15:00:00+08:00',decisionAt:new Date(at(day)).toISOString(),validUntil:end,expiresAt:end+1});
 assert.equal(read(f.execute(),day,Date.now()).signals.length,7);
});
test('SYS42 STR08 registration cutoff, earlier bound and separate Python evidence remain independent',t=>{
 const f=input(t),cut=at(last,'15:10:00');
 const context=f.options.snapshots[symbol+'/'+last];
 context.market.sourceReceipt={expiresAt:cut+10,validUntil:cut};
 assert.equal(read(f.execute(),last,Date.now()).signals.length,6);
 const bad=input(t),market=bad.options.snapshots[symbol+'/'+last].market;
 market.sourceReceipt={validUntil:cut+20,quality:{expiresAt:cut}};
 const events=bad.execute();
 assert.equal(read(events,last,Date.now()).signals.length,0);
 assert.equal(read(events,day,Date.now()).signals.length,7);
 const py=input(t);
 py.options.pythonEvidence=Object.fromEntries(dates.map(date=>[symbol+'/'+date,{
  symbol,date,observedThrough:date,evaluatorVersion:'python-native/isolated-v1',provenance:'python-runtime:isolated-fixture',
  rounds:[1,2,3].map(round=>({round,observedThrough:date,verdict:date===day?'pass':'fail',reason:'原轮次'+round}))
 }]));
 py.options.pythonEvidence[symbol+'/'+day].rounds[1].decisionAt=at(last);
 const signals=read(py.execute(),day,Date.now()).signals;
 assert.equal(signals.length,7);assert.ok(!signals.some(x=>x.strategyId==='python'));
});
test('SYS42 STR08 valuation date, shared price eligibility and individual strategy cutoffs have distinct scopes',t=>{
 const end=at(day,'23:59:59.999');
 const global=input(t);global.history.validUntil=end;
 const first=global.execute();
 assert.equal(read(first,day,Date.now()).signals.length,7);
 assert.equal(read(first,last,Date.now()).signals.length,0);
 const ticker=input(t);ticker.history.stocks[0].sourceReceipt={quality:{asOf:end+1}};
 const second=ticker.execute();
 assert.equal(read(second,day,Date.now()).signals.length,0);
 assert.equal(read(second,last,Date.now()).signals.length,6);
 const f=input(t),s=f.options.snapshots[symbol+'/'+day];
 f.bars.forEach((bar,i)=>{
  const close=10+i*.02+(i%2?-.06:.06);
  Object.assign(bar,{open:close-.02,close,low:close-.2,high:close+.02,volume:i%2?10000:15000});
 });
 Object.assign(s,{mainInflow:1e8,sectorInfo:{secZT:8,streak:4,leaderPct:7,sourceReceipt:{validUntil:end-1}}});
 const signals=read(f.execute(),day,Date.now()).signals;
 assert.ok(!signals.some(x=>x.strategyId==='bazi'));
 assert.ok(signals.some(x=>x.strategyId==='gpt'));
});
