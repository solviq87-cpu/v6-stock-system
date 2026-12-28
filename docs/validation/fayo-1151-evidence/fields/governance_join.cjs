#!/usr/bin/env node
'use strict';
// #168 STATE01 / SYS06. Exercise the reservation step between publication
// and learning. Isolated fixtures, no transport or dispatch function.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),{pathToFileURL}=require('node:url');
const req=createRequire(path.resolve('server.js')),load=file=>import(pathToFileURL(path.resolve(file)));
function setup(name,names,stop="\ntest('"){
 const file=path.resolve('tests/'+name+'.test.js'),body=fs.readFileSync(file,'utf8'),end=body.indexOf(stop);
 assert.ok(end>0);
 return Function('require','__dirname','process',body.slice(0,end)+'\nreturn {'+names+'}')(createRequire(file),path.dirname(file),{env:{}});
}
const {harness,wire,section,now}=setup('paper-coherent-row','harness,wire,section,now');
const producers=setup('paper-candidate-receipt','setup,day,code',"\nfor(const delay");
const governance=setup('governance-signal-evidence','context,fn,source');
const {day,code}=producers;
const {dailyReview}=req('./src/core/daily-pick-review'),J=req('./src/core/production-signal-journal');
const {createPaperApplicationService}=req('./src/core/paper-application-service');
const manifest=req('./src/core/signal-rule-manifest').buildSignalRuleSourceManifest(process.cwd());
(async()=>{
 const rules=await load('src/core/system-pick-rules.mjs'),screen=await load('public/nova/market.js');
 const results=[];
 for(const delay of [false,true])for(const admitted of [true,false]){
  const clean=[],t={after:f=>clean.push(f)};
  try{
   const pub=producers.setup(t,{delay});
   const x=harness(t,{stocks:[]}),c=x.c;
   const g=governance.context(t,{modelKind:'score',valueKind:'ranking-score',fused:74,floor:admitted?55:75});
   const stats=path.join(path.dirname(x.file),'stats.json');
   for(const name of ['PUSH_GOV','PUSH_GOV_RESERVE','NO_SCORE_TYPES','_govCfg','missingOf','pushMinProb','pushMinProbEff',
     'pushMinProbPre','fusedProb','evGateOf','pushQuota','ztFollowOf','govResetIfNewDay','savePushGov','ppTxt','krowsOf',
     'pruneSignals','tick','isTradeDay','SignalEvidence','SignalJournal','Buffer','path','fs','__dirname'])c[name]=g.c[name];
   Object.assign(c,{console:{log(){},error(){}},SIGNAL_RULE_SOURCE_MANIFEST:manifest,SIGNAL_RULE_SOURCE_HASH:manifest.fingerprint,
    process:{env:{V6_SIGNAL_EVIDENCE_DIR:g.dir,V6_NEWS_EVIDENCE_DIR:path.join(path.dirname(x.file),'news')}},
    probKindOf:()=>'score',todayStr:()=>day.replaceAll('-',''),loadSystemPickRules:async()=>rules,
    saveLearn(){fs.writeFileSync(stats,JSON.stringify(c.S.learn),{mode:0o600});return true;},
    aShareCalendarDate:(at=now)=>req('./src/core/a-share-calendar').aShareCalendarDate(at)});
   c.S.learn={signals:[],buckets:{}};c.S.klines=new Map();
   req('./tests/helpers/news-known-empty-fixture').install(c);
   vm.runInContext([section('let signalRuleVersion;','// 存量迁移'),
    section('async function followSystemPicks','async function rebuildPool'),
    ...['reviewRecommendation','reviewSnapshotFields','govTake','govFilter','govRelease','govReleaseAll','govTrim','logSignal']
       .map(n=>governance.fn(governance.source,n))].join('\n'),c);
   const source=wire({canNotify:true,floatCap:70e8,turnover:3,pct:1});
   const row={...c.reviewSnapshotFields(source),code,name:source.name,price:source.price,pct:1,score:90,
    paths:['温和连阳'],risk:'成交量复核',priceBasis:'unadjusted',tradeDate:day};
   const rows=[row];c.S.candidatePool=rows;
   assert.equal(screen.selectResearchPicks({trading:true,pool:rows,poolDay:day},{now}).items.length,1);
   const pending=pub.publish(rows,{strategyVersion:c.productionSignalVersion(),ruleFingerprint:manifest.fingerprint});
   if(!delay)await pending;
   c.ingestPx([wire({quoteAt:now-50,receivedAt:now-10,canNotify:true})]);
   await c.followSystemPicks(rows,day);
   const keep=c.govTrim(c.govFilter('pool',rows.filter(()=>true)),10);
   assert.equal(keep.length,admitted?1:0);
   const gate=row.governanceEvidence;
   assert.equal(gate.decision.allow,admitted);assert.equal(gate.code,code);
   assert.equal(gate.decision.reason,admitted?'RESERVATION_ALLOWED':'PROBABILITY_FLOOR_REJECTED');
   const records=keep.map(r=>c.logSignal('pool',r.code,r.name,r.price,r.score,c.learningSignalExtra(r,{score:r.score,paths:r.paths||[]})));
   if(delay)pub.release();
   await pending;
   const seal=pub.sealed[0],frozen=seal.data.rows[0];
   const book=createPaperApplicationService({file:x.file,clock:()=>now,calendar:{isOpen:d=>d===day}}).read();
   assert.equal(book.account.events.length,1);
   const event=book.account.events[0],link=event.fillEvidence.candidateReceipt;
   assert.ok(event.entryRisk.allowed);assert.equal(event.fillEvidence.quoteAt,now-50);
   assert.equal(link.signalId,frozen.signalId);assert.equal(link.inputHash,frozen.inputHash);
   assert.equal(link.producer,'candidate-pool');assert.equal(link.sourceDay,day);
   assert.equal(link.quoteAt,frozen.raw.quoteAt);assert.equal(link.receivedAt,frozen.raw.receivedAt);
   assert.equal(link.strategyVersion,c.productionSignalVersion());assert.equal(link.ruleFingerprint,manifest.fingerprint);
   assert.equal(link.publicationKey,seal.data.key);assert.equal(link.freezeHash,delay?null:seal.hash);
   assert.deepEqual(link,book.orders[event.orderId].events[0].fillEvidence.candidateReceipt);
   const review=dailyReview({...pub.cfg,day,now:now+1000,save:false}).producerReview;
   assert.equal(review.rows[0].signalId,link.signalId);assert.equal(review.rows[0].firstFreezeHash,seal.hash);
   assert.equal(frozen.tasks.length,5);
   const result={delay,admitted,riskAndReviewBound:true};
   if(admitted){
    const learning=JSON.parse(fs.readFileSync(stats)).signals[0];
    assert.equal(learning.signalId,records[0].signalId);assert.equal(learning.void,false);
    const evidence=J.readEvidence(g.dir,{date:day,code,id:learning.signalId}).records[0].evidence;
    assert.equal(evidence.signalId,learning.signalId);assert.equal(evidence.risk.text,frozen.raw.risk);
    assert.deepEqual(evidence.governanceEvidence,JSON.parse(JSON.stringify(gate)));
    const original=evidence.inputs.metrics.originalRecord;
    const same=require('node:util').isDeepStrictEqual(original,frozen.raw);
    result.originalMatched=same;
    result.added=Object.keys(original).filter(k=>!Object.hasOwn(frozen.raw,k));
   }else{
    assert.equal(c.S.learn.signals.length,0);assert.equal(records.length,0);
    assert.equal(fs.existsSync(stats),false);
   }
   results.push(result);
  }finally{for(const f of clean)f();}
 }
 console.log(JSON.stringify({controlled:true,dispatch:false,results}));
 assert.ok(results.every(x=>!x.admitted||x.originalMatched),'governance modified the frozen learning input');
})().catch(e=>{console.error(e.name,e.message?.slice(0,180),e.stack?.split('\n').filter(row=>row.includes(__filename)));process.exitCode=1;});
