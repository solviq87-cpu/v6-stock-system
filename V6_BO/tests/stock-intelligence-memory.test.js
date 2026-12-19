'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {analyzeStockHistory,appendSnapshot,readStockMemory}=require('../src/core/stock-intelligence-memory');
function fixture(n=130){
 const dates=Array.from({length:n+2},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
 let close=10;const bars=dates.slice(0,n).map((date,i)=>{
  const previous=close;close=+(close*(i%9===0?.98:1.008)).toFixed(4);
  return {date,open:previous,high:Math.max(previous,close)+.01,low:Math.min(previous,close)-.01,close,volume:10000,knownAt:Date.parse(date+'T15:01:00+08:00'),statusKnownAt:date+'T09:00:00+08:00',suspended:false,tradable:true,isST:false,corporateAction:false,corporateActionKnownAt:date+'T16:00:00+08:00',limitReferencePrice:previous,limitUpPrice:+(previous*1.1).toFixed(2),limitKnownAt:date+'T09:00:00+08:00',noPriceLimit:false};
 });
 const asOf=Date.parse(dates[n-1]+'T16:00:00+08:00');return {stock:{symbol:'600001',name:'研究样本',source:'imported-test',priceBasis:'unadjusted',observedAt:asOf,bars},tradeDates:dates,asOf};
}
function analyze(f,extra={}){return analyzeStockHistory(f.stock,{tradeDates:f.tradeDates,asOf:f.asOf,...extra});}
function temp(fn){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'stock-intelligence-'));try{return fn(dir);}finally{fs.rmSync(dir,{recursive:true,force:true});}}
test('empirical direction and explicit limit labels carry counts, uncertainty and rolling baseline evaluation',()=>{
 const f=fixture(),r=analyze(f);assert.ok(r.direction.samples>=20);assert.ok(r.direction.probability>.5);assert.ok(r.direction.confidenceInterval[0]<r.direction.probability);assert.ok(r.direction.confidenceInterval[1]>r.direction.probability);
 assert.equal(r.limitUp.wins,0);assert.equal(r.limitUp.samples,r.direction.samples);assert.ok(r.limitUp.probability>0&&r.limitUp.probability<.1);
 assert.ok(r.direction.outOfSample.evaluated>0);assert.ok(Number.isFinite(r.direction.outOfSample.brier));assert.ok(Number.isFinite(r.direction.outOfSample.baselineBrier));assert.equal(r.canTrade,false);assert.equal(r.patterns.symbol,'600001');
});
test('post-close status and action evidence supports EOD research without becoming intraday eligibility',()=>{
 const f=fixture();for(const b of f.stock.bars){b.knownAt=Date.parse(b.date+'T16:00:00+08:00');b.statusKnownAt=b.date+'T16:01:00+08:00';b.corporateActionKnownAt=b.date+'T16:02:00+08:00';}
 f.asOf+=5*60000;f.stock.observedAt=f.asOf;
 const r=analyze(f);assert.ok(r.direction.probability!==null);assert.equal(r.coverage.latestFormationUsable,true);assert.equal(r.evidenceProtocol,'post-close-research-v2');assert.equal(r.canTrade,false);
 const intraday=structuredClone(f);intraday.asOf=Date.parse(f.stock.bars.at(-1).date+'T15:30:00+08:00');intraday.stock.observedAt=intraday.asOf;
 const last=intraday.stock.bars.at(-1);last.knownAt=intraday.asOf;last.statusKnownAt=intraday.asOf;last.corporateActionKnownAt=intraday.asOf;
 const early=analyze(intraday);assert.equal(early.coverage.latestFormationUsable,false);assert.equal(early.direction.probability,null);assert.equal(early.currentFormation.status,'price-only-unverified');
});
test('late status or action arrival has the same causal label clock as a late bar',()=>{
 for(const field of ['statusKnownAt','corporateActionKnownAt']){
  const f=fixture(),control=fixture(),late=Date.parse(f.tradeDates[100]+'T16:00:00+08:00');
  f.stock.bars[50][field]=late;control.stock.bars[50][field]=late;control.stock.bars[50].knownAt=late;
  assert.deepEqual(analyze(f).direction,analyze(control).direction,field+' must delay OOS training too');
  assert.ok(analyze(f).coverage.eligibleFormationStates<analyze(fixture()).coverage.eligibleFormationStates);
 }
 const future=fixture();future.stock.bars.at(-1).corporateActionKnownAt=future.asOf+1;
 assert.equal(analyze(future).coverage.latestFormationUsable,false);assert.equal(analyze(future).direction.probability,null);
});
test('current price geometry is separate from unknown historical status and company actions',()=>{
 const f=fixture();for(const b of f.stock.bars){delete b.statusKnownAt;delete b.corporateActionKnownAt;}
 const r=analyze(f);assert.equal(r.currentFormation.status,'price-only-unverified');assert.equal(r.currentFormation.date,f.stock.bars.at(-1).date);assert.equal(r.currentFormation.historicalEligible,false);assert.equal(r.currentFormation.canTrade,false);assert.equal(r.direction.probability,null);assert.equal(r.limitUp.probability,null);
 f.stock.bars.at(-1).knownAt=f.asOf+1;
 assert.equal(analyze(f).currentFormation.date,f.stock.bars.at(-2).date);
});
test('changing future observations cannot change a prefix forecast and late-known/unclosed rows are excluded',()=>{
 const f=fixture(),prefix=fixture(80),first=analyze(prefix);
 f.stock.observedAt=prefix.asOf;for(let i=80;i<f.stock.bars.length;i++){const b=f.stock.bars[i];b.close*=2;b.high=Math.max(b.close,b.open)+1;}
 const replay=analyze(f,{asOf:prefix.asOf});assert.deepEqual(replay.direction,first.direction);assert.deepEqual(replay.limitUp,first.limitUp);
 const late=fixture();late.stock.bars.at(-1).knownAt=late.asOf+1;assert.equal(analyze(late).coverage.closedKnown,129);
 const intraday=fixture();intraday.asOf=Date.parse(intraday.stock.bars.at(-1).date+'T14:30:00+08:00');intraday.stock.observedAt=intraday.asOf;assert.equal(analyze(intraday).coverage.closedKnown,129);
});
test('missing status/knownAt/basis and absent explicit limit metadata never manufacture probabilities',()=>{
 for(const field of ['knownAt','statusKnownAt','suspended','tradable','isST','corporateAction','corporateActionKnownAt']){const f=fixture();for(const b of f.stock.bars)delete b[field];assert.equal(analyze(f).direction.probability,null,field);}
 const f=fixture();delete f.stock.priceBasis;assert.equal(analyze(f).direction.probability,null);
 const noLimits=fixture();for(const b of noLimits.stock.bars)delete b.limitReferencePrice;assert.ok(analyze(noLimits).direction.probability!==null);assert.equal(analyze(noLimits).limitUp.probability,null);
 const adjusted=fixture();adjusted.stock.priceBasis='forward-adjusted';assert.equal(analyze(adjusted).limitUp.probability,null);
 const few=fixture(30);assert.equal(analyze(few).direction.probability,null);
 const unknownLimit=fixture();for(const b of unknownLimit.stock.bars)delete b.noPriceLimit;assert.equal(analyze(unknownLimit).limitUp.probability,null);
 for(const value of [0,-1,'1969-12-31T23:59:59Z']){
  const status=fixture();for(const b of status.stock.bars)b.statusKnownAt=value;assert.equal(analyze(status).direction.probability,null);
  const limits=fixture();for(const b of limits.stock.bars)b.limitKnownAt=value;assert.equal(analyze(limits).limitUp.probability,null);
 }
 const beforeReceipt=fixture();beforeReceipt.stock.observedAt=Date.parse(beforeReceipt.stock.bars.at(-1).date+'T15:00:00+08:00');assert.equal(analyze(beforeReceipt).coverage.closedKnown,129);
 const futureReceipt=fixture();futureReceipt.stock.observedAt=futureReceipt.asOf+1;assert.equal(analyze(futureReceipt).coverage.closedKnown,0);
});
test('explicit calendar gaps, duplicate dates, mixed price bases and corporate actions cannot create comparable samples',()=>{
 const duplicate=fixture();duplicate.stock.bars[10].date=duplicate.stock.bars[9].date;assert.throws(()=>analyze(duplicate),/重复/);
 const mismatch=fixture();mismatch.tradeDates.splice(10,1);assert.throws(()=>analyze(mismatch),/交易日历/);
 const mixed=fixture();mixed.stock.bars[20].priceBasis='adjusted';assert.throws(()=>analyze(mixed),/口径/);
 const gap=fixture();gap.stock.bars=gap.stock.bars.filter((_,i)=>i%10!==0);assert.equal(analyze(gap).direction.probability,null);
 const actions=fixture();for(const b of actions.stock.bars)b.corporateAction={split:2};assert.equal(analyze(actions).direction.probability,null);
 const suspended=fixture();for(const b of suspended.stock.bars)b.suspended=true;assert.equal(analyze(suspended).direction.probability,null);
});
test('private immutable revisions are idempotent, corrections retained, historical forecasts never become prospective',()=>temp(root=>{
 const f=fixture(),forecast=analyze(f),args={stock:f.stock,forecast,decisionAt:f.asOf,context:{market:{status:'unknown'}}};
 const first=appendSnapshot(root,args),again=appendSnapshot(root,args);assert.equal(first.revision,1);assert.equal(again.reused,true);
 assert.equal(fs.statSync(path.join(root,'600001')).mode&0o777,0o700);assert.equal(fs.statSync(path.join(root,'600001','000001.json')).mode&0o777,0o600);
 const corrected=structuredClone(f);corrected.stock.bars[25].close+=.001;const second=appendSnapshot(root,{stock:corrected.stock,forecast:analyze(corrected),decisionAt:f.asOf});assert.equal(second.revision,2);
 const result=readStockMemory(root,'600001');assert.equal(result.totalRevisions,2);assert.equal(result.revisions[0].eventHash,first.eventHash);assert.equal(result.frozenPredictionOutcomes.length,0);assert.equal(result.forwardValidation.direction.brier,null);
 const bad=structuredClone(forecast);bad.direction.probability=.999;assert.throws(()=>appendSnapshot(root,{...args,forecast:bad}),/不一致/);
 assert.equal(readStockMemory(root,'600001',{asOf:f.asOf}).totalRevisions,0);assert.equal(readStockMemory(root,'600001',{limit:1}).revisions.length,1);
}));
test('tampering, symlink traversal, unexpected files and future appends fail closed',()=>temp(root=>{
 const f=fixture(),args={stock:f.stock,forecast:analyze(f),decisionAt:f.asOf};appendSnapshot(root,args);
 const file=path.join(root,'600001','000001.json'),original=fs.readFileSync(file,'utf8');const record=JSON.parse(original);record.stock.bars[0].close=999;fs.writeFileSync(file,JSON.stringify(record));assert.throws(()=>readStockMemory(root,'600001'),/完整性/);assert.throws(()=>appendSnapshot(root,args),/完整性/);fs.writeFileSync(file,original);
 const unexpected=path.join(root,'600001','unrecognized.tmp');fs.writeFileSync(unexpected,'');assert.throws(()=>readStockMemory(root,'600001'),/损坏/);assert.throws(()=>appendSnapshot(root,args),/损坏/);fs.unlinkSync(unexpected);
 const alias=path.join(root,'alias');fs.symlinkSync(root,alias);assert.throws(()=>readStockMemory(alias,'600001'),/符号/);
 assert.throws(()=>appendSnapshot(root,{...args,decisionAt:Date.now()+60000}),/未来/);assert.throws(()=>readStockMemory(root,'../600001'));
 assert.throws(()=>readStockMemory(path.join(root,'public'),'600001'),/公开/);
}));
test('only subsequently appended outcomes score frozen predictions, and corrections cannot rewrite the first score',t=>temp(root=>{
 const f=fixture(),forecast=analyze(f);let clock=f.asOf;t.mock.method(Date,'now',()=>clock);
 appendSnapshot(root,{stock:f.stock,forecast,decisionAt:clock});assert.equal(readStockMemory(root,'600001').frozenPredictionOutcomes.length,0);
 clock+=1000;appendSnapshot(root,{stock:f.stock,forecast,decisionAt:f.asOf,context:{note:'same prediction, additional context'}});
 const next=fixture(131);clock=next.asOf;appendSnapshot(root,{stock:next.stock,decisionAt:clock});
 const read=readStockMemory(root,'600001'),direction=read.frozenPredictionOutcomes.find(o=>o.kind==='direction');assert.ok(direction);assert.equal(direction.probability,forecast.direction.probability);assert.equal(direction.outcome,1);assert.equal(direction.brier,(forecast.direction.probability-1)**2);assert.equal(read.forwardValidation.direction.evaluated,1);assert.equal(read.forwardValidation.limitUp.evaluated,1);assert.equal(read.totalRevisions,3);assert.equal(direction.revision,1);
 const correction=structuredClone(next);correction.stock.bars.at(-1).close*=.9;correction.stock.bars.at(-1).low=correction.stock.bars.at(-1).close-.1;clock+=1000;correction.stock.observedAt=clock;appendSnapshot(root,{stock:correction.stock,decisionAt:clock});
 const revised=readStockMemory(root,'600001');
 assert.deepEqual(revised.frozenPredictionOutcomes,read.frozenPredictionOutcomes);
 assert.ok(revised.outcomeEvidenceReview.every(o=>o.originalScorePreserved&&o.canTrain===false&&o.revisionConflictSeen));
 assert.ok(read.outcomeEvidenceReview.every(o=>o.revisionConflictSeen===false));
}));
test('frozen predictions wait for actual action evidence and source revisions do not change saved probability',t=>temp(root=>{
 const f=fixture(),forecast=analyze(f);let clock=f.asOf;t.mock.method(Date,'now',()=>clock);
 appendSnapshot(root,{stock:f.stock,forecast,decisionAt:clock});
 const next=fixture(131);clock=next.asOf;next.stock.bars.at(-1).corporateActionKnownAt=clock+60000;
 appendSnapshot(root,{stock:next.stock,decisionAt:clock});assert.equal(readStockMemory(root,'600001').forwardValidation.direction.evaluated,0);
 clock+=60000;next.stock.observedAt=clock;next.stock.bars[25].close+=.001;
 appendSnapshot(root,{stock:next.stock,decisionAt:clock});
 const r=readStockMemory(root,'600001'),outcome=r.frozenPredictionOutcomes.find(o=>o.kind==='direction');assert.equal(outcome.probability,forecast.direction.probability);assert.equal(outcome.knownAt,clock);assert.equal(r.revisions[0].forecast.direction.probability,forecast.direction.probability);
}));
test('v2 freezes genuine overnight and weekend decisions, excluding open-session or backdated imports',t=>{
 const cases=[
  {n:128,decision:'2025-05-09T03:00:00+08:00',target:'2025-05-09',eligible:true},
  {n:129,decision:'2025-05-10T03:00:00+08:00',target:'2025-05-12',eligible:true},
  {n:128,decision:'2025-05-09T09:31:00+08:00',target:'2025-05-09',eligible:false},
  {n:128,decision:'2025-05-09T03:00:00+08:00',target:'2025-05-09',recordDelay:30*86400000,eligible:false},
  {n:128,decision:'2025-05-09T03:00:00+08:00',target:'2025-05-09',recordDelay:61000,eligible:false}
 ];
 let clock;t.mock.method(Date,'now',()=>clock);
 for(const c of cases)temp(root=>{
  const f=fixture(c.n),decisionAt=Date.parse(c.decision);f.tradeDates.splice(c.n,2,c.target,new Date(Date.parse(c.target)+86400000).toISOString().slice(0,10));
  const forecast=analyze(f,{asOf:decisionAt});assert.ok(forecast.direction.probability!==null);assert.equal(forecast.targetDate,c.target);
  clock=decisionAt+(c.recordDelay||0);appendSnapshot(root,{stock:f.stock,forecast,decisionAt});
  const next=fixture(c.n+1),b=next.stock.bars.at(-1);b.date=c.target;b.knownAt=Date.parse(c.target+'T16:00:00+08:00');b.statusKnownAt=c.target+'T09:00:00+08:00';b.corporateActionKnownAt=c.target+'T16:00:00+08:00';b.limitKnownAt=c.target+'T09:00:00+08:00';next.stock.observedAt=b.knownAt;
  clock=Math.max(clock+1000,b.knownAt);appendSnapshot(root,{stock:next.stock,decisionAt:clock});
  const read=readStockMemory(root,'600001');assert.equal(read.newProtocolForwardValidation.direction.evaluated,c.eligible?1:0,JSON.stringify(c));
  if(c.eligible){const outcome=read.frozenPredictionOutcomes.find(o=>o.kind==='direction');assert.equal(outcome.probability,forecast.direction.probability);assert.ok(outcome.knownAt>decisionAt);}
 });
});
test('a bar first received overnight informs the actual current decision without creating its prior-day state',()=>{
 const f=fixture(128),baseline=analyze(f),last=f.stock.bars.at(-1),received=Date.parse('2025-05-09T03:00:00+08:00');
 last.knownAt=received;last.statusKnownAt=received;last.corporateActionKnownAt=received;f.stock.observedAt=received;f.asOf=received;
 const now=analyze(f);assert.ok(now.direction.probability!==null);assert.equal(now.targetDate,'2025-05-09');assert.equal(now.coverage.latestFormationUsable,true);assert.equal(now.coverage.eligibleFormationStates,baseline.coverage.eligibleFormationStates-1);assert.equal(now.currentFormation.availableAt,received);
 const historical=analyze(f,{asOf:Date.parse('2025-05-08T23:59:59.999+08:00')});assert.equal(historical.direction.probability,null);assert.equal(historical.coverage.closedKnown,0);
});
test('v1 archives retain their original probability and Brier with explicit legacy evidence separation',t=>temp(root=>{
 const f=fixture(),forecast=analyze(f),next=fixture(131);let clock=f.asOf;t.mock.method(Date,'now',()=>clock);
 appendSnapshot(root,{stock:f.stock,forecast,decisionAt:clock});clock=next.asOf;appendSnapshot(root,{stock:next.stock,decisionAt:clock});
 // Restore a versioned pre-migration archive fixture, including its original
 // hash chain. Production readers must never rewrite these stored bytes.
 const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
 const digest=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
 const dir=path.join(root,'600001'),files=['000001.json','000002.json'];let previousHash=null;
 for(const name of files){const file=path.join(dir,name),event=JSON.parse(fs.readFileSync(file,'utf8'));delete event.eventHash;
  for(const b of event.stock.bars)delete b.corporateActionKnownAt;
  if(event.forecast){event.forecast.featureVersion='stock-trend-momentum20-v1';delete event.forecast.evidenceProtocol;delete event.forecast.currentFormation;}
  event.previousHash=previousHash;event.eventHash=digest(event);previousHash=event.eventHash;fs.writeFileSync(file,JSON.stringify(event));
 }
 const original=files.map(name=>fs.readFileSync(path.join(dir,name),'utf8')),result=readStockMemory(root,'600001'),o=result.frozenPredictionOutcomes.find(o=>o.kind==='direction');
 assert.equal(o.probability,forecast.direction.probability);assert.equal(o.outcome,1);assert.equal(o.brier,(forecast.direction.probability-1)**2);assert.equal(o.knownAt,next.stock.bars.at(-1).knownAt);assert.equal(o.legacyEvidenceUnproven,true);assert.equal(o.evidenceProtocol,'legacy-v1-action-clock-unproven');assert.equal(o.researchOnly,true);assert.equal(o.canTrade,false);
 assert.equal(result.forwardValidation.direction.brier,o.brier);assert.equal(result.forwardValidation.direction.legacyEvaluated,1);assert.equal(result.forwardValidation.direction.newProtocolEvaluated,0);assert.equal(result.legacyForwardValidation.direction.evaluated,1);assert.equal(result.newProtocolForwardValidation.direction.evaluated,0);assert.equal(result.newProtocolForwardValidation.direction.brier,null);
 assert.equal(analyzeStockHistory(result.revisions[0].stock,{asOf:f.asOf,tradeDates:f.tradeDates}).direction.probability,null,'legacy data cannot train v2 without action clock');
 assert.deepEqual(readStockMemory(root,'600001').forwardValidation,result.forwardValidation);assert.deepEqual(files.map(name=>fs.readFileSync(path.join(dir,name),'utf8')),original);
 // New v2 forecasts have a separate validation summary after migration.
 const newer=fixture(132);clock=newer.asOf;appendSnapshot(root,{stock:newer.stock,forecast:analyze(newer),decisionAt:clock});
 const last=fixture(133);clock=last.asOf;appendSnapshot(root,{stock:last.stock,decisionAt:clock});
 const mixed=readStockMemory(root,'600001');assert.equal(mixed.forwardValidation.direction.legacyEvaluated,1);assert.equal(mixed.forwardValidation.direction.newProtocolEvaluated,1);assert.equal(mixed.newProtocolForwardValidation.direction.evaluated,1);assert.equal(mixed.legacyForwardValidation.direction.brier,o.brier);
}));

