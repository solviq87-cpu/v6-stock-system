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
   // Run the exact source around both branches. Stop at the internal
   // prepared message. There is no sender, phone or other transport.
   const sender=req('./src/server/assistant-intraday-producer').createAssistantIntradayProducer({
    readConfiguration:()=>({configured:false}),readHoldings:()=>[],readWatchlist:()=>[],clock:()=>now});
   const notices=[],decisions=[];
   c.S.prevPoolCodes=new Set(['600001']);c.S.prevTrendCodes=new Set(['600002']);
   Object.assign(c,{scanIsCurrent:()=>true,modDayTake:()=>true,modDayRelease(){},basisLine:()=>'',zt90Label:()=>'',pickLogic:()=>'',laLogic:()=>'',
    fuseLine:row=>'融合'+row._fz.prob,govFoot:()=>'',assistantIntradayProducer:()=>sender,
    enqueueIntradayMsg(text,options){
     const part=sender.capturePart(text,options);
     notices.push({part,send:c.intradaySendOptions(text,part.options,[part],false)});
    }});
   for(const name of ['modDayKeepOrDrop','freezeRecommendationRows','recommendationSendOptions','intradaySendOptions'])
    vm.runInContext(governance.fn(governance.source,name),c);
   const capture=c.govTake;
   c.govTake=(...args)=>{const receipt=capture(...args);decisions.push(receipt.governanceEvidence);return receipt;};
   const branch=section('  const prev = S.prevPoolCodes;','  S.prevPoolCodes = new Set(picked')+'\n'+
    section('  const prevT = S.prevTrendCodes;','  S.trendRej = trendRej;')+'\n'+
    section('  return finishWithheld();','  } finally { factors.end();strategies.end(); }');
   await vm.runInContext('(function(picked,trend){\n'+branch+'\n})',c)(rows,[]);
   assert.equal(decisions.length,1);
   const gate=decisions[0];
   assert.equal(gate.decision.allow,admitted);assert.equal(gate.code,code);
   assert.equal(gate.decision.reason,admitted?'RESERVATION_ALLOWED':'PROBABILITY_FLOOR_REJECTED');
   assert.equal(notices.length,admitted?1:0);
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
   const result={delay,admitted,riskAndReviewBound:true,preserved:require('node:util').isDeepStrictEqual(JSON.parse(JSON.stringify(row)),frozen.raw)};
   const privateRecord=req('./src/core/pool-notice-evidence').read(g.dir,{date:day,code});
   assert.equal(privateRecord.total,admitted?0:1);
   const identity={producer:link.producer,sourceDay:day,code,inputHash:link.inputHash,signalId:link.signalId,
    strategyVersion:link.strategyVersion,ruleFingerprint:link.ruleFingerprint};
   if(admitted){
    const learning=JSON.parse(fs.readFileSync(stats)).signals[0];
    assert.equal(learning.void,false);
    const {send,part}=notices[0],ticket=send.signalRefs?.[0];
    result.ticketJoined=!!ticket&&ticket.code===code&&ticket.signalId===learning.signalId&&
      ticket.ts===learning.ts&&part.sources?.[0]?.strategyVersion===learning.strategyVersion;
    assert.equal(part.sources?.[0]?.code,code);
    const evidence=J.readEvidence(g.dir,{date:day,code,id:learning.signalId}).records[0].evidence;
    assert.equal(evidence.signalId,learning.signalId);assert.equal(evidence.risk.text,frozen.raw.risk);
    assert.deepEqual(evidence.governanceEvidence,JSON.parse(JSON.stringify(gate)));
    assert.deepEqual(evidence.inputs.metrics.producerReference,identity);
    const original=evidence.inputs.metrics.originalRecord;
    const same=require('node:util').isDeepStrictEqual(original,frozen.raw);
    result.originalMatched=same;
    result.added=Object.keys(original).filter(k=>!Object.hasOwn(frozen.raw,k));
   }else{
    assert.equal(c.S.learn.signals.length,0);assert.equal(notices.length,0);
    assert.equal(fs.existsSync(stats),false);
    assert.equal(J.readEvidence(g.dir,{date:day,code}).total,0);
    const denial=privateRecord.records[0].evidence,metrics=denial.inputs.metrics;
    assert.deepEqual(metrics.producerReference,identity);
    assert.deepEqual(metrics.poolNotice.governance,JSON.parse(JSON.stringify(gate)));
    assert.equal(metrics.poolNotice.reason,gate.decision.reason);
    assert.equal(denial.canTrade,false);
    for(const key of ['countsAsHit','canTrain','canNotify','attemptedDelivery'])assert.equal(metrics.poolNotice[key],false);
    result.privateDenialJoined=true;
   }
   results.push(result);
  }finally{for(const f of clean)f();}
 }
 console.log(JSON.stringify({controlled:true,dispatch:false,results}));
 assert.ok(results.every(x=>x.preserved),'governance changed the published input');
 assert.ok(results.every(x=>!x.admitted||x.originalMatched),'governance modified the frozen learning input');
 assert.ok(results.every(x=>!x.admitted||x.ticketJoined),'notice reference differs from the same observation');
})().catch(e=>{console.error(e.name,e.message?.slice(0,180),e.stack?.split('\n').filter(row=>row.includes(__filename)));process.exitCode=1;});
