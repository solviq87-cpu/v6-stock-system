'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const Evidence=require('../src/core/signal-evidence-chain'),Journal=require('../src/core/production-signal-journal');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
const at=Date.parse('2026-11-12T10:00:00+08:00');
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
function root(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'signal-proof-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return path.join(dir,'private');}
const input=()=>({code:'000001',type:'大单快速流入',triggerAt:at,strategyVersion:'rules-v1',recordKind:'trigger',
 strategyDependencies:{status:'complete',files:[{path:'fixture.js',status:'known',sha256:'a'.repeat(64)}],fingerprint:'b'.repeat(64)},
 quote:{price:10,pct:1,quoteAt:at-1000,receivedAt:at,quoteSource:'eastmoney',canTrade:true},
 conditions:[{id:'flow',label:'资金增量',value:5e7,threshold:3e6,operator:'>',source:'rule-v1',updatedAt:at}],
 conditionCoverage:{status:'complete',scope:'fixture-single-rule',producers:['fixture'],covered:['flow'],missing:[]},
 inputs:{bars:[{date:'2026-11-11',close:10}],news:{originalEvidence:[{id:'announcement-1'}]},qualityEvidence:{canNotify:true}},
 model:{value:60,kind:'model-estimate',target:'ztToday',rankingValue:70,rankingKind:'ranking-score'},supportingReasons:['同一有效资金窗口增加'],opposingReasons:['非收益认证'],risk:{text:'风险',stopLoss:'9',invalidWhen:'触发条件失效'}});

test('schema1 evidence and paper intent detach and recursively freeze nested input',()=>{
 const signal={nested:{values:[1,2]}};
 const e=Evidence.createSignalEvidence({system:'fourteen-stock-pick',symbol:'600000.SH',signalDate:'2026-11-12',observedThrough:'2026-11-12',generatedAt:new Date(at).toISOString(),evaluatorVersion:'v1',source:'fixture',feedGate:{mode:'strict',status:'pass'},riskCheck:{status:'pass'},signal});
 signal.nested.values[0]=99;
 assert.equal(e.signal.nested.values[0],1);assert.ok(Object.isFrozen(e.signal.nested.values));
 assert.throws(()=>{e.signal.nested.values.push(3);},TypeError);
 const p=Evidence.bindPaperIntent(e,{symbol:e.symbol,signalDate:e.signalDate,side:'buy',quantity:100,limitPrice:10});
 assert.ok(Object.isFrozen(p.intent));assert.equal(Evidence.validateSignalEvidence(e).ok,true);
});
test('production evidence freezes exact rule, quote and model kinds without claiming calibrated probability',()=>{
 const raw=input(),e=Evidence.createProductionSignalEvidence(raw);
 raw.conditions[0].threshold=1;raw.inputs.bars[0].close=99;
 assert.equal(e.conditions[0].threshold,3e6);assert.equal(e.inputs.bars[0].close,10);
 assert.equal(e.model.kind,'model-estimate');assert.equal(e.model.value,60);assert.equal(e.model.rankingKind,'ranking-score');assert.equal(e.model.rankingValue,70);assert.equal(e.model.calibrationCertified,false);assert.equal(e.model.target,'ztToday');assert.equal(e.canTrade,false);
 assert.equal(e.status,'recorded');assert.equal(Evidence.validateProductionSignalEvidence(e).ok,true);
 assert.ok(Object.isFrozen(e.inputs.bars[0]));
});
test('unknown or future evidence is recorded as partial rather than filled from trigger time',()=>{
 const raw=input();raw.quote={price:10};raw.conditions=[];raw.strategyVersion='';raw.inputs={};raw.risk={};
 const e=Evidence.createProductionSignalEvidence(raw);
 assert.equal(e.quote.quoteAt,null);assert.equal(e.quote.receivedAt,null);assert.equal(e.quote.quoteSource,'');
 assert.equal(e.status,'partial');assert.ok(e.missingReasons.includes('UNKNOWN_STRATEGY_VERSION'));
 assert.ok(e.missingReasons.includes('INCOMPLETE_TRIGGER_CONDITIONS'));assert.equal(e.canTrade,false);
 const future=Evidence.createProductionSignalEvidence({...input(),quote:{...input().quote,quoteAt:at+1}});
 assert.ok(future.missingReasons.includes('UNKNOWN_OR_INVALID_ORIGINAL_QUOTE'));
});
test('strategy changes and later triggers create distinct immutable identities',()=>{
 const first=Evidence.createProductionSignalEvidence(input());
 assert.equal(Evidence.createProductionSignalEvidence(input()).signalId,first.signalId);
 assert.notEqual(Evidence.createProductionSignalEvidence({...input(),strategyVersion:'v2'}).signalId,first.signalId);
 assert.notEqual(Evidence.createProductionSignalEvidence({...input(),triggerAt:at+1}).signalId,first.signalId);
 assert.equal(Evidence.validateProductionSignalEvidence({...first,model:{...first.model,value:99}}).ok,false);
});
test('private journal is durable, append-only and idempotent after a fresh module load',t=>{
 const dir=root(t),e=Evidence.createProductionSignalEvidence(input());
 assert.equal(Journal.appendEvidence(dir,e,{clock:()=>at}).reused,false);
 const file=path.join(dir,'2026-11-12','000001',e.signalId+'.json'),bytes=fs.readFileSync(file);
 assert.equal(Journal.appendEvidence(dir,e,{clock:()=>at+1000}).reused,true);
 assert.deepEqual(fs.readFileSync(file),bytes);
 assert.equal(fs.statSync(dir).mode&0o077,0);assert.equal(fs.statSync(file).mode&0o077,0);
 delete require.cache[require.resolve('../src/core/production-signal-journal')];
 const reopened=require('../src/core/production-signal-journal').readEvidence(dir,{date:'2026-11-12',code:'000001',id:e.signalId});
 assert.equal(reopened.records[0].evidence.conditions[0].threshold,3e6);
 const later=Evidence.createProductionSignalEvidence({...input(),triggerAt:at+5000,supersedes:e.signalId});
 Journal.appendEvidence(dir,later,{clock:()=>at+5000});
 const history=Journal.readEvidence(dir,{date:'2026-11-12',code:'000001'});
 assert.equal(history.total,2);assert.equal(history.records[0].evidence.supersedes,e.signalId);
 assert.deepEqual(fs.readFileSync(file),bytes);
});
test('journal rejects tampering and missing identities without rebuilding old evidence',t=>{
 const dir=root(t),e=Evidence.createProductionSignalEvidence(input());Journal.appendEvidence(dir,e,{clock:()=>at});
 const file=path.join(dir,'2026-11-12','000001',e.signalId+'.json'),saved=JSON.parse(fs.readFileSync(file));
 saved.evidence.quote.price=999;fs.writeFileSync(file,JSON.stringify(saved));
 assert.throws(()=>Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:e.signalId}),/完整性/);
 assert.throws(()=>Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:'a'.repeat(64)}));
});
test('journal refuses public, symlink and invalid query paths',t=>{
 const dir=root(t),e=Evidence.createProductionSignalEvidence(input());
 assert.throws(()=>Journal.appendEvidence(path.join(path.dirname(dir),'public'),e,{clock:()=>at}),/公开/);
 fs.mkdirSync(dir,{mode:0o700});const link=dir+'-link';fs.symlinkSync(dir,link);
 assert.throws(()=>Journal.appendEvidence(link,e,{clock:()=>at}),/符号链接/);
 assert.throws(()=>Journal.readEvidence(dir,{date:'2026-02-30',code:'000001'}));
 assert.throws(()=>Journal.readEvidence(dir,{date:'2026-11-12',code:'../x'}));
 assert.throws(()=>Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:'../../private'}));
});
function serverContext(dir){
 let now=at,saves=0;
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const context=vm.createContext({Date:Clock,SignalEvidence:Evidence,SignalJournal:Journal,path,fs,__dirname:path.resolve(__dirname,'..'),
   SIGNAL_RULE_SOURCE_HASH:'fixture-loaded-source',SIGNAL_RULE_SOURCE_MANIFEST:require('../src/core/signal-rule-manifest').buildSignalRuleSourceManifest(path.resolve(__dirname,'..')),
   process:{env:{V6_SIGNAL_EVIDENCE_DIR:dir,V6_NEWS_EVIDENCE_DIR:path.join(dir,'news-evidence')}},require:module=>module.startsWith('./')?require(path.resolve(__dirname,'..',module)):require(module),
   console:{error(){},log(){}},S:{learn:{signals:[],buckets:{}}},
   fusedProb:()=>({prob:74,model:60,emp:100,la:null,delta:0,valueKind:'ranking-score',target:'ztToday'}),
   todayStr:()=> '20261112',krowsOf:()=>[],probKindOf:()=> 'score',isTradeDay:()=>true,pruneSignals(){},
   saveLearn(){saves++;},tick(){}});
 vm.runInContext(section('let signalRuleVersion;','// 存量迁移'),context);
 vm.runInContext(section('const NEWS_EVIDENCE_ROOT=','const HOLIDAY_BUF_CAP'),context);
 require('./helpers/news-known-empty-fixture').install(context,{knownEmpty:false});
 vm.runInContext(section('function logSignal(','// 样本库剪枝'),context);
 for(const name of ['reviewRecommendation','reviewedRows','reviewSnapshotFields','freezeRecommendationRows','recommendationSendOptions','prepareRecommendationDelivery']){
  const start=source.indexOf('function '+name+'('),end=source.indexOf('\n}\n',start)+2;
  vm.runInContext(source.slice(start,end),context);
 }
 return {c:context,set:value=>{now=value;},saves:()=>saves};
}
function newsInput(extra={}){
 return {schemaVersion:1,source:'local-fixture-source',eventId:'news-event',sourceRevisionId:'edition-1',kind:'original',supersedes:null,
  url:'https://example.test/source',title:'原始来源声明',body:'已收到的原始正文',bodyScope:'declared-body',securities:['000001'],
  publishedAt:at-60000,receivedAt:at-4000,revisedAt:null,...extra};
}
test('real logSignal binds the journal version known at capture and later revisions never rewrite the old archive',t=>{
 const dir=root(t),{c,set}=serverContext(dir),news=require('../src/core/news-evidence-journal'),newsRoot=path.join(dir,'news-evidence');
 const firstNews=news.appendBatch(newsRoot,[newsInput(),newsInput({eventId:'other-security',securities:['000002']})],{now:at-3000}).results[0];
 const first=c.logSignal('pool','000001','测试',10,50,{paths:['旧关键词原分类'],strategyVersion:'v1'});
 const file=path.join(dir,'2026-11-12','000001',first.signalId+'.json'),bytes=fs.readFileSync(file);
 const one=Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:first.signalId}).records[0].evidence;
 assert.equal(one.inputs.news.originalEvidence[0].eventHash,firstNews.eventHash);
 assert.equal(one.inputs.news.originalEvidence[0].bodyHash,news.normalize(newsInput(),{now:at}).bodyHash);
 assert.equal(one.inputs.news.originalEvidence[0].recordedAt,at-3000);
 assert.equal(one.inputs.news.binding.association,'same-security-context');assert.equal(one.inputs.news.binding.versions.length,1);
 assert.equal(one.inputs.news.binding.asOfSequence,2);assert.equal(one.supportingReasons[0],'旧关键词原分类');
 const latest=news.appendBatch(newsRoot,[newsInput({kind:'revised',sourceRevisionId:'edition-2',supersedes:firstNews.eventHash,
  body:'事后修订正文',receivedAt:at+3000,revisedAt:at+2000})],{now:at+4000}).results[0];
 set(at+5000);const second=c.logSignal('pool','000001','测试',12,80,{paths:['同类事后观察']});
 const two=Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:second.signalId}).records[0].evidence;
 assert.equal(two.inputs.news.originalEvidence[0].eventHash,latest.eventHash);
 assert.equal(two.inputs.news.binding.versions[0].eligibleForResearchSupport,false);
 assert.deepEqual(two.inputs.news.binding.versions[0].issues,['SUPERSEDED']);
 assert.deepEqual(fs.readFileSync(file),bytes);
 delete require.cache[require.resolve('../src/core/production-signal-journal')];
 const reopened=require('../src/core/production-signal-journal').readEvidence(dir,{date:'2026-11-12',code:'000001',id:first.signalId});
 assert.equal(reopened.records[0].evidence.inputs.news.originalEvidence[0].eventHash,firstNews.eventHash);
 assert.equal(c.S.learn.signals.length,1);assert.equal(c.S.learn.signals[0].price,10);
});
test('real capture stays partial for missing, damaged and summary archives and refuses caller supplied originals',t=>{
 const dir=root(t),{c}=serverContext(dir),news=require('../src/core/news-evidence-journal'),newsRoot=path.join(dir,'news-evidence');
 const record={ts:at,code:'000001',type:'pool',price:10,prob:50};
 const capture=()=>c.captureProductionSignal(record,{price:10},[],{news:{goodHit:true,originalEvidence:[{forged:true}]}});
 let signal=capture();assert.equal(signal.evidenceArchiveStatus,'archived');
 let saved=Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:signal.signalId}).records[0].evidence;
 assert.equal(saved.inputs.news.originalEvidence,null);assert.equal(saved.inputs.news.goodHit,true);assert.equal(saved.status,'partial');
 assert.ok(saved.missingReasons.includes('NEWS_ORIGINAL_EVIDENCE_NOT_FROZEN'));
 news.appendBatch(newsRoot,[newsInput({bodyScope:'provider-summary',publishedAt:null})],{now:at-3000});
 signal=capture();saved=Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:signal.signalId}).records[0].evidence;
 assert.equal(saved.inputs.news.originalEvidence,null);assert.equal(saved.inputs.news.binding.versions[0].publishedAt,null);
 assert.equal(saved.inputs.news.binding.versions[0].bodyScope,'provider-summary');assert.ok(saved.inputs.news.binding.reasons.includes('SUMMARY_ONLY'));
 fs.writeFileSync(path.join(newsRoot,'000001.json'),'{damaged');
 signal=capture();saved=Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:signal.signalId}).records[0].evidence;
 assert.equal(saved.inputs.news.originalEvidence,null);assert.equal(saved.inputs.news.binding.status,'partial');
 assert.equal(signal.evidenceArchiveStatus,'archived');assert.equal(saved.status,'partial');
});
test('legacy schema2 archives retain their original hash and bytes after news binding is introduced',t=>{
 const dir=root(t),legacyInput=input();legacyInput.inputs.news={originalEvidence:null};
 const legacy=Evidence.createProductionSignalEvidence(legacyInput);
 Journal.appendEvidence(dir,legacy,{clock:()=>at});
 const file=path.join(dir,'2026-11-12','000001',legacy.signalId+'.json'),bytes=fs.readFileSync(file);
 const {c,set}=serverContext(dir);set(at+1000);c.logSignal('pool','000001','测试',12,80);
 const original=Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:legacy.signalId}).records[0].evidence;
 assert.equal(original.schemaVersion,2);assert.equal(original.evidenceFingerprint,legacy.evidenceFingerprint);
 assert.equal(Object.hasOwn(original.inputs.news,'binding'),false);assert.equal(Evidence.validateProductionSignalEvidence(original).ok,true);
 assert.deepEqual(fs.readFileSync(file),bytes);
});
test('real logSignal retains the first daily sample and appends later observations with explicit lineage',t=>{
 const dir=root(t),{c,set,saves}=serverContext(dir);
 const first=c.logSignal('pool','000001','测试',10,50,{paths:['first'],strategyVersion:'v1'});
 const original=JSON.parse(JSON.stringify(c.S.learn.signals[0]));
 set(at+5000);const second=c.logSignal('pool','000001','测试',12,80,{paths:['later'],strategyVersion:'v2'});
 assert.equal(c.S.learn.signals.length,1);assert.deepEqual(JSON.parse(JSON.stringify(c.S.learn.signals[0])),original);
 assert.equal(saves(),1);assert.notEqual(first.signalId,second.signalId);
 const history=Journal.readEvidence(dir,{date:'2026-11-12',code:'000001'});
 assert.equal(history.total,2);assert.equal(history.records[0].evidence.supersedes,first.signalId);
 assert.equal(history.records[1].evidence.quote.price,10);assert.equal(history.records[0].evidence.quote.price,12);
 assert.equal(history.records[0].evidence.strategyVersion,'v2');
});
test('legacy daily samples keep unknown version/time instead of acquiring today evaluator metadata',t=>{
 const dir=root(t),{c}=serverContext(dir),legacy={date:'20261112',type:'pool',code:'000001',ts:at-1000,price:9,prob:40,paths:['legacy']};
 c.S.learn.signals=[legacy];const before=JSON.stringify(legacy);
 c.logSignal('pool','000001','测试',12,80,{paths:['new']});
 assert.equal(JSON.stringify(legacy),before);assert.equal(legacy.strategyVersion,undefined);assert.equal(legacy.signalId,undefined);
 const observation=Journal.readEvidence(dir,{date:'2026-11-12',code:'000001'}).records[0].evidence;
 assert.equal(observation.supersedes,null);assert.equal(observation.inputs.metrics.legacyParent.price,undefined);
 assert.equal(observation.inputs.metrics.legacyParent.ts,at-1000);
});
test('a later auction calibration marker belongs to its new observation and cannot rewrite the original sample',t=>{
 const dir=root(t),{c,set}=serverContext(dir);c.logSignal('auczt','000001','测试',10,9);
 const before=JSON.stringify(c.S.learn.signals[0]);set(at+5000);const later=c.logSignal('auczt','000001','测试',12,18,{cal:'h2'});
 assert.equal(JSON.stringify(c.S.learn.signals[0]),before);assert.equal(c.S.learn.signals[0].cal,undefined);
 const observation=Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:later.signalId}).records[0].evidence;
 assert.equal(observation.inputs.metrics.cal,'h2');assert.equal(observation.quote.price,12);
});
test('actual tick freezes a causal funds condition, raw provenance and archive before enqueue',async t=>{
 const dir=root(t),{c}=serverContext(dir);
 const news=require('../src/core/news-evidence-journal');
 const newsVersion=news.appendBatch(path.join(dir,'news-evidence'),[newsInput()],{now:at-3000}).results[0];
 const stock={code:'000001',name:'测试',price:10,pct:1,mainPct:2,mainInflow:12e7,floatCap:1e10,
   quoteSource:'eastmoney',quoteAt:at-1000,receivedAt:at,canTrade:true,mode:'public-live-unverified',canNotify:true,amount:2e8,
   fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',fundsRetrievedAt:at,fundsSourceTimestamp:at-300};
 Object.assign(c,{PAPER:{pool:{positions:{}},pre:{positions:{}}},monitorCodes:[],
   em:{fetchBatchSnapshot:async()=>[stock]},ingestPx(){},numNeutral:(_,v)=>v,sectorZTCountFor:()=>0,numGapRaw:()=>2,
   calibratedProb:v=>v,probThreshold:()=>.9,riseProbOf:()=>70,riskNoteOf:()=> '风险需复核',stopRefOf:()=> '9',
   isStrongAlert:()=>false,modDayTake:()=>true,govTake:()=>({ok:true}),auctionPhase:()=>0,dataCapOf:()=>200,sseSend(){},
   enqueueIntraday:rows=>{c.enqueued=rows;},A:{limitUpProbability:()=>.5,isNearLimitUp:()=>false}});
 Object.assign(c.S,{loop:{running:false,tickCount:0},candidatePool:[{code:'000001'}],sectors:[],stocks:[],inflowHistory:new Map(),klines:new Map(),
   news:{goodCodes:new Set(),badCodes:new Set(),goodAll:[]},fastinRepeat:new Map(),lastPush:new Map(),pushCount:new Map(),signals:[]});
 vm.runInContext(section('function fundsNumber(','const { analyzeShortline }'),c);
 vm.runInContext(section('function countStreak(h)','function sectorZTCountFor('),c);
 c.S.inflowHistory.set('000001',Array.from({length:11},(_,i)=>c.fundsHistoryObservation({...stock,mainInflow:(i+1)*1e7,fundsRetrievedAt:at-(11-i)*5000,fundsSourceTimestamp:at-(11-i)*5000-300},at-(11-i)*5000)));
 vm.runInContext(section('const observeFastStockMoves =','\nfunction countStreak(h)'),c);
 await c.tick();assert.equal(c.S.loop.lastError,null);
 assert.equal(c.enqueued.length,1);const signal=c.enqueued[0];
 const liveAt=t=>require("../src/core/intraday-discoveries").signalStreamPayload([signal],"public",t).items.length;
 assert.equal(liveAt(at),1);assert.equal(liveAt(signal.quoteAt+15000),1);assert.equal(liveAt(signal.quoteAt+15001),0);
 // Archive completeness does not replace the original quote gate.
 for(const patch of [{partial:true},{evidenceStatus:'partial'},{canNotify:false},{price:11},{quoteAt:at-900},{validUntil:at-1}]){
  const changed={...signal,originalQuote:{...signal.originalQuote,...patch}};
  assert.equal(require('../src/core/intraday-discoveries').signalStreamPayload([changed],'public',at).items.length,0);
 }
 assert.equal(signal.type,'大单快速流入');assert.equal(signal.quoteAt,stock.quoteAt);assert.equal(signal.quoteSource,'eastmoney');
 assert.equal(signal.conditionEvidence.find(x=>x.id==='fast-flow').threshold,3e6);
 assert.equal(signal.evidenceArchiveStatus,'archived');assert.ok(Object.isFrozen(signal.conditionEvidence));
 const frozen=Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:signal.signalId}).records[0].evidence;
 assert.equal(frozen.inputs.news.originalEvidence[0].eventHash,newsVersion.eventHash);
 assert.equal(frozen.inputs.news.goodHit,false);assert.equal(frozen.inputs.news.binding.association,'same-security-context');
 assert.equal(frozen.recordKind,'trigger');assert.equal(frozen.inputs.funds.length,12);assert.equal(frozen.inputs.metrics.delta,11e7);
 assert.equal(frozen.model.value,50);assert.equal(frozen.model.target,'ztToday');assert.equal(frozen.model.kind,'model-estimate');
 assert.equal(frozen.riseModel.value,70);assert.equal(frozen.riseModel.target,'up3Next');assert.equal(frozen.riseModel.source,'riseProbOf');
 assert.equal(frozen.model.rankingValue,74);assert.equal(frozen.model.rankingKind,'ranking-score');assert.ok(frozen.risk.invalidWhen);
 stock.quoteAt=0;stock.price=99;assert.equal(frozen.quote.price,10);assert.equal(signal.price,10);
});
test('new immutable identities are required for a matching delivery; legacy references remain legacy only',()=>{
 const {dashboardView}=require('../src/core/dashboard-view'),signal={code:'000001',type:'趋势票',ts:at,signalId:'a'.repeat(64)};
 const project=ref=>dashboardView({signals:[signal]},null,at+1000,{pushLog:[{ts:at+100,status:'✅ 已送达',extra:{codes:['000001'],signalRefs:[ref]}}]}).pushes.items[0];
 const legacy={code:signal.code,type:signal.type,ts:at};
 assert.notEqual(project(legacy).stage,'sent');assert.notEqual(project({...legacy,signalId:'b'.repeat(64)}).stage,'sent');
 assert.equal(project({...legacy,signalId:signal.signalId}).stage,'sent');
});
test('real recommendation wrapper freezes its own original row and leaves unavailable rule thresholds unknown',t=>{
 const dir=root(t),{c}=serverContext(dir),row={code:'000001',price:12,score:88,paths:['first'],quoteSource:'fixture',quoteAt:at-1000,receivedAt:at,canNotify:false};
 const observed=c.logSignal('pool',row.code,'测试',row.price,row.score,c.learningSignalExtra(row,{paths:row.paths}));
 row.score=0;row.paths.push('changed');
 const frozen=Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:observed.signalId}).records[0].evidence;
 assert.equal(frozen.inputs.metrics.originalRecord.score,88);assert.deepEqual(frozen.inputs.metrics.originalRecord.paths,['first']);
 assert.deepEqual(JSON.parse(JSON.stringify(c.S.learn.signals[0].paths)),['first']);
 assert.equal(frozen.conditions.length,0);assert.ok(frozen.missingReasons.includes('INCOMPLETE_TRIGGER_CONDITIONS'));
 assert.equal(frozen.inputs.qualityEvidence.canNotify,false);
});
test('actual archive failure is explicit and never overwrites the first sample',t=>{
 const dir=root(t),{c}=serverContext(dir);fs.mkdirSync(dir,{mode:0o755});fs.chmodSync(dir,0o755);
 const first=c.logSignal('pool','000001','测试',10,50);
 assert.equal(first.evidenceArchiveStatus,'unavailable');assert.equal(fs.readdirSync(dir).length,0);
 const original=JSON.stringify(c.S.learn.signals[0]);c.logSignal('pool','000001','测试',12,80);
 assert.equal(JSON.stringify(c.S.learn.signals[0]),original);
 const failed=c.captureProductionSignal({ts:at,code:'000001',type:'pool',prob:50,ruleInputs:{text:'x'.repeat(600*1024)}},{},[],{metrics:{text:'x'.repeat(600*1024)}});
 assert.equal(failed.signalId,null);assert.equal(failed.evidenceStatus,'unavailable');
});
test('actual batch sender carries immutable IDs only for selected signals without any external dispatch',()=>{
 const first={code:'000001',name:'正常股票',price:10,quoteAt:at-1000,receivedAt:at,quoteSource:'vendor-original',mode:'public-live-unverified',canNotify:true,amount:1e8,type:'趋势票',ts:at,signalId:'a'.repeat(64)},omitted={code:'000002',type:'大单快速流入',ts:at,signalId:'b'.repeat(64)},logs=[];
 class Clock extends Date{constructor(...args){super(...(args.length?args:[at+1000]));}static now(){return at+1000;}}
 const context=vm.createContext({Date:Clock,require:module=>module.startsWith('./')?require(path.resolve(__dirname,'..',module)):require(module),INTRADAY:{buf:new Map(),parts:[],firstAt:at},
  INTRADAY_MAX_ITEMS:1,ALERT_RANK:{},alertScore:()=>0,buildAlertsReport:()=> '000001',
  redactSecrets:x=>x,extractStockCodes:()=>['000001'],inManualPush:()=>false,isReplica:()=>true,
  pushLog:(status,title,data)=>logs.push({status,title,...data}),console:{log(){}},sseSendEdit(){},_pushLast:null});
 require('./helpers/news-known-empty-fixture').install(context);
 for(const name of ['reviewRecommendation','reviewedRows','reviewSnapshotFields','freezeRecommendationRows','recommendationSendOptions','prepareRecommendationDelivery','govReleaseAll','modDayRelease','pushAll']){
  const start=source.indexOf('function '+name+'('),end=source.indexOf('\n}\n',start)+2;
  assert.ok(start>=0&&end>start);vm.runInContext(source.slice(start,end),context);
 }
 require('./helpers/intraday-producer-fixture').install(context);context.enqueueIntraday([first,omitted]);
 context.flushIntraday();assert.equal(logs.length,1);assert.deepEqual(JSON.parse(JSON.stringify(logs[0].extra.signalRefs)),[{code:first.code,type:first.type,ts:first.ts,signalId:first.signalId}]);
});