test('dated causal amount survives normalization for patterns without importing current board identity',()=>temp(root=>{
 const f=fixture(30),last=f.stock.bars.at(-1),previous=f.stock.bars.at(-2);
 for(const b of f.stock.bars)b.amount=100000000;
 Object.assign(last,{market:'main',limitPct:10,ipoNoLimit:false});
 Object.assign(last,{open:previous.close,close:previous.close*1.08,high:previous.close*1.08+.01,low:previous.close-.01,volume:30000,amount:300000000});
 Object.assign(f.stock,{market:'main',limitPct:10,isST:false,noPriceLimit:false,ipoNoLimit:false});
 const result=analyze(f),check=id=>result.patterns.checks.find(c=>c.id===id);
 assert.equal(check('breakout20_liquid').status,'matched');
 assert.equal(check('limit_up_shakeout_main').status,'insufficient_data','current board identity must not fill missing historical evidence');
 appendSnapshot(root,{stock:f.stock,forecast:result,decisionAt:f.asOf});
 const saved=readStockMemory(root,'600001').revisions[0].stock;
 assert.equal(saved.bars.at(-1).amount,300000000);assert.equal(saved.bars.at(-1).market,'main');assert.equal(saved.bars.at(-1).limitPct,10);assert.equal(saved.bars.at(-1).ipoNoLimit,false);assert.equal(saved.bars[0].market,undefined);assert.equal(saved.market,undefined);
 const unknown=structuredClone(f);unknown.stock.bars.at(-1).amount=null;
 assert.equal(analyze(unknown).patterns.checks.find(c=>c.id==='breakout20_liquid').status,'insufficient_data');
 const future=structuredClone(f);future.stock.bars.at(-1).knownAt=future.asOf+1;
 assert.equal(analyze(future).patterns.checks.find(c=>c.id==='breakout20_liquid').status,'not_matched');
 for(const bad of [-1,'300000000',Infinity]){const invalid=structuredClone(f);invalid.stock.bars.at(-1).amount=bad;assert.throws(()=>analyze(invalid),/成交额/);}
}));

