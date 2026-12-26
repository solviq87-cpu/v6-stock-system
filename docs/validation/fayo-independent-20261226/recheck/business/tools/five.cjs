'use strict';
// No timer, service startup or network. A disposable central fixture is used to exercise
// the original runtime's manual tick, research write worker and cold read path.
// Only the four documented Tencent quote attributes of Dec 22 come from the Radar archive.
// A fixture using them never creates an original central selection or a live trigger.
const req=require('node:module').createRequire(require('node:path').resolve('server.js'));
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {fetchPublicStockHistory}=req('./src/core/public-stock-history');
const {createDailyPickRuntime}=req('./src/server/daily-pick-runtime');
const {runWorkspaceJob}=req('./src/server/research-workspace-job');
const {freezeBoard,frozenRevision}=req('./src/core/daily-pick-review');
const store=req('./src/core/research-workspace-store');
const {tradeDates}=req('./src/core/research-calendar-source').readResearchCalendar({asOf:Date.now()});
const web=path.resolve(process.argv[2]),read=n=>fs.readFileSync(path.join(web,n)),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const radar=req('../docs/validation/fayo-1149-radar-daily-roots.json').views[0].pending;
const symbol=radar.code,raw=read('daily-'+symbol+'.raw'),r=JSON.parse(read('daily-'+symbol+'.raw.json'));
assert.equal(r.status,200);assert.equal(r.sha256,sha(raw));
const receipt=Date.parse(r.receivedAt);assert.ok(receipt<=Date.now());
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'audit-five-'));
const report={sha:process.env.AUDIT_SHA,node:process.version,originalRootInput:radar.rootSignalId,sourceSha256:sha(raw),receivedAt:r.receivedAt,
 scope:'Isolated central card and decision ID, historical clock only for the freeze control. Nov 20 anchor fully synthetic. Dec 22 uses a genuine Radar quotation in a separate synthetic card with no original central authority. Manually invoked runtime ticks, real worker/chain, actual late Tencent observations. No wall-clock schedule, live notification, production or forward evidence.',
 runs:[]};