test('actual learning signal projection retains original quote vetoes through the existing archive consumer',t=>{
 const dir=root(t),{c}=serverContext(dir);
 const row={code:'000001',name:'fixture',price:10,quoteAt:at-1000,receivedAt:at,quoteSource:'eastmoney',quoteFreshness:'recent-unverified',canTrade:true,canNotify:true};
 const cases=[
  {sourceConflict:true},{quoteSourceConflict:true},{quoteStatus:'conflict'},{quoteMode:'historical-import'},
  {retracted:true},{simulated:true},{readOnlyBackup:true},{imported:true},{tradable:false},{suspended:true}
 ];
 for(const patch of cases){
  const extra=c.learningSignalExtra({...row,...patch});
  for(const [key,value] of Object.entries(patch))assert.equal(extra.quoteEvidence[key],value);
  const r=c.captureProductionSignal({ts:at,code:row.code,type:'pool',name:row.name,price:10,prob:50},extra.quoteEvidence,[]);
  assert.equal(r.evidenceArchiveStatus,'archived');
  const e=Journal.readEvidence(dir,{date:'2026-11-12',code:row.code,id:r.signalId}).records[0].evidence;
  assert.equal(e.status,'partial');
  assert.ok(e.missingReasons.includes('CONTRADICTORY_OR_FORBIDDEN_ORIGINAL_QUOTE'));
  assert.ok(e.quote.negativeEvidence.length);
  assert.equal(e.canTrade,false);assert.equal(e.model.calibrationCertified,false);
 }
 const extra=c.learningSignalExtra(row);
 const clean=c.captureProductionSignal({ts:at,code:row.code,type:'pool',price:10,prob:50},extra.quoteEvidence,[]);
 const e=Journal.readEvidence(dir,{date:'2026-11-12',code:row.code,id:clean.signalId}).records[0].evidence;
 assert.equal(Object.hasOwn(e.quote,'negativeEvidence'),false);
});

