'use strict';
// STATE01 / SYS06. Exercise the actual pool and trend notification branches,
// not a direct logSignal call. Stop at the private in-memory send options.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const file=require.resolve('../server.js'),server=fs.readFileSync(file,'utf8');
const req=require('node:module').createRequire(file);
const journal=req('./src/core/production-signal-journal');
const freeze=req('./src/core/pick-producer-freeze');
const manifest=req('./src/core/signal-rule-manifest').buildSignalRuleSourceManifest(path.dirname(file));
const day='2026-11-13',at=Date.parse(day+'T10:00:00+08:00');
const plain=value=>JSON.parse(JSON.stringify(value));
function section(begin,end){
 const a=server.indexOf(begin),b=server.indexOf(end,a);assert.ok(a>=0&&b>a,begin);return server.slice(a,b);
}
const fn=name=>section('function '+name+'(','\n}\n')+'\n}';
const body=section('  const prev = S.prevPoolCodes;','  S.prevPoolCodes = new Set(picked')+
 '\n'+section('  const prevT = S.prevTrendCodes;','  S.trendRej = trendRej;');
function fixture(t,{brokenArchive=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-pool-original-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'observations'),picks=path.join(dir,'picks'),messages=[];
 let clock=at,writes=0;
 class Clock extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}}
 const producer=req('./src/server/assistant-intraday-producer').createAssistantIntradayProducer({
  readConfiguration:()=>({configured:false}),readHoldings:()=>[],readWatchlist:()=>[],clock:()=>clock});
 const c=vm.createContext({Date:Clock,Buffer,path,fs,__dirname:path.dirname(file),require:req,console:{log(){},error(){}},
  process:{env:{V6_SIGNAL_EVIDENCE_DIR:root,V6_NEWS_EVIDENCE_DIR:path.join(dir,'news')}},
  SignalEvidence:req('./src/core/signal-evidence-chain'),SignalJournal:brokenArchive?{appendEvidence(){throw Error('isolated writer');}}:journal,
  SIGNAL_RULE_SOURCE_MANIFEST:manifest,SIGNAL_RULE_SOURCE_HASH:manifest.fingerprint,
  S:{learn:{signals:[],buckets:{}},klines:new Map(),prevPoolCodes:new Set(['600001']),prevTrendCodes:new Set(['600002'])},
  PUSH_GOV:{total:0,codes:new Map(),lowProb:0,negEv:0,dropped:0,noScore:0},PUSH_GOV_RESERVE:.2,
  NO_SCORE_TYPES:new Set(),missingOf:()=>-1,_govCfg:key=>({pushCooldownMin:90,pushMaxPerCode:3})[key],
  pushMinProb:()=>55,pushMinProbEff:()=>55,pushMinProbPre:()=>45,pushQuota:()=>10,
  fusedProb:(_code,_name,_rows,_type,prob)=>({model:prob,prob:74,modelKind:'score',valueKind:'ranking-score',
   target:'ztToday',emp:null,empN:0,empDays:3,delta:0}),evGateOf:()=>({blocked:false,evaluated:'stats-unavailable'}),
  ztFollowOf:()=>null,govResetIfNewDay(){},savePushGov(){writes++;return true;},
  krowsOf:()=>[],ppTxt:String,todayStr:()=>day.replaceAll('-',''),probKindOf:()=>'score',
  isTradeDay:()=>true,pruneSignals(){},saveLearn(){return true;},tick(){},modDayTake:()=>true,modDayRelease(){},
  basisLine:()=>'',zt90Label:()=>'',pickLogic:()=>'',laLogic:()=>'',fuseLine:row=>'融合'+row._fz.prob,govFoot:()=>'',
  assistantIntradayProducer:()=>producer,
  enqueueIntradayMsg(text,options){
   const part=producer.capturePart(text,options);
   messages.push({text,part,send:c.intradaySendOptions(text,part.options,[part],false)});
  }});
 require('./helpers/news-known-empty-fixture').install(c);
 vm.runInContext(section('let signalRuleVersion;','// 存量迁移'),c);
 for(const name of ['reviewRecommendation','reviewSnapshotFields','govTake','govFilter','govTrim','modDayKeepOrDrop',
   'logSignal','freezeRecommendationRows','recommendationSendOptions','intradaySendOptions'])vm.runInContext(fn(name),c);
 const processRows=vm.runInContext('(function(picked,trend){\n'+body+'\n})',c);
 const publish=(producer,rows)=>freeze.freezeProducerPublication(picks,freeze.captureProducerPublication({producer,rows,sourceDay:day,
  strategyVersion:c.productionSignalVersion(),ruleFingerprint:manifest.fingerprint},{capturedAt:clock}),{now:clock,authorize:()=>true});
 const row=(code,patch={})=>({code,name:'测试股票',price:10,pct:1,quoteAt:clock-1000,receivedAt:clock-500,
  quoteSource:'eastmoney',mode:'public-live-unverified',canNotify:true,amount:2e8,tradeDate:day,risk:'原始风险提示',...patch});
 const read=(code,id)=>journal.readEvidence(root,{date:day,code,id}).records[0].evidence;
 return {c,processRows,messages,publish,row,read,writes:()=>writes,
  next(){clock+=1000;c.PUSH_GOV.codes.clear();c.PUSH_GOV.total=0;}};
}

