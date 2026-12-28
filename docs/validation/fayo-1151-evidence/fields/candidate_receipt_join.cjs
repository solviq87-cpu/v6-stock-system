#!/usr/bin/env node
'use strict';
// #168 STATE01 SYS06. Two controlled original candidate rules with
// the same security, price and score. Distinguishing the source decision
// must survive a paper-account restart. No real quote, user or message.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const file=path.resolve('server.js'),req=require('node:module').createRequire(file);
const suite=fs.readFileSync(path.resolve('tests/paper-coherent-row.test.js'),'utf8'),end=suite.indexOf("\ntest('");
assert.ok(end>0);
const {harness,section,wire,now}=Function('require','__dirname','process',suite.slice(0,end)+
 '\nreturn {harness,section,wire,now}')(req,path.resolve('tests'),{env:{}});
const day='2026-11-06',code='600000';
const load=p=>import(require('node:url').pathToFileURL(path.resolve(p)));
(async()=>{
 const domain=await load('src/core/system-pick-rules.mjs'),screen=await load('public/nova/market.js');
 const producers=req('./src/core/pick-producer-freeze');
 const {dailyReview}=req('./src/core/daily-pick-review');
 const E=req('./src/core/signal-evidence-chain'),J=req('./src/core/production-signal-journal');
 const manifest=req('./src/core/signal-rule-manifest').buildSignalRuleSourceManifest(path.dirname(file));
 const signal=section('let signalRuleVersion;','// 存量迁移')+'\n'+section('function logSignal(','// 样本库剪枝');
 async function probe(title) {
  const after=[];
  try{
   const x=harness({after:f=>after.push(f)},{stocks:[]});
   const parent=path.dirname(x.file),dir=path.join(parent,'journal');
   const cfg={root:path.join(parent,'picks'),workspaceRoot:path.join(parent,'workspace'),calendarFile:path.join(parent,'calendar.json'),authorize:()=>true};
   fs.writeFileSync(cfg.calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',source:'synthetic-test-calendar-not-official',
    from:'2026-01-01',to:'2026-12-31',sessions:req('./config/research-calendar-2026.json').sessions,observedAt:'2026-01-01T00:00:00Z'}));
   const c=x.c;
   c.S.learn={signals:[],buckets:{}};
   Object.assign(c,{path,fs,__dirname:path.dirname(file),SignalEvidence:E,SignalJournal:J,
    SIGNAL_RULE_SOURCE_MANIFEST:manifest,SIGNAL_RULE_SOURCE_HASH:manifest.fingerprint,
    process:{env:{V6_SIGNAL_EVIDENCE_DIR:dir,V6_NEWS_EVIDENCE_DIR:path.join(parent,'news')}},
    console:{log(){},error(){}},Buffer,tick(){},isTradeDay:()=>true,todayStr:()=>day.replaceAll('-',''),
    pruneSignals(){},saveLearn(){fs.writeFileSync(path.join(parent,'stats.json'),JSON.stringify(c.S.learn),{mode:0o600});return true;},
    fusedProb:()=>({prob:74,model:60,emp:100,la:null,delta:0,valueKind:'ranking-score',target:'ztToday'}),
    krowsOf:()=>[],probKindOf:()=>'score'});
   vm.runInContext(signal,c);

   x.c.loadSystemPickRules=async()=>domain;
   x.c.reviewRecommendationNews=()=>({canRecommend:true,status:'available'});
   x.c.aShareCalendarDate=(ts=now)=>req('./src/core/a-share-calendar').aShareCalendarDate(ts);
   vm.runInContext([section('function reviewSnapshotFields(','function researchSnapshotFields('),section('async function followSystemPicks','async function rebuildPool')].join('\n'),x.c);
   const original=wire({canNotify:true,floatCap:70e8,turnover:3,pct:1});
   const candidate={...x.c.reviewSnapshotFields(original),code,name:original.name,price:original.price,pct:1,score:90,paths:[title],risk:'成交量复核',priceBasis:'unadjusted',tradeDate:day};
   c.S.candidatePool=[candidate];
   assert.equal(screen.selectResearchPicks({trading:true,pool:[candidate],poolDay:day},{now}).items.length,1);
   const pub=producers.captureProducerPublication({producer:'candidate-pool',sourceDay:day,rows:[candidate],
    strategyVersion:c.productionSignalVersion(),ruleFingerprint:manifest.fingerprint},{capturedAt:now});
   const freeze=producers.freezeProducerPublication(cfg.root,pub,{...cfg,now});
   const frozen=freeze.data.rows[0];
   c.ingestPx([wire({quoteAt:now-50,receivedAt:now-10,canNotify:true})]);
   await c.followSystemPicks([candidate],day);
   const sample=c.logSignal('pool',candidate.code,candidate.name,candidate.price,candidate.score,c.learningSignalExtra(candidate,{score:candidate.score,paths:candidate.paths}));
   const learning=JSON.parse(fs.readFileSync(path.join(parent,'stats.json'),'utf8')).signals[0];
   const evidence=J.readEvidence(dir,{date:day,code,id:learning.signalId}).records[0].evidence;
   const review=dailyReview({...cfg,day,now:now+1000,save:false}).producerReview;
   const service=req('./src/core/paper-application-service').createPaperApplicationService;
   const book=service({file:x.file,clock:()=>now,calendar:{isOpen:d=>d===day}}).read();
   assert.equal(frozen.canObserve,true);assert.equal(frozen.tasks.length,5);
   assert.equal(review.rows[0].signalId,frozen.signalId);
   assert.equal(review.rows[0].firstFreezeHash,freeze.hash);
   assert.equal(sample.signalId,learning.signalId);assert.equal(learning.void,false);
   assert.equal(evidence.signalId,sample.signalId);
   assert.equal(evidence.risk.text,candidate.risk);
   assert.deepEqual(evidence.inputs.metrics.originalRecord,frozen.raw);
   assert.equal(book.account.events.length,1);
   assert.equal(book.account.events[0].entryRisk.allowed,true);
   assert.equal(book.account.events[0].fillEvidence.quoteAt,now-50);
   assert.equal(x.notices.length,1);
   // Compare the complete restart receipts apart from unrelated file
   // update time and its enclosing checksum. Keep the actual fill timestamp.
   const {fingerprint,account,...rest}=book;
   const {updatedAt,...ledger}=account;
   return {review:frozen.signalId,learn:sample.signalId,input:frozen.inputHash,
    restart:req('./src/core/research-workspace-store').digest({...rest,account:ledger})};
  }finally{after.forEach(f=>f());}
 }
 const a=await probe('温和连阳'),repeat=await probe('温和连阳'),b=await probe('涨停基因');
 assert.deepEqual(a,repeat);
 for(const key of ['review','learn','input'])assert.notEqual(a[key],b[key]);
 const distinguishable=a.restart!==b.restart;
 console.log(JSON.stringify({isolated:true,controls:2,distinctDecisions:2,
  sourceAndReviewJoined:true,researchWindows:5,distinguishable}));
 assert.ok(distinguishable,'paper restart lost the original selection identity');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