test('only factory-sealed evidence reuses a successful integrity fingerprint',t=>{
 const crypto=require('node:crypto');
 const original=crypto.createHash;
 const record=Evidence.createProductionSignalEvidence(input());
 let fingerprints=0;
 t.mock.method(crypto,'createHash',function(...args){fingerprints++;return original.apply(this,args);});
 assert.equal(Evidence.validateProductionSignalEvidence(record).ok,true);
 assert.equal(Evidence.validateProductionSignalEvidence(record).ok,true);
 assert.equal(fingerprints,1,'same immutable factory record needs one full verification');
 const detached=structuredClone(record);
 assert.equal(Evidence.validateProductionSignalEvidence(detached).ok,true);
 assert.equal(Evidence.validateProductionSignalEvidence(detached).ok,true);
 assert.equal(fingerprints,3,'deserialized records are fully verified on each read');
 detached.quote.price=11;
 assert.equal(Evidence.validateProductionSignalEvidence(detached).ok,false);
 assert.equal(fingerprints,4,'a prior successful read cannot hide later mutation');
 const frozenCopy=Object.freeze(structuredClone(record));
 assert.equal(Evidence.validateProductionSignalEvidence(frozenCopy).ok,true);
 frozenCopy.quote.price=12;
 assert.equal(Evidence.validateProductionSignalEvidence(frozenCopy).ok,false);
 assert.equal(fingerprints,6,'a frozen outer object cannot certify mutable children');
 assert.equal(record.quote.price,10);
 assert.equal(record.canTrade,false);
});