test('pool and trend governance leave the producer rows intact and retain both original learning inputs and decisions',t=>{
 const x=fixture(t),pool=[x.row('000001',{score:90,paths:['温和连阳']})],
  trend=[x.row('000002',{trendScore:82,flags:['趋势条件'],ma5:9.8})],before=structuredClone([pool,trend]);
 const p=x.publish('candidate-pool',pool);
 x.processRows(pool,trend);
 const u=x.publish('trend-pool',trend);
 assert.equal(x.messages.length,1);
 assert.equal(x.writes(),2);assert.equal(x.c.PUSH_GOV.total,2);
 const {part,text,send}=x.messages[0];assert.match(text,/融合74/);assert.match(text,/趋势条件/);
 assert.deepEqual([pool,trend],before);
 assert.equal(part.reservation.undo.length,2);assert.equal(send.beforeSend().ok,true);
 for(const [i,event]of [p,u].entries()){
  const raw=before[i][0],sample=x.c.S.learn.signals[i],type=i?'trend':'pool';
  assert.equal(sample.type,type);assert.equal(sample.void,false);
  const evidence=x.read(raw.code,sample.signalId);
  assert.deepEqual(evidence.inputs.metrics.originalRecord,event.data.rows[0].raw);
  assert.deepEqual(evidence.inputs.metrics.originalRecord,raw);
  assert.equal(evidence.governanceEvidence.decision.reason,'RESERVATION_ALLOWED');
  assert.equal(evidence.governanceEvidence.model.fusedValue,74);assert.equal(evidence.risk.text,raw.risk);
  assert.equal(evidence.model.value,raw.score??raw.trendScore);
  assert.deepEqual(plain(part.sources[i]),{code:raw.code,type,triggerAt:sample.ts,quoteAt:raw.quoteAt,
   signalId:sample.signalId,strategyVersion:sample.strategyVersion,missing:[]});
  assert.deepEqual(plain(send.signalRefs[i]),{code:raw.code,type,ts:sample.ts,signalId:sample.signalId});
  assert.equal(part.options.recommendationRows[i].signalId,null,'participation inputs retain the existing identity');
  assert.equal(part.options.recommendationRows[i].type,null);
  assert.equal(part.options.signalRefs,undefined,'a private observation cannot add a public discovery URL');
  assert.doesNotMatch(JSON.stringify(sample),/entryRisk|candidateReceipt|positions|shares|cash|governanceEvidence/);
 }
});

test('a later same-day observation references itself while preserving the first learning sample',t=>{
 const x=fixture(t),first=x.row('000001',{score:90,paths:['温和连阳']});
 x.processRows([first],[]);
 const sample=plain(x.c.S.learn.signals[0]);x.next();
 const second=x.row('000001',{score:90,paths:['涨停基因']});x.processRows([second],[]);
 assert.equal(x.c.S.learn.signals.length,1);assert.deepEqual(plain(x.c.S.learn.signals[0]),sample);
 const ref=x.messages[1].send.signalRefs[0];
 assert.notEqual(ref.signalId,sample.signalId);assert.equal(ref.ts,at+1000);
 const e=x.read(second.code,ref.signalId);assert.equal(e.supersedes,sample.signalId);
 assert.deepEqual(e.inputs.metrics.originalRecord,second);
 assert.deepEqual(x.read(first.code,sample.signalId).inputs.metrics.originalRecord,first);
});

