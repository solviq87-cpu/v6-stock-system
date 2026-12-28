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
 '\n'+section('  const prevT = S.prevTrendCodes;','  S.trendRej = trendRej;')+'\n'+section('  return finishWithheld();','  } finally { factors.end();strategies.end(); }');
function fixture(t,{brokenArchive=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-pool-original-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'observations'),picks=path.join(dir,'picks'),messages=[];
 let clock=at,writes=0;
 class Clock extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}}
 const producer=req('./src/server/assistant-intraday-producer').createAssistantIntradayProducer({
  readConfiguration:()=>({configured:false}),readHoldings:()=>[],readWatchlist:()=>[],clock:()=>clock});
 const c=vm.createContext({Date:Clock,Buffer,path,fs,__dirname:path.dirname(file),require:req,console:{log(){},error(){}},
  isReplica:()=>false,scanIsCurrent:()=>true,process:{env:{V6_SIGNAL_EVIDENCE_DIR:root,V6_NEWS_EVIDENCE_DIR:path.join(dir,'news')}},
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
 const denied=code=>journal.readEvidence(path.join(root,'pool-notices'),{date:day,code});
 const normal=code=>journal.readEvidence(root,{date:day,code});
 return {c,processRows,messages,publish,row,read,denied,normal,root,writes:()=>writes,
  next(){clock+=1000;c.PUSH_GOV.codes.clear();c.PUSH_GOV.total=0;}};
}

test('pool and trend governance leave the producer rows intact and retain both original learning inputs and decisions',async t=>{
 const x=fixture(t),pool=[x.row('000001',{score:90,paths:['温和连阳']})],
  trend=[x.row('000002',{trendScore:82,flags:['趋势条件'],ma5:9.8})],before=structuredClone([pool,trend]);
 const p=x.publish('candidate-pool',pool);
 await x.processRows(pool,trend);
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

test('a later same-day observation references itself while preserving the first learning sample',async t=>{
 const x=fixture(t),first=x.row('000001',{score:90,paths:['温和连阳']});
 await x.processRows([first],[]);
 const sample=plain(x.c.S.learn.signals[0]);x.next();
 const second=x.row('000001',{score:90,paths:['涨停基因']});await x.processRows([second],[]);
 assert.equal(x.c.S.learn.signals.length,1);assert.deepEqual(plain(x.c.S.learn.signals[0]),sample);
 const ref=x.messages[1].send.signalRefs[0];
 assert.notEqual(ref.signalId,sample.signalId);assert.equal(ref.ts,at+1000);
 const e=x.read(second.code,ref.signalId);assert.equal(e.supersedes,sample.signalId);
 assert.deepEqual(e.inputs.metrics.originalRecord,second);
 assert.deepEqual(x.read(first.code,sample.signalId).inputs.metrics.originalRecord,first);
});

test('rejected and unarchived candidates cannot borrow notification references or mutate the public row',async t=>{
 const x=fixture(t,{brokenArchive:true}),pool=[x.row('000001',{score:90,paths:['温和连阳']}),
  x.row('000002',{score:89,paths:['涨停基因'],canNotify:false})],before=structuredClone(pool);
 await x.processRows(pool,[]);
 assert.deepEqual(pool,before);assert.equal(x.c.PUSH_GOV.total,1);assert.equal(x.c.PUSH_GOV.dropped,1);
 assert.equal(x.c.S.learn.signals.length,1);assert.equal(x.c.S.learn.signals[0].evidenceArchiveStatus,'unavailable');
 assert.equal(x.messages[0].part.sources[0].signalId,null);
 assert.equal(x.messages[0].send.signalRefs?.length??0,0);
});

for(const buffered of [false,true])test((buffered?'buffered':'immediate')+' private logs retain actual receipt IDs without modifying public text or plan inputs',async t=>{
 const x=fixture(t),c=x.c,jobs=[],logs=[];
 Object.assign(c,{URL,INTRADAY:{buf:new Map(),parts:[],timer:null,firstAt:0,lastSent:buffered?at:0},
  INTRADAY_MIN_GAP:1000,armIntradayFlush(){},releaseIntradayEntry(){},logIntradaySubscriptionBlock(){},
  pushAll:(text,force,options)=>{jobs.push({text,options});return true;},_pushLast:null,
  prepareRecommendationDelivery:()=>({ok:false,kind:'later-revocation'}),govReleaseAll(){},
  pushLog:(status,text,info)=>logs.push({status,text,info})});
 for(const name of ['enqueueIntradayMsg','flushIntraday'])vm.runInContext(fn(name),c);
 await x.processRows([x.row('000001',{score:90,paths:['温和连阳']})],[]);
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

test('an adjacent or copied observation cannot be substituted into another queued message',async t=>{
 const x=fixture(t),c=x.c;
 await x.processRows([x.row('000001',{score:90,paths:['温和连阳']})],[]);
 x.next();
 await x.processRows([x.row('000001',{score:90,paths:['涨停基因']})],[]);
 const [first,second]=x.messages;
 const refs=second.send.signalRefs,options={...second.part.options};
 for(const changed of [first.send.signalRefs,structuredClone(refs)]){
  const part=c.assistantIntradayProducer().capturePart(second.text,{...options,
   intradaySourceRows:second.part.rows,poolObservationRefs:changed});
  assert.equal(c.intradaySendOptions(second.text,part.options,[part],false).signalRefs?.length??0,0);
 }
});

for(const type of ['pool','trend','sector','similar'])test(type+' direct governance retains the actual input separate from its new review',async t=>{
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

test('selection, governance and exclusion share one producer identity but only approvals reach ordinary signals and learning',async t=>{
 const x=fixture(t),pool=[x.row('000001',{score:90,paths:['温和连阳']}),
  x.row('000002',{score:88,paths:['涨停基因'],canNotify:false,governanceEvidence:{decision:{allow:true}}})];
 const freeze=x.publish('candidate-pool',pool);
 await x.processRows(pool,[]);
 const accepted=x.normal('000001').records[0].evidence;
 const blocked=x.denied('000002');
 assert.equal(blocked.total,1);
 const denied=blocked.records[0].evidence,decision=denied.inputs.metrics.poolNotice;
 for(const [i,e] of [accepted,denied].entries()){
  const {code,inputHash,sourceDay,signalId}=freeze.data.rows[i];
  assert.deepEqual(e.inputs.metrics.producerReference,{producer:freeze.data.producer,sourceDay,code,inputHash,signalId,
   ruleFingerprint:freeze.data.ruleFingerprint,strategyVersion:freeze.data.strategyVersion});
  assert.equal(e.risk.text,pool[i].risk);
 }
 assert.equal(denied.type,'精选池未发送');assert.equal(denied.recordKind,'observation');
 assert.equal(denied.canTrade,false);assert.equal(decision.countsAsHit,false);assert.equal(decision.canTrain,false);
 assert.equal(decision.attemptedDelivery,false);assert.equal(decision.status,'not-sent');
 assert.equal(decision.reason,'RECOMMENDATION_EVIDENCE_REJECTED');
 assert.equal(decision.governance.decision.allow,false);
 assert.equal(decision.governance.evaluatedAt,denied.triggerAt);
 assert.equal(x.normal('000002').total,0);assert.equal(x.denied('000001').total,0);
 assert.equal(x.c.S.learn.signals.length,1);assert.equal(x.messages[0].send.signalRefs.length,1);
 assert.equal(x.c.S.learn.signals[0].signalId,accepted.signalId);
 assert.equal(x.messages[0].send.signalRefs[0].signalId,accepted.signalId);
 assert.equal(journal.readRadarHistory(x.root,day,'000002').length,0);
});

test('module admission, score availability, actual central rejection and trimming retain distinct original reasons',async t=>{
 const x=fixture(t),c=x.c;
 c.modDayTake=()=>false;c.modDayStat=()=>({day:'20261113',used:{pool:4},cap:{pool:4}});
 await x.processRows([x.row('000001',{score:88})],[]);
 c.modDayStat=()=>({day:'20261113',used:{pool:1},cap:{pool:4}});
 await x.processRows([x.row('000002',{score:88})],[]);
 c.modDayTake=()=>true;c.pushMinProbEff=()=>75;c.S.prevTrendCodes=new Set(['600002']);
 await x.processRows([x.row('000003')],[x.row('000004',{trendScore:80})]);
 const reason=code=>x.denied(code).records[0].evidence.inputs.metrics.poolNotice;
 assert.equal(reason('000001').reason,'MODULE_DAY_LIMIT');
 assert.deepEqual(reason('000001').module,{day,used:4,limit:4});
 assert.equal(reason('000002').reason,'MODULE_RESERVATION_UNCONFIRMED');
 assert.equal(reason('000003').reason,'MISSING_SCORE');
 assert.equal(reason('000003').governance,null);
 assert.equal(reason('000004').reason,'PROBABILITY_FLOOR_REJECTED');
 assert.equal(reason('000004').governance.model.fusedValue,74);
 assert.equal(reason('000004').governance.probabilityFloor.effective,75);
 assert.equal(x.denied('000004').records[0].evidence.type,'趋势池未发送');
 assert.equal(x.c.S.learn.signals.length,0);assert.equal(x.messages.length,0);
 c.pushQuota=()=>50;c.pushMinProbEff=()=>55;
 const trimmed=[];
 c.govReleaseAll=handles=>trimmed.push(...handles);
 const batch=Array.from({length:11},(_,i)=>x.row(String(600010+i),{score:90,paths:['温和连阳']}));
 await x.processRows(batch,[]);
 const last=reason('600020');assert.equal(last.reason,'NOTIFICATION_ROW_LIMIT');
 assert.equal(last.ordinal,11);assert.equal(last.limit,10);assert.equal(last.governance.decision.allow,true);
 assert.equal(trimmed.length,1);assert.equal(x.normal('600020').total,0);
 assert.equal(x.c.S.learn.signals.length,10);assert.equal(x.messages[0].send.signalRefs.length,10);
});

test('recovery appends a new original without upgrading, overwriting or training from the earlier denial',async t=>{
 const x=fixture(t),code='000001';
 await x.processRows([x.row(code,{canNotify:false,score:90})],[]);
 const first=x.denied(code);assert.equal(first.total,1);
 x.next();await x.processRows([x.row(code,{score:90})],[]);
 assert.deepEqual(x.denied(code),first);
 assert.equal(x.normal(code).total,1);assert.equal(x.c.S.learn.signals.length,1);
 assert.notEqual(x.c.S.learn.signals[0].signalId,first.records[0].evidence.signalId);
 x.next();x.c.isReplica=()=>true;await x.processRows([x.row(code,{score:90,canNotify:false})],[]);
 assert.deepEqual(x.denied(code),first);
});

test('the original private evidence route isolates withheld decisions across restarts and access levels',{timeout:45000},async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture');
 const x=fixture(t);
 await x.processRows([x.row('000001',{score:90,canNotify:false,risk:'未外发的隔离判据'}),
  x.row('000002',{score:95,paths:['温和连阳']})],[]);
 const rejected=x.denied('000001').records[0],id=rejected.evidence.signalId;
 const base='/api/signals/evidence?date='+day+'&code=000001',url=base+'&scope=pool-notices&id='+id;
 const launch=()=>createFixture({count:3,extraGuard:'process.env.V6_SIGNAL_EVIDENCE_DIR='+JSON.stringify(x.root)+';'});
 let server=await launch();
 try{
  const ok=await server.request(url);
  assert.equal(ok.status,200);assert.equal(ok.headers['cache-control'],'no-store');
  assert.equal(ok.body.scope,'pool-notices');assert.equal(ok.body.countsAsHit,false);assert.equal(ok.body.canTrain,false);
  assert.equal(ok.body.canNotify,false);assert.equal(ok.body.canTrade,false);
  assert.deepEqual(ok.body.records,[rejected]);
  for(const token of ['',server.viewerToken]){
   const denied=await server.request(url,'GET',null,token);
   assert.notEqual(denied.body?.ok,true);assert.ok(!denied.raw.includes('未外发的隔离判据'));
  }
  assert.equal((await server.request(base)).body.total,0);
  assert.equal((await server.request(base+'&id='+id)).status,422);
  assert.equal((await server.request(url+'&scope=pool-notices')).status,400);
  assert.equal((await server.request(url.replace('pool-notices','../'))).status,422);
  assert.equal((await server.request(url,'POST')).status,405);
  const normal=x.normal('000002').records[0].evidence;
  assert.equal((await server.request(base.replace('000001','000002')+'&id='+normal.signalId)).status,200);
  await server.close();server=await launch();
  assert.deepEqual((await server.request(url)).body,ok.body);
  journal.appendEvidence(path.join(x.root,'pool-notices'),normal,{clock:()=>at});
  const foreign=await server.request(base.replace('000001','000002')+'&scope=pool-notices&id='+normal.signalId);
  assert.equal(foreign.status,422);
  const file=path.join(x.root,'pool-notices',day,'000001',id+'.json');
  const changed=JSON.parse(fs.readFileSync(file));
  changed.evidence.inputs.metrics.poolNotice.reason='forged';fs.writeFileSync(file,JSON.stringify(changed));
  const tampered=await server.request(url);assert.equal(tampered.status,422);assert.ok(!tampered.raw.includes('forged'));
 }finally{await server.close();}
});

test('late fields cannot revise the original denial, revoked writers stop before the next receipt',async t=>{
 const x=fixture(t),c=x.c;
 const row=x.row('000001',{score:90,canNotify:false,risk:'当时风险'}),original=structuredClone(row);
 const pending=x.processRows([row],[]);
 row.quoteAt++;row.risk='事后变化';x.next();
 assert.equal(x.denied('000001').total,0,'the account and scanner get the first turn');
 await pending;
 const event=x.denied('000001').records[0];
 assert.equal(event.evidence.risk.text,original.risk);assert.equal(event.evidence.quote.quoteAt,original.quoteAt);
 assert.equal(event.evidence.triggerAt,at);assert.equal(event.recordedAt,at+1000);
 const during=x.processRows([x.row('000002',{score:88,canNotify:false})],[]);
 req('./src/research/shortline-notice-scheduler').revokeNoticeAuthority();await during;
 assert.equal(x.denied('000002').total,0);
 c.SignalJournal={appendEvidence(...args){const result=journal.appendEvidence(...args);c.isReplica=()=>true;return result;}};
 await x.processRows([x.row('000003',{score:88,canNotify:false}),x.row('000004',{score:88,canNotify:false})],[]);
 assert.equal(x.denied('000003').total,1);assert.equal(x.denied('000004').total,0);
 assert.equal(x.messages.length,0);assert.equal(c.S.learn.signals.length,0);
});