test('fingerprint reuse preserves semantic review and archived tamper detection',t=>{
 const record=Evidence.createProductionSignalEvidence(input()),dir=root(t);
 const before=Evidence.reviewProductionSignalEvidence(record);
 Journal.appendEvidence(dir,record,{clock:()=>at});
 assert.deepEqual(Evidence.reviewProductionSignalEvidence(record),before);
 const file=path.join(dir,'2026-11-12','000001',record.signalId+'.json');
 const stored=JSON.parse(fs.readFileSync(file,'utf8'));
 const read=Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:record.signalId}).records[0];
 assert.equal(read.evidence.quote.price,10);
 read.evidence.quote.price=13;
 assert.equal(Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:record.signalId}).records[0].evidence.quote.price,10);
 stored.evidence.quote.price=14;
 fs.writeFileSync(file,JSON.stringify(stored));
 assert.throws(()=>Journal.readEvidence(dir,{date:'2026-11-12',code:'000001',id:record.signalId}),/完整性/);
 assert.equal(before.canTrade,false);
 assert.equal(before.providerVerified,false);
});

test('SYS16 concurrent signal receipt returns one new write and one verified reuse',t=>{
 const dir=root(t),e=Evidence.createProductionSignalEvidence(input());
 const link=fs.linkSync;
 let winner;
 t.mock.method(fs,'linkSync',(from,to)=>{
  winner=JSON.parse(require('node:child_process').execFileSync(process.execPath,['-e',`
   const j=require(process.argv[1]),e=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
   console.log(JSON.stringify(j.appendEvidence(process.argv[2],e,{clock:()=>e.triggerAt+1})));
  `,require.resolve('../src/core/production-signal-journal'),dir],{input:JSON.stringify(e),timeout:10000}));
  return link(from,to);
 });
 const second=Journal.appendEvidence(dir,e,{clock:()=>at+2});
 assert.equal(winner.reused,false);
 assert.deepEqual(second,{...winner,reused:true});
 const history=Journal.readEvidence(dir,{date:'2026-11-12',code:e.code});
 assert.equal(history.total,1);
 assert.equal(history.records[0].recordedAt,at+1);
 assert.deepEqual(fs.readdirSync(path.join(dir,'2026-11-12',e.code)),[e.signalId+'.json']);
});