test('rejected and unarchived candidates cannot borrow notification references or mutate the public row',t=>{
 const x=fixture(t,{brokenArchive:true}),pool=[x.row('000001',{score:90,paths:['温和连阳']}),
  x.row('000002',{score:89,paths:['涨停基因'],canNotify:false})],before=structuredClone(pool);
 x.processRows(pool,[]);
 assert.deepEqual(pool,before);assert.equal(x.c.PUSH_GOV.total,1);assert.equal(x.c.PUSH_GOV.dropped,1);
 assert.equal(x.c.S.learn.signals.length,1);assert.equal(x.c.S.learn.signals[0].evidenceArchiveStatus,'unavailable');
 assert.equal(x.messages[0].part.sources[0].signalId,null);
 assert.equal(x.messages[0].send.signalRefs?.length??0,0);
});

for(const buffered of [false,true])test((buffered?'buffered':'immediate')+' private logs retain actual receipt IDs without modifying public text or plan inputs',t=>{
 const x=fixture(t),c=x.c,jobs=[],logs=[];
 Object.assign(c,{URL,INTRADAY:{buf:new Map(),parts:[],timer:null,firstAt:0,lastSent:buffered?at:0},
  INTRADAY_MIN_GAP:1000,armIntradayFlush(){},releaseIntradayEntry(){},logIntradaySubscriptionBlock(){},
  pushAll:(text,force,options)=>{jobs.push({text,options});return true;},_pushLast:null,
  prepareRecommendationDelivery:()=>({ok:false,kind:'later-revocation'}),govReleaseAll(){},
  pushLog:(status,text,info)=>logs.push({status,text,info})});
 for(const name of ['enqueueIntradayMsg','flushIntraday'])vm.runInContext(fn(name),c);
 x.processRows([x.row('000001',{score:90,paths:['温和连阳']})],[]);
 if(buffered){assert.equal(jobs.length,0);c.flushIntraday();}
 assert.equal(jobs.length,1);
 const {text,options}=jobs[0],id=x.c.S.learn.signals[0].signalId;
 assert.ok(!text.includes(id));assert.doesNotMatch(text,/发现依据|https?:/);
 assert.equal(options.recommendationRows[0].signalId,null);
 assert.deepEqual(plain(options.signalRefs),[{code:'000001',type:'pool',ts:at,signalId:id}]);
 assert.equal(options.poolObservationRefs,undefined);
 assert.equal(options.private,true);assert.equal(options.public,false);
 assert.equal(options.intradayProducer.sources[0].signalId,id);
 // Only the original denial branch can run. No delivery dependencies exist.
 vm.runInContext(fn('pushAll'),c);
 assert.equal(c.pushAll(text,false,options),false);
 assert.equal(logs.length,1);assert.match(logs[0].status,/不外发/);
 assert.deepEqual(plain(logs[0].info.extra.signalRefs),plain(options.signalRefs));
});

test('an adjacent or copied observation cannot be substituted into another queued message',t=>{
 const x=fixture(t),c=x.c;
 x.processRows([x.row('000001',{score:90,paths:['温和连阳']})],[]);
 x.next();
 x.processRows([x.row('000001',{score:90,paths:['涨停基因']})],[]);
 const [first,second]=x.messages;
 const refs=second.send.signalRefs,options={...second.part.options};
 for(const changed of [first.send.signalRefs,structuredClone(refs)]){
  const part=c.assistantIntradayProducer().capturePart(second.text,{...options,
   intradaySourceRows:second.part.rows,poolObservationRefs:changed});
  assert.equal(c.intradaySendOptions(second.text,part.options,[part],false).signalRefs?.length??0,0);
 }
});

for(const type of ['pool','trend','sector','similar'])test(type+' direct governance retains the actual input separate from its new review',t=>{
 const x=fixture(t),c=x.c;
 const row=x.row('000001',{score:90,paths:['温和连阳'],prob:90}),original=structuredClone(row);
 const [approved]=c.govFilter(type,[row]);
 assert.equal(approved,row);assert.equal(approved.governanceEvidence.decision.allow,true);
 assert.equal(approved._fz.prob,74);
 row.paths.push('后到的附加解释');
 const result=c.logSignal(type,row.code,row.name,row.price,row.score,c.learningSignalExtra(approved,{score:row.score,paths:original.paths}));
 const e=x.read(row.code,result.signalId);
 assert.deepEqual(e.inputs.metrics.originalRecord,original);
 assert.deepEqual(e.governanceEvidence,plain(approved.governanceEvidence));
 assert.equal(e.governanceEvidence.model.fusedValue,74);
 assert.equal(x.writes(),1);
});