async function run(day){
 const root=path.join(dir,day,'review'),workspaceRoot=path.join(dir,day,'history'),options=()=>({root,workspaceRoot,includeAccountReview:false});
 const control=day!==radar.day,at=control?Date.parse(day+'T10:10:00+08:00'):radar.discoveredAt,price=control?8:radar.price;
 const quoteBasis={code:symbol,source:'tencent',price,quoteAt:control?at-500:radar.quoteAt,receivedAt:control?at-300:radar.receivedAt};
 const authority='fayo-decision-center',decisionId=store.digest(['synthetic-audit',day,symbol]);
 const board={authority,schemaVersion:1,day,calculatedAt:at,sessionOpen:true,ruleVersion:'synthetic-audit',scan:{status:'finished',validQuotes:1,examined:1},
   weather:{status:'green',canConsider:true},reasons:[],reviewControls:[],cards:[{authority,day,code:symbol,decisionId,reason:'isolated test',priceBasis:'unadjusted',
    plan:{decisionId,buyLow:price-0.1,buyHigh:price,target:price+1,stop:price-1},quoteBasis,conclusion:{evidence:[]}}]};
 const counts={freeze:0,updates:0,localImports:0,remoteRequests:0};
 let revision=null;const session=v=>{const date=new Date(v+28800000),day=date.toISOString().slice(0,10);
  return {day,openDay:tradeDates.includes(day),calendarKnown:true,minute:date.getUTCHours()*60+date.getUTCMinutes()}};
 const initial=createDailyPickRuntime({enabled:()=>true,session,now:()=>at,options,decision:()=>board,
   job:async(p,{authorize})=>{assert.equal(p.action,'daily-pick-freeze');counts.freeze++;assert.ok(authorize());
     const e=freezeBoard(root,p.board,{now:at,authorize});revision=e.hash;return {ok:true,result:{hash:e.hash,day}}}});
 await initial.tick();await initial.tick();assert.equal(counts.freeze,1);assert.match(revision,/^[a-f0-9]{64}$/);
 const pick=()=>frozenRevision({root,day,code:symbol,revision});assert.equal(pick().outcomeStatus,'missing');
 assert.equal(frozenRevision({root,day,code:'000837',revision}).status,'unavailable');
 const collect=async(due,{authorize})=>{
   assert.deepEqual(due,{symbol,provider:'tencent'});assert.ok(authorize());counts.localImports++;
   const source=await fetchPublicStockHistory({symbol,provider:due.provider,historyDays:180},{now:receipt,requestJson:async url=>{
     assert.equal(decodeURIComponent(url),r.url);return {status:200,raw}}});
   assert.equal(source.status,'observed-unverified');assert.equal(source.rawHash,r.sha256);
   const bars=source.stock.bars;assert.ok(bars.every(b=>b.knownAt===receipt));
   const e=store.appendEvent(workspaceRoot,'analysis',{asOf:receipt,symbol,provider:source.provider,priceBasis:source.priceBasis,bars,
      observationHash:store.digest(bars),provenance:{rawHash:r.sha256,requestUrl:r.url,retrievedAt:receipt}},
     {requestId:'isolated_'+r.sha256,now:Date.now(),beforeCommit:authorize});
   return {ok:true,result:{stock:source.stock,workspace:{status:'saved',runId:e.hash}}};
 };
 const rounds=[];
 async function update(first){
   let output;
   const runtime=createDailyPickRuntime({enabled:()=>true,session,options,decision:()=>assert.fail('unexpected intraday'),collect:first?collect:undefined,
      job:async(p,o)=>{assert.equal(p.action,'daily-pick-update');counts.updates++;
        const reply=await runWorkspaceJob(p,o);assert.equal(reply.ok,true,reply.error);output=reply.result;return reply}});
   const result=await runtime.tick();await runtime.tick();
   assert.equal(output.day,day);assert.ok(output.hash);const f=pick();
   assert.equal(f.revision,revision);assert.equal(f.price,price);assert.equal(f.outcomeStatus,'available');assert.equal(f.windows.length,5);
   assert.deepEqual(f.windows.map(w=>w.days),[1,3,5,10,20]);
   const receiptEvents=store.readEvents(path.join(root,day)),traces=receiptEvents.filter(e=>e.data.type==='daily-pick-outcomes');
   const saved=traces.at(-1);assert.equal(output.hash,saved.hash);assert.equal(saved.data.lastFreezeHash,revision);
   assert.deepEqual(saved.data.facts[0].slice(0,3),[revision,symbol,'selected']);
   const windows=f.windows.map(w=>({n:w.days,target:w.target,status:w.status,rawPct:!control&&Number.isFinite(w.rawChangePct)?+w.rawChangePct.toFixed(6):null}));
   for(const w of f.windows){
     assert.equal(w.changePct,null);assert.equal(w.netReturn,null);
     if(!w.target){assert.equal(w.status,'calendar-unknown');continue;}
     if(Date.parse(w.target+'T15:10:00+08:00')>Date.now()){assert.equal(w.status,'pending-close');continue;}
     assert.equal(w.status,first?'missing-bar':'corporate-action-unknown');
     if(!first)assert.ok(Number.isFinite(w.rawChangePct));
   }
   const dates=runtime.status().horizonPrecheck;
   assert.ok(dates);assert.equal(dates.automaticTrigger.externalTimerDeployed,false);
   rounds.push({reviewHash:saved.hash,recordedAt:saved.recordedAt,collection:result?.collection||null,attempts:output.needed.length,windows,
     freezeCount:receiptEvents.length-traces.length,outcomeCount:traces.length,candidateHorizonCohorts:dates.horizons.filter(r=>r.cohortFrozen).map(r=>r.days)});
 }
 await update(true);await update(false);await update(false);
 assert.equal(counts.localImports,1);assert.equal(counts.updates,3);
 assert.notEqual(rounds[0].reviewHash,rounds[1].reviewHash);assert.equal(rounds[1].reviewHash,rounds[2].reviewHash);
 assert.equal(rounds[0].collection,'saved');assert.equal(rounds[2].outcomeCount,2);
 const events=store.readEvents(workspaceRoot);assert.equal(events.length,1);
 const read=await runWorkspaceJob({...options(),action:'daily-pick-read',day,centralOnly:true});
 assert.equal(read.ok,true);assert.equal(read.result.canTrade,false);assert.equal(read.result.canNotify,false);
 assert.equal(read.result.rows[0].freezeHash,revision);assert.deepEqual(read.result.rows[0].windows.map(w=>w.status),pick().windows.map(w=>w.status));
 return {day,syntheticInitialQuote:control,syntheticDecisionId:decisionId,revision,counts,rounds,archivedPriceRuns:events.length,centralReadMatches:true,canTrade:false,canNotify:false};
}
(async()=>{for(const day of ['2026-11-20',radar.day])report.runs.push(await run(day));console.log(JSON.stringify(report,null,2))})()
 .catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
