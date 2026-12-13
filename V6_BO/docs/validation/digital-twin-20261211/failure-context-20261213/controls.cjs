'use strict';
// Synthetic persistence-method fixture only. Never a qualified market/strategy sample.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'../../../../..'),S=require(path.join(ROOT,'V6_BO/src/core/research-workspace-store'));
const {freezeBoard,dailyReview}=require(path.join(ROOT,'V6_BO/src/core/daily-pick-review'));
const {buildReviewCaseIndex}=require(path.join(ROOT,'V6_BO/src/core/pick-review-diagnostics'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),copy=x=>structuredClone(x);
const FLAGS={synthetic:true,testSample:true,researchOnly:true,canTrain:false,canTrade:false,canNotify:false,productionApproved:false};
if(process.env.DTL43_CONTEXT_AUTHORIZED!=='reviewed-once'||process.argv.length!==3&&process.argv.length!==4)throw Error('Only the separately approved private method group is supported');
const out=path.resolve(process.argv.at(-1)),picks=path.join(out,'picks'),workspaceRoot=path.join(out,'workspace'),calendarFile=path.join(out,'synthetic-calendar.json');
const read=f=>JSON.parse(fs.readFileSync(f));
function readback(){
 const expected=read(path.join(out,'readback-contract.json')),events=S.readEvents(path.join(picks,expected.day),{asOf:expected.cutoff});
 const frozen=events.find(e=>e.hash===expected.freezeHash),r=dailyReview({root:picks,workspaceRoot,calendarFile,day:expected.day,now:expected.cutoff,save:false});
 const index=buildReviewCaseIndex({day:expected.day,rows:r.rows,reviewHash:r.reviewHash,asOf:expected.cutoff,knowledge:{rows:[],researchOnly:true,canTrade:false,canNotify:false,canTrain:false}});
 assert.deepEqual(frozen.data.market,expected.market);assert.deepEqual(frozen.data.selected[0].evidence,expected.evidence);
 assert.deepEqual(frozen.data.selected[0].lineage,expected.lineage);assert.deepEqual(r.rows[0].market,expected.market);
 assert.deepEqual(r.rows[0].evidence,expected.evidence);assert.deepEqual(index,expected.index);
 return {freezeHash:frozen.hash,reviewHash:r.reviewHash,lossCases:index.counts.loss,contextHash:S.digest({market:frozen.data.market,evidence:frozen.data.selected[0].evidence,lineage:frozen.data.selected[0].lineage}),flags:FLAGS};
}
if(process.argv[2]==='--readback'){console.log(JSON.stringify(readback()));process.exit(0);}
const result={schemaVersion:1,classification:'synthetic-context-persistence-qualified-loss-path-rejected',flags:FLAGS,controls:[],failure:null,actualSamples:0,training:0};
function control(id,fn){const row={id,passed:false};result.controls.push(row);row.actual=fn();row.passed=true;}
const save=(f,v)=>fs.writeFileSync(path.join(out,f),JSON.stringify(v,null,2)+'\n',{flag:'wx',mode:0o600});
const day='2026-11-02',at=Date.parse(day+'T10:00:00+08:00'),dateAt=(d,t='15:10')=>Date.parse(d+'T'+t+':00+08:00');
const dates=Array.from({length:43},(_,i)=>new Date(Date.parse(day)+(i-1)*86400000).toISOString().slice(0,10));
const sessions=dates.filter(d=>d>day&&![0,6].includes(new Date(d).getUTCDay())).slice(0,20),cutoff=dateAt(sessions.at(-1),'16:30')+1000;
let frozen,board,context,r,index,contract;
try{
 control('freeze-nonempty-referenced-context-via-original-contract',()=>{
  save('synthetic-calendar.json',{schemaVersion:1,exchange:'SSE',source:'synthetic-failure-context-calendar',from:dates[0],to:dates.at(-1),firstObservedAt:new Date(at-86400000).toISOString(),sessions:dates.map(date=>({date,open:![0,6].includes(new Date(date).getUTCDay())})),fixtureMetadata:FLAGS});
  context=S.appendEvent(workspaceRoot,'diagnostic',{type:'synthetic-failure-context-source',knownAt:at-2000,market:{state:'weak-repair',breadth:{up:1,down:2}},strategy:{id:'method-only-fixture',version:'synthetic-v1',conditions:[{id:'close-above-reference',actual:10,reference:9,met:true}]},risk:{status:'caution',knownAt:at-2000,reason:'synthetic concentration warning'},...FLAGS},{requestId:'failure_context_source_v1',now:at-2000});
  const evidence=[{type:'strategy-conditions',role:'selection-context',strategyId:'method-only-fixture',strategyVersion:'synthetic-v1',conditions:context.data.strategy.conditions,knownAt:at-2000,sourceHash:context.hash,...FLAGS},{type:'risk-state',role:'selection-context',status:'caution',knownAt:at-2000,sourceHash:context.hash,reason:'synthetic concentration warning',...FLAGS}];
  const decisionId=S.digest(['synthetic-failure-context',day]);
  board={authority:'fayo-decision-center',schemaVersion:1,day,calculatedAt:at,sessionOpen:true,ruleVersion:'synthetic-failure-context-v1',scan:{status:'finished',validQuotes:1,examined:1},weather:{status:'green',metrics:{marketState:'weak-repair',up:1,down:2,knownAt:at-2000},basis:[{type:'market-context',role:'selection-context',sourceHash:context.hash,knownAt:at-2000,...FLAGS}],missing:[]},reasons:['synthetic method fixture, no real selection'],reviewControls:[],cards:[{authority:'fayo-decision-center',code:'600000',day,decisionId,reason:'synthetic method selection',priceBasis:'unadjusted',resonanceStrategies:[{id:'method-only-fixture',label:'人工条件v1'}],strategyAt:at-2000,conclusion:{evidence},council:{views:[{label:'人工风险caution',vote:'谨慎',missing:[]}]},lineage:{type:'synthetic-context-lineage',strategyVersion:'synthetic-v1',sourceHash:context.hash,knownAt:at-2000,...FLAGS},plan:{decisionId,buyLow:9,buyHigh:10,target:12,stop:8,positionPct:1},quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:at-500,receivedAt:at-100}}],...FLAGS};
  // Sentinel unsupported fields must not be represented as preserved native fields.
  board.cards[0].riskState={status:'not-a-native-field'};board.cards[0].strategyVersion='not-a-native-field';
  frozen=freezeBoard(picks,board,{now:at,authorize:()=>true,calendarFile});
  const stored=S.readEvents(path.join(picks,day),{asOf:at}).find(e=>e.hash===frozen.hash),selected=stored.data.selected[0];
  assert.deepEqual(stored.data.market.metrics,board.weather.metrics);assert.deepEqual(stored.data.market.basis,board.weather.basis);
  assert.deepEqual(selected.evidence,evidence);assert.deepEqual(selected.lineage,board.cards[0].lineage);assert.equal(selected.opposition.length,1);
  assert.equal(Object.hasOwn(selected,'riskState'),false);assert.equal(Object.hasOwn(selected,'strategyVersion'),false);
  return {freezeHash:frozen.hash,sourceHash:context.hash,marketContextPreserved:true,strategyAndRiskViaOriginalEvidence:true,unsupportedTopLevelFieldsDropped:true};
 });
 control('explicit-synthetic-negative-price-observations-rejected-and-quality-persisted',()=>{
  const bars=sessions.map((date,i)=>({date,open:10,high:12,low:8,close:({2:9.2,4:9,9:9.6,19:9.4})[i]??10.5,volume:100,knownAt:dateAt(date)+1000,corporateAction:false,corporateActionKnownAt:dateAt(date)}));
  // Keep native exclusion flags at their original top level. Never move them
  // into metadata or reclassify this artificial price observation as qualified.
  S.appendEvent(workspaceRoot,'analysis',{asOf:cutoff-1000,symbol:'600000',provider:'tencent',priceBasis:'unadjusted',observationHash:S.digest(bars),bars,sourceAuthenticated:false,...FLAGS},{requestId:'failure_context_synthetic_bars',now:cutoff-500});
  r=dailyReview({root:picks,workspaceRoot,calendarFile,day,now:cutoff,save:true,authorize:()=>true});
  index=buildReviewCaseIndex({day,rows:r.rows,reviewHash:r.reviewHash,asOf:cutoff,knowledge:{rows:[],researchOnly:true,canTrade:false,canNotify:false,canTrain:false}});
  assert.equal(index.counts.loss,0);assert.equal(index.counts.missing,5);assert.ok(r.rows[0].windows.every(w=>w.status==='invalid-bar'&&w.changePct===null));
  for(const c of index.cases){assert.equal(c.freezeHash,frozen.hash);assert.equal(c.selectionErrorCertified,false);assert.notEqual(c.kind,'window-loss');}
  assert.deepEqual(r.rows[0].market,frozen.data.market);assert.deepEqual(r.rows[0].evidence,frozen.data.selected[0].evidence);
  const journal=S.readEvents(path.join(picks,day),{asOf:cutoff}),outcomes=journal.find(e=>e.hash===r.reviewHash);assert.equal(outcomes.data.facts[0][0],frozen.hash);
  contract={day,cutoff,freezeHash:frozen.hash,market:frozen.data.market,evidence:frozen.data.selected[0].evidence,lineage:frozen.data.selected[0].lineage,index};save('readback-contract.json',contract);
  return {lossCases:0,unknownWindows:5,originalStatus:'invalid-bar',negativePriceObservationsAreNotQualified:true,freezeHash:frozen.hash,reviewHash:r.reviewHash,contextAt:at,afterEffectCutoff:cutoff,realFailureStocks:0};
 });
 control('late-context-does-not-backfill-original-cutoff-and-fresh-process-readback',()=>{
  const before=S.readEvents(path.join(picks,day)),sourcePrefix=S.readEvents(workspaceRoot);
  S.appendEvent(workspaceRoot,'diagnostic',{type:'later-synthetic-context',knownAt:cutoff+1000,market:{state:'changed-later'},risk:{status:'blocked'},...FLAGS},{requestId:'failure_context_late_source',now:cutoff+1000});
  const same=readback();assert.deepEqual(S.readEvents(path.join(picks,day)),before);assert.deepEqual(S.readEvents(workspaceRoot).slice(0,sourcePrefix.length),sourcePrefix);
  const fresh=spawnSync(process.execPath,['--max-old-space-size=128',__filename,'--readback',out],{encoding:'utf8',timeout:4000,maxBuffer:1024*1024});
  save('fresh-process.json',{status:fresh.status,signal:fresh.signal,error:fresh.error?{name:fresh.error.name,message:fresh.error.message}:null,stdout:fresh.stdout,stderr:fresh.stderr});
  assert.equal(fresh.status,0);assert.deepEqual(JSON.parse(fresh.stdout),same);assert.equal(JSON.stringify(same).includes('changed-later'),false);
  return {sameCutoffReadback:true,freshProcessSame:true,lateContextExcluded:true,picksJournalUnchanged:true,sourcePrefixUnchanged:true};
 });
 result.status='completed-three-context-controls-qualified-loss-path-rejected';
}catch(e){result.status='failed-preserved';result.failure={name:e.name,message:e.message,stack:e.stack};}
result.loadedSources=Object.keys(require.cache).filter(f=>f.startsWith(ROOT+path.sep)).map(f=>({path:path.relative(ROOT,f),sha256:sha(fs.readFileSync(f))}));
save('result.json',result);console.log(JSON.stringify(result));process.exitCode=result.failure?1:0;