test('publication CAS prevents forks and a killed writer cannot lock or hide committed history',{timeout:15000},async t=>{
 const {spawn}=require('node:child_process'),root=fs.mkdtempSync(path.join(os.tmpdir(),'stock-memory-cas-')),children=[];
 t.after(()=>{for(const child of children)if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');fs.rmSync(root,{recursive:true,force:true});});
 const f=fixture(),args={stock:f.stock,forecast:analyze(f),decisionAt:f.asOf};appendSnapshot(root,args);
 const input=path.join(root,'worker-input.json');fs.writeFileSync(input,JSON.stringify(args));
 const moduleFile=require.resolve('../src/core/stock-intelligence-memory');
 const script=`const fs=require('node:fs'),{appendSnapshot}=require(${JSON.stringify(moduleFile)});
 const [root,input,barrier,id]=process.argv.slice(1),args=JSON.parse(fs.readFileSync(input,'utf8'));
 const publish=fs.linkSync;fs.linkSync=(a,b)=>{process.send({type:'ready'});const until=Date.now()+6000;while(!fs.existsSync(barrier)){if(Date.now()>until)throw Error('barrier timeout');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10);}return publish(a,b);};
 try{const result=appendSnapshot(root,{...args,context:{worker:id}});process.send({type:'done',ok:true,revision:result.revision});}catch(error){process.send({type:'done',ok:false,code:error.code,message:error.message});}process.disconnect();`;
 function worker(id,barrier){
  const child=spawn(process.execPath,['-e',script,root,input,barrier,id],{stdio:['ignore','ignore','pipe','ipc']});children.push(child);
  let readyResolve,readyReject,doneResolve,doneReject,errors='';
  const ready=new Promise((a,b)=>{readyResolve=a;readyReject=b;}),done=new Promise((a,b)=>{doneResolve=a;doneReject=b;});
  child.stderr.on('data',chunk=>errors+=chunk);child.on('message',m=>{if(m.type==='ready')readyResolve();else if(m.type==='done')doneResolve(m);});
  child.on('error',error=>{readyReject(error);doneReject(error);});
  child.on('exit',code=>{if(code){const error=Error(errors||'worker failed '+code);readyReject(error);doneReject(error);}});
  return {child,ready,done};
 }
 const barrier=path.join(root,'publish-now'),first=worker('first',barrier),second=worker('second',barrier);
 await Promise.all([first.ready,second.ready]);fs.writeFileSync(barrier,'go');
 const results=await Promise.all([first.done,second.done]);assert.equal(results.filter(r=>r.ok).length,1);assert.equal(results.find(r=>!r.ok).code,'EEXIST');
 assert.equal(readStockMemory(root,'600001').totalRevisions,2);
 const crashed=worker('crashed',path.join(root,'never-publish'));crashed.done.catch(()=>{});await crashed.ready;
 const stopped=new Promise(resolve=>crashed.child.once('exit',resolve));crashed.child.kill('SIGKILL');await stopped;
 assert.ok(fs.readdirSync(path.join(root,'600001')).some(n=>/^000003\.json\.[a-f0-9]{16}\.tmp$/.test(n)));
 assert.equal(readStockMemory(root,'600001').totalRevisions,2);
 // A legacy empty lock from an older interrupted writer is no longer an authority.
 fs.writeFileSync(path.join(root,'600001','.lock'),'');
 assert.equal(appendSnapshot(root,{...args,context:{recovered:true}}).revision,3);
 const recovered=readStockMemory(root,'600001');assert.equal(recovered.totalRevisions,3);assert.equal(recovered.revisions[2].previousHash,recovered.revisions[1].eventHash);
});
test('raw history without availability/status metadata is retained, while unsafe provenance cannot be stored',()=>temp(root=>{
 const f=fixture();for(const b of f.stock.bars){delete b.knownAt;delete b.statusKnownAt;delete b.tradable;}
 const forecast=analyze(f);assert.equal(forecast.direction.probability,null);appendSnapshot(root,{stock:f.stock,forecast,decisionAt:f.asOf});assert.equal(readStockMemory(root,'600001').revisions[0].stock.bars.length,130);
 const mixed=structuredClone(f);mixed.stock.bars[0].priceBasis='adjusted';assert.throws(()=>appendSnapshot(root,{stock:mixed.stock,decisionAt:f.asOf}),/口径/);
 const provider=structuredClone(f);provider.stock.bars[0].source='another-provider';assert.throws(()=>appendSnapshot(root,{stock:provider.stock,decisionAt:f.asOf}),/提供者/);
}));

test('v2 publication must be strictly before target open, and rollback cannot append a revision',t=>temp(root=>{
 const f=fixture(),next=fixture(131),targetOpen=Date.parse(f.tradeDates[130]+'T09:30:00+08:00');
 let clock=targetOpen;const decisionAt=targetOpen-1000,forecast=analyze(f,{asOf:decisionAt});
 t.mock.method(Date,'now',()=>clock);
 appendSnapshot(root,{stock:f.stock,forecast,decisionAt});
 const saved=fs.readFileSync(path.join(root,'600001','000001.json'));
 clock=targetOpen-500;
 assert.throws(()=>appendSnapshot(root,{stock:f.stock,forecast,decisionAt,context:{note:'backward publication clock'}}),/历史记录时钟倒退/);
 assert.deepEqual(fs.readFileSync(path.join(root,'600001','000001.json')),saved);
 assert.deepEqual(fs.readdirSync(path.join(root,'600001')),['000001.json']);
 clock=next.asOf;appendSnapshot(root,{stock:next.stock,decisionAt:clock});
 assert.equal(readStockMemory(root,'600001').newProtocolForwardValidation.direction.evaluated,0);
}));
test('v2 missing limit evidence may mature later without rewriting an existing directional score',t=>temp(root=>{
 const f=fixture(),forecast=analyze(f);let clock=f.asOf;t.mock.method(Date,'now',()=>clock);
 appendSnapshot(root,{stock:f.stock,forecast,decisionAt:clock});
 const next=fixture(131),first=structuredClone(next);delete first.stock.bars.at(-1).limitKnownAt;
 clock=first.asOf;appendSnapshot(root,{stock:first.stock,decisionAt:clock});
 const cutoff=clock,initial=readStockMemory(root,'600001');
 const dir=initial.frozenPredictionOutcomes.find(o=>o.kind==='direction');
 assert.ok(dir);assert.equal(initial.newProtocolForwardValidation.limitUp.evaluated,0);
 clock+=60000;next.stock.observedAt=clock;appendSnapshot(root,{stock:next.stock,decisionAt:clock});
 const after=readStockMemory(root,'600001');
 assert.deepEqual(after.frozenPredictionOutcomes.find(o=>o.kind==='direction'),dir);
 const limit=after.frozenPredictionOutcomes.find(o=>o.kind==='limitUp');
 assert.equal(limit.labelRevision,3);assert.equal(limit.probability,forecast.limitUp.probability);
 assert.equal(after.newProtocolForwardValidation.limitUp.evaluated,1);
 assert.deepEqual(readStockMemory(root,'600001',{asOf:cutoff}).frozenPredictionOutcomes,initial.frozenPredictionOutcomes);
 clock+=1000;next.stock.observedAt=clock;next.stock.bars.at(-1).close=next.stock.bars.at(-1).limitUpPrice;
 next.stock.bars.at(-1).high=next.stock.bars.at(-1).limitUpPrice;
 appendSnapshot(root,{stock:next.stock,decisionAt:clock});
 assert.deepEqual(readStockMemory(root,'600001').frozenPredictionOutcomes,after.frozenPredictionOutcomes);
}));

test('v2 recovered limit scores select the earliest complete receipt across duplicate forecasts',t=>temp(root=>{
 const f=fixture(),firstForecast=analyze(f);let clock=f.asOf;t.mock.method(Date,'now',()=>clock);
 appendSnapshot(root,{stock:f.stock,forecast:firstForecast,decisionAt:clock});
 const second=structuredClone(f);clock+=1000;
 const entry=second.stock.bars.at(-1);entry.close+=.05;entry.high=Math.max(entry.high,entry.close+.01);
 second.stock.observedAt=clock;
 const secondForecast=analyze(second,{asOf:clock});
 assert.ok(Number.isFinite(secondForecast.limitUp.probability));
 appendSnapshot(root,{stock:second.stock,forecast:secondForecast,decisionAt:clock});
 const next=fixture(131),partial=structuredClone(next);delete partial.stock.bars.at(-1).limitKnownAt;
 clock=partial.asOf;appendSnapshot(root,{stock:partial.stock,decisionAt:clock});
 assert.equal(readStockMemory(root,'600001').newProtocolForwardValidation.limitUp.evaluated,0);
 const complete=structuredClone(next);clock+=1000;complete.stock.observedAt=clock;
 const label=complete.stock.bars.at(-1);label.limitReferencePrice=entry.close;label.limitUpPrice=+(entry.close*1.1).toFixed(2);
 appendSnapshot(root,{stock:complete.stock,decisionAt:clock});
 const frozen=readStockMemory(root,'600001').frozenPredictionOutcomes;
 const scored=frozen.find(o=>o.kind==='limitUp');assert.equal(scored.revision,2);assert.equal(scored.labelRevision,4);
 clock+=1000;next.stock.observedAt=clock;appendSnapshot(root,{stock:next.stock,decisionAt:clock});
 assert.deepEqual(readStockMemory(root,'600001').frozenPredictionOutcomes,frozen);
}));

function resealMemoryFixture(event){
 const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
 delete event.eventHash;
 event.eventHash=require('node:crypto').createHash('sha256').update(JSON.stringify(canonical(event))).digest('hex');
 return JSON.stringify(event);
}
test('re-sealed memory records cannot bypass receipt time and research-only authority invariants',()=>temp(root=>{
 const f=fixture(),args={stock:f.stock,forecast:analyze(f),decisionAt:f.asOf};
 appendSnapshot(root,args);
 const file=path.join(root,'600001','000001.json'),original=fs.readFileSync(file,'utf8');
 for(const mutate of [
  e=>{e.recordedAt=e.decisionAt-1;},
  e=>{e.recordedAt=null;},
  e=>{e.stock.observedAt=e.decisionAt+1;},
  e=>{e.canNotify=true;},
  e=>{e.verifiedLive=true;},
  e=>{e.forecast.direction.probability=1.25;}
 ]){
  const e=JSON.parse(original);mutate(e);const raw=resealMemoryFixture(e);fs.writeFileSync(file,raw);
  assert.throws(()=>readStockMemory(root,'600001'),/完整性/);
  assert.throws(()=>appendSnapshot(root,args),/完整性/);
  assert.equal(fs.readFileSync(file,'utf8'),raw);
 }
 fs.writeFileSync(file,original);assert.equal(readStockMemory(root,'600001').totalRevisions,1);
}));
test('a re-sealed revision cannot move recorded time behind its predecessor',t=>temp(root=>{
 const f=fixture();let clock=f.asOf+1000;t.mock.method(Date,'now',()=>clock);
 appendSnapshot(root,{stock:f.stock,decisionAt:f.asOf});
 clock+=1000;appendSnapshot(root,{stock:f.stock,decisionAt:f.asOf,context:{revision:2}});
 const file=path.join(root,'600001','000002.json'),event=JSON.parse(fs.readFileSync(file,'utf8'));
 event.recordedAt=f.asOf+500;fs.writeFileSync(file,resealMemoryFixture(event));
 assert.throws(()=>readStockMemory(root,'600001'),/完整性/);
}));
test('a published nonregular memory file never blocks the reader',{skip:process.platform==='win32'},()=>temp(root=>{
 const dir=path.join(root,'600001');fs.mkdirSync(dir);
 const file=path.join(dir,'000001.json'),{spawnSync}=require('node:child_process');
 const mk=spawnSync('mkfifo',[file],{encoding:'utf8'});assert.equal(mk.status,0,mk.stderr);
 const mod=require.resolve('../src/core/stock-intelligence-memory');
 const child=spawnSync(process.execPath,['-e',
  'const assert=require("node:assert/strict");assert.throws(()=>require('+JSON.stringify(mod)+').readStockMemory('+JSON.stringify(root)+',"600001"),/文件类型|普通JSON|证据文件/);'
 ],{encoding:'utf8',timeout:2500});
 assert.equal(child.status,0,child.error?.message||child.stderr);
}));
test('memory rejects adverse parent and nested provenance before research or persistence',()=>temp(root=>{
 const cases=[
  ['sourceConflict',true],['quoteSourceConflict',true],['quoteSourceConflict',null],['conflict','false'],
  ['evidenceStatus','conflict'],['quoteStatus','conflict'],['qualityStatus','withdrawn'],['status','revoked'],
  ['retractedAt',1],['withdrawn',true],['synthetic',true],['testSample',true]
 ];
 for(const [key,value] of cases)for(const place of ['stock','stockQuality','stockFeed','bar','barQuality','barFeed']){
  const f=fixture(30),b=f.stock.bars.at(-1);
  if(place==='stock')f.stock[key]=value;
  else if(place==='stockQuality')f.stock.quality={[key]:value};
  else if(place==='stockFeed')f.stock.feed={[key]:value};
  else if(place==='bar')b[key]=value;
  else if(place==='barQuality')b.quality={[key]:value};
  else b.feed={[key]:value};
  assert.throws(()=>analyze(f),/冲突/,place+':'+key);
  assert.throws(()=>appendSnapshot(root,{stock:f.stock,decisionAt:f.asOf}),/冲突/,place+':'+key);
 }
 assert.equal(fs.existsSync(path.join(root,'600001')),false);
 const normal=fixture(30),good=structuredClone(normal);
 good.stock.quality={quoteSourceConflict:false};good.stock.feed={sourceConflict:false};
 good.stock.bars.at(-1).quality={conflict:false};good.stock.bars.at(-1).quoteSourceConflict=false;
 assert.deepEqual(analyze(good),analyze(normal));
 assert.equal(appendSnapshot(root,{stock:good.stock,decisionAt:good.asOf}).revision,1);
}));
test('clock-only label revisions require review without rewriting the first score or leaking future corrections',t=>{
 let clock;t.mock.method(Date,'now',()=>clock);
 for(const field of ['knownAt','statusKnownAt','corporateActionKnownAt','limitKnownAt'])temp(root=>{
  const f=fixture(),forecast=analyze(f);clock=f.asOf;
  appendSnapshot(root,{stock:f.stock,forecast,decisionAt:clock});
  const next=fixture(131);clock=next.asOf;appendSnapshot(root,{stock:next.stock,decisionAt:clock});
  const cutoff=clock,initial=readStockMemory(root,'600001',{asOf:cutoff});
  assert.ok(initial.frozenPredictionOutcomes.length>=1,field);
  const equiv=structuredClone(next),bar=equiv.stock.bars.at(-1);
  const old=typeof bar[field]==='number'?bar[field]:Date.parse(bar[field]);
  bar[field]=typeof bar[field]==='number'?new Date(old).toISOString():old;
  clock+=1000;equiv.stock.observedAt=clock;appendSnapshot(root,{stock:equiv.stock,decisionAt:clock});
  assert.ok(readStockMemory(root,'600001').outcomeEvidenceReview.every(o=>!o.revisionConflictSeen),field);
  const changed=structuredClone(equiv);changed.stock.bars.at(-1)[field]=old+500;
  clock+=1000;changed.stock.observedAt=clock;appendSnapshot(root,{stock:changed.stock,decisionAt:clock});
  const result=readStockMemory(root,'600001');
  assert.deepEqual(result.frozenPredictionOutcomes,initial.frozenPredictionOutcomes);
  assert.ok(result.outcomeEvidenceReview.every(o=>o.revisionConflictSeen&&o.originalScorePreserved&&o.canTrain===false),field);
  assert.deepEqual(readStockMemory(root,'600001',{asOf:cutoff}),initial);
 });
});

test('A37/B25/L34/L35 memory rejects additional withdrawal and expiry clocks and re-sealed adverse observations',()=>temp(root=>{
 const f=fixture(30),args={stock:f.stock,decisionAt:f.asOf};
 for(const [k,v] of [['withdrawnAt',1],['expiredAt',1],['status','expired'],['expired',true]]){
  const wrong=structuredClone(f);wrong.stock.bars.at(-1).quality={[k]:v};
  assert.throws(()=>analyze(wrong),/冲突/);
  assert.throws(()=>appendSnapshot(root,{stock:wrong.stock,decisionAt:wrong.asOf}),/冲突/);
 }
 appendSnapshot(root,args);
 const file=path.join(root,'600001','000001.json'),original=fs.readFileSync(file,'utf8');
 for(const mutate of [e=>{e.stock.withdrawnAt=1;},e=>{e.stock.bars.at(-1).feed={expired:true};},e=>{e.stock.bars.at(-1).symbol='600002';}]){
  const e=JSON.parse(original);mutate(e);const raw=resealMemoryFixture(e);fs.writeFileSync(file,raw);
  assert.throws(()=>readStockMemory(root,'600001'),/完整性/);
  assert.throws(()=>appendSnapshot(root,args),/完整性/);
  assert.equal(fs.readFileSync(file,'utf8'),raw);
 }
 fs.writeFileSync(file,original);
 assert.throws(()=>appendSnapshot(root,args,()=>{throw Error('AUTH_REVOKED');}),/AUTH_REVOKED/);
 assert.equal(fs.readFileSync(file,'utf8'),original);
 assert.equal(appendSnapshot(root,args,()=>{}).reused,true);
}));


test('A37/B25/L34/L35 re-sealed stock memory rejects changed source identity and price basis',()=>temp(root=>{
 const f=fixture(30),args={stock:f.stock,decisionAt:f.asOf};
 appendSnapshot(root,args);
 const file=path.join(root,'600001','000001.json'),original=fs.readFileSync(file,'utf8');
 for(const mutate of [e=>{e.stock.code='600002';},e=>{e.stock.bars.at(-1).source='other-source';},
  e=>{e.stock.bars.at(-1).provider='other-provider';},e=>{e.stock.bars.at(-1).priceBasis='other-basis';}]){
  const e=JSON.parse(original);mutate(e);const raw=resealMemoryFixture(e);fs.writeFileSync(file,raw);
  assert.throws(()=>readStockMemory(root,'600001'),/完整性/);
  assert.throws(()=>appendSnapshot(root,args),/完整性/);
  assert.equal(fs.readFileSync(file,'utf8'),raw);
 }
 fs.writeFileSync(file,original);assert.equal(readStockMemory(root,'600001').totalRevisions,1);
}));

test('late outcomes enter the rolling baseline only at their first eligible cutoff',()=>{
 const f=fixture(130),bars=f.stock.bars;
 const cut=i=>Date.parse(bars[i].date+'T23:59:59.999+08:00');
 const labels=[];
 for(let i=0;i<bars.length;i++){
  const b=bars[i];b.open=10+i;b.close=b.open+1;b.high=b.close;b.low=b.open;
  if(i===55||i===93)b.statusKnownAt=cut(i+3);
 }
 // Monotone prices imply one state. Compute the slow reference by signal order.
 const errors=[];
 for(let i=20;i<bars.length-1;i++){
  if(bars.slice(i-20,i+1).some(b=>typeof b.statusKnownAt==='number'&&b.statusKnownAt>cut(i)))continue;
  const n=labels.filter(at=>at<=cut(i)).length;
  if(n>=20)errors.push(((n+1)/(n+2)-1)**2);
  labels.push(Math.max(...[bars[i],bars[i+1]].map(b=>typeof b.statusKnownAt==='number'?b.statusKnownAt:b.knownAt)));
 }
 const {direction}=analyze(f);
 assert.equal(direction.samples,labels.length);
 assert.equal(direction.outOfSample.evaluated,errors.length);
 assert.equal(direction.outOfSample.brier,errors.reduce((a,b)=>a+b,0)/errors.length);
 assert.equal(direction.outOfSample.baselineBrier,direction.outOfSample.brier);
});