test('SYS16 concurrent signal receipt rejects a valid archive for a different signal at the destination',t=>{
 const dir=root(t),e=Evidence.createProductionSignalEvidence(input());
 const other=Evidence.createProductionSignalEvidence({...input(),triggerAt:at+5000});
 Journal.appendEvidence(dir,other,{clock:()=>at+5000});
 const link=fs.linkSync;
 t.mock.method(fs,'linkSync',(from,to)=>{
  link(path.join(path.dirname(to),other.signalId+'.json'),to);
  return link(from,to);
 });
 assert.throws(()=>Journal.appendEvidence(dir,e,{clock:()=>at+6000}),/标识冲突/);
});

test('learning veto retains the original identity for review and excludes the observation from learning',t=>{
 const dir=root(t),{c}=serverContext(dir);
 let n=0;
 function run(patch,change,expectedVoid){
  const code=String(++n).padStart(6,'0'),row={code,price:10,pct:1,quoteAt:at-800,receivedAt:at-500,
    quoteSource:'eastmoney',quoteFreshness:'recent-unverified',canTrade:true,canNotify:true,...patch};
  const extra=c.learningSignalExtra(row);
  change?.(row);
  const result=c.logSignal('pool',code,'测试',10,55,extra);
  const stored=c.S.learn.signals.at(-1);
  assert.equal(stored.signalId,result.signalId);
  assert.equal(stored.void,expectedVoid,code);
  const receipt=Journal.readEvidence(dir,{date:'2026-11-12',code,id:result.signalId}).records[0].evidence;
  assert.equal(receipt.signalId,result.signalId);
  assert.equal(receipt.canTrade,false);
  assert.equal(stored.voidReason,expectedVoid?'ORIGINAL_QUOTE_NOT_ELIGIBLE':undefined);
  if(expectedVoid){
   assert.equal(receipt.inputs.qualityEvidence.canTrade,false);
   assert.equal(receipt.inputs.qualityEvidence.canNotify,false);
  }
 }
 run({firstKnownAt:at+1},null,true);
 run({quality:{revoked:true}},q=>{q.quality.revoked=false;},true);
 run({feed:{}},q=>{q.feed.withdrawn=true;},true);
 run({},q=>{q.code='600000';},true);
 run({},q=>{q.price=11;},true);
 run({canNotify:false},null,false);
 run({quoteAt:at-16500,quoteFreshness:'stale',quoteMissingReason:'stale',baseAnalysisAllowed:true,canTrade:false,canNotify:false},null,false);
 run({quoteAt:at-16500,quoteFreshness:'stale',quoteMissingReason:'stale',baseAnalysisAllowed:true,canTrade:false,canNotify:false,feed:{revoked:true}},null,true);
});
