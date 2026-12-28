#!/usr/bin/env node
'use strict';
// #168 SYS42. Six independently archived lanes on the same two dates.
// Run under a private, loopback-only network namespace from V6_BO.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),{pathToFileURL}=require('node:url');
const req=createRequire(path.resolve('server.js'));
const file=path.resolve('tests/strategy-match-history.test.js'),src=fs.readFileSync(file,'utf8');
function part(start,stop){
 const a=src.indexOf(start),b=src.indexOf(stop,a);
 assert.ok(a>=0&&b>a,start);return src.slice(a,b);
}
const {context,experimentInput,at,S,runUnifiedStrategyProject,originalScreen}=
 Function('require',part("'use strict';","\ntest('")+part('function originalScreen(',"\ntest('original screen on prior")+
 '\nreturn {context,experimentInput,at,S,runUnifiedStrategyProject,originalScreen}')(createRequire(file));
const {dates,fixture,native,at:time}=req('./tests/helpers/research-workspace-fixtures');
const {day:seedDay,last:seedLast}=req('./tests/helpers/native-experiment-fixture.cjs');
const D=req('./src/core/research-workspace-decision'),W=req('./src/core/research-workspace');
const E=req('./src/core/signal-evidence-chain'),J=req('./src/core/production-signal-journal');
const {readExperimentMatches}=req('./src/core/native-experiment-matches');
const {freezeBoard}=req('./src/core/daily-pick-review');
const {captureProducerPublication,freezeProducerPublication}=req('./src/core/pick-producer-freeze');
const {createFixture}=req('./tests/helpers/v6-studio-fixture');
const days=dates.slice(70,72);
function archiveExperiment(root){
 const {history,options,bars}=experimentInput(root);
 bars.forEach((bar,i)=>bar.date=dates[i+2]);
 bars[68].quoteAt=at(days[0]);history.asOf=days[1];
 const old=options.snapshots;options.snapshots={};
 for(const [index,seed] of [seedDay,seedLast].entries()){
  const d=days[index],snap=old['600000/'+seed];
  Object.assign(snap,{observedThrough:d,knownAt:at(d),gptSnapshotObservedThrough:d});
  if(snap.fourteenEvidence)Object.assign(snap.fourteenEvidence,{date:d,knownAt:at(d)});
  options.snapshots['600000/'+d]=snap;
 }
 runUnifiedStrategyProject(history,options);
}
function archiveDay(x,date){
 const {roots}=x,idx=dates.indexOf(date);
 const quant=[x.publish(date,103),x.publish(date,13,50)];
 const q=S.readEvents(path.join(roots.historyRoot,date));
 const scanAt=at(date,'15:10:00'),report=originalScreen(scanAt);
 const screen=S.appendEvent(roots.workspaceRoot,'screen',D.screeningRecord(report,{asOf:scanAt}),
   {now:scanAt+1,requestId:'screen_'+idx});
 const f=fixture({index:idx});
 f.research36=req('./src/strategy/research36-observation').compileObservation(f,{tradingDates:dates,config:{}}).result;
 const run=D.buildWorkspaceDecision(f,native(idx));
 const analysis=S.appendEvent(roots.workspaceRoot,'analysis',{...run,codeVersion:W.codeVersion()},
   {now:time(idx)+1,requestId:'analysis_'+idx});
 const triggered=[];
 for(const shift of [1,2]){
  const now=at(date,'10:15:00')+shift;
  const e=E.createProductionSignalEvidence({code:'600000',type:'大单快速流入',triggerAt:now,strategyVersion:'rules-v1',
    recordKind:'trigger',quote:{price:10,pct:1,quoteAt:now-1000,receivedAt:now,quoteSource:'eastmoney'},
    conditions:[{id:'flow',label:'资金增量',value:5e7,threshold:3e6,operator:'>',source:'rule-v1',updatedAt:now}],
    risk:{text:'观察风险'}});
  triggered.push(J.appendEvidence(roots.signalRoot,e,{clock:()=>now+3}));
 }
 const now=at(date,'10:10:00'),decisionId=S.digest(['synthetic',date]),authorize=()=>true;
 const authority='fayo-decision-center';
 const board={authority,schemaVersion:1,day:date,calculatedAt:now,sessionOpen:true,ruleVersion:'isolation-v1',
  scan:{status:'finished',validQuotes:1,examined:1},weather:{status:'green',canConsider:true},reasons:[],reviewControls:[],
  cards:[{code:'600000',authority,day:date,decisionId,reason:'原量价',priceBasis:'unadjusted',
   plan:{decisionId,buyLow:9.8,buyHigh:10,target:12,stop:9},quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:now-500,receivedAt:now-200},
   resonanceStrategies:[{id:'volume',label:'量价'},{id:'trend',label:'趋势'}],
   conclusion:{evidence:[{id:'values',label:'原量价条件',value:0,threshold:-1,operator:'>',updatedAt:now,account:'PRIVATE'}]}}]};
 const calendarFile=path.join(path.dirname(roots.dailyRoot),'calendar.json');
 if(!fs.existsSync(calendarFile))fs.writeFileSync(calendarFile,JSON.stringify({
  schemaVersion:1,exchange:'SSE',source:'isolated-controlled-calendar',from:'2026-01-01',to:'2026-12-31',
  observedAt:'2026-01-01T00:00:00Z',sessions:req('./config/research-calendar-2026.json').sessions}));
 const frozen=freezeBoard(roots.dailyRoot,board,{now,authorize,calendarFile});
 const raw=Array.from({length:2},(_,i)=>({code:String(600000+i),name:'受控研究'+i,price:10+i,
  canTrade:false,calibrationCertified:false,probKind:'model-estimate',risk:'原风险条件',
  researchEvidence:{source:'em',tradeDate:date,receivedAt:now},
  conditionEvidence:[{id:'original',label:'原发布条件',value:i,threshold:1,updatedAt:now}]}));
 const pools=[raw,[raw[1]]].map((rows,i)=>{
  const capturedAt=at(date,'18:45:00')+i;
  const publication=captureProducerPublication({producer:'yier',sourceDay:date,rows,strategyVersion:'original-native-rule',
   ruleFingerprint:'b'.repeat(64),completePublishedList:true},{capturedAt});
  return freezeProducerPublication(roots.dailyRoot,publication,{now:capturedAt,authorize});
 });
 return {quant,q,screen,report,analysis,run,triggered,decisionId,frozen,pools};
}
async function main(){
 const cleanup=[],x=context({after:f=>cleanup.push(f)});
 let server;
 try{
  const receipts=new Map(days.map(d=>[d,archiveDay(x,d)]));
  archiveExperiment(x.roots.workspaceRoot);
  const events=S.readEvents(x.roots.workspaceRoot);
  const {appendStrategyPage}=await import(pathToFileURL(path.resolve('public/nova/strategy-match-history.mjs')));
  function verify(view,date,withoutTriggers=false){
   const r=receipts.get(date),expected=new Map();
   function add(kind,code,reference,strategyId,at,conditions,more={}){
    const k=JSON.stringify([kind,code,reference,strategyId,at]);
    assert.ok(!expected.has(k));
    expected.set(k,{conditions,...more});
   }
   for(const [i,list] of r.quant.entries())for(const v of list)for(const c of v.hit)
    add('quant',v.code,r.q[i].data.checksum,'quant-six/'+c.id,r.q[i].data.asOf,[c.id],
     {quoteAt:v.quoteAt,receivedAt:v.receivedAt,source:v.quoteSource});
   for(const item of readExperimentMatches(events,date,events.at(-1).recordedAt).signals)
    add('experiment',item.code,item.reference,item.strategyId,item.at,item.conditions.map(v=>v.id??null),{basisDay:date});
   for(const row of r.frozen.data.selected)for(const s of row.strategies)
    add('decision',row.code,r.frozen.hash,s.id,r.frozen.data.at,['values'],{sourceId:r.decisionId,quoteAt:row.quoteAt});
   for(const pool of r.pools)for(const v of pool.data.rows)
    add('pool',v.code,pool.hash,'yier',pool.data.capturedAt,['original'],{sourceId:v.signalId,
     state:v.code==='600000'?'已被后续名单撤回':'原时点入选',quoteAt:null});
   const a=r.run;
   for(const sys of a.systems.filter(v=>v.verdict==='pass'))
    add('analysis',a.symbol,r.analysis.hash,sys.id,a.asOf,a.conditions.filter(c=>c.system===sys.id&&c.status==='pass').map(c=>c.id),{basisDay:date});
   for(const rule of a.research36.evaluations.filter(v=>v.status==='research_candidate'))
    add('rules',a.symbol,r.analysis.hash,rule.id,a.asOf,rule.conditionIds,{basisDay:date,sourceId:a.research36.receiptHash});
   const scan=r.report.items[0];
   for(const sys of scan.strategy.strategies.filter(v=>v.pass))
    add('screen',scan.symbol,r.screen.hash,sys.strategyId||sys.strategyIdentity,r.report.asOf,sys.hits.map(c=>c.id),{sourceId:'strategy',quoteAt:null});
   for(const p of scan.strategy.playbookAnalysis.playbooks.filter(v=>v.status==='candidate'))
    add('screen',scan.symbol,r.screen.hash,p.id,r.report.asOf,[p.id],{sourceId:'playbook',quoteAt:null});
   if(!withoutTriggers)for(const t of r.triggered){
    const [raw]=J.readEvidence(x.roots.signalRoot,{date,code:'600000',id:t.signalId}).records;
    const e=raw.evidence;
    add('signal',e.code,raw.archiveHash,e.type,e.triggerAt,['flow'],{sourceId:e.signalId,quoteAt:e.quote.quoteAt});
   }
   const total=expected.size,kinds=new Set();
   assert.equal(view.signals,total);assert.equal(view.rows.length,104);assert.equal(view.ids.size,total);
   assert.equal(view.sources.length,6);assert.equal(view.sources.filter(v=>v.signals>0).length,withoutTriggers?5:6);
   for(const row of view.rows)for(const s of row.signals){
    const key=JSON.stringify([s.kind,row.code,s.reference,s.strategyId,s.at]);
    assert.ok(expected.has(key),'untraceable '+s.kind);
    const {conditions,...more}=expected.get(key);
    expected.delete(key);
    assert.deepEqual(s.conditions.map(c=>c.id??null),conditions,s.kind);
    for(const [k,v] of Object.entries(more))assert.equal(s[k],v,s.kind+' '+k);
    if(s.kind==='decision'||s.kind==='pool')assert.equal(s.conditions[0].value,row.code==='600000'?0:1);
    kinds.add(s.kind);
   }
   assert.equal(expected.size,0);assert.equal(kinds.size,withoutTriggers?7:8);
   return total;
  }
  server=await createFixture({count:0});
  for(const [from,to] of [[x.roots.historyRoot,'strategy-matches'],[x.roots.workspaceRoot,'research-workspace'],
     [x.roots.dailyRoot,'daily-pick-research'],[x.roots.signalRoot,'signal-evidence']])
   req('./tests/helpers/copy-private-fixture.cjs').copyPrivateFixture(from,path.join(server.tmp,'data',to));
  const url=(date,cursor='')=>'/api/v6/matches?scope=strategies&limit=50&day='+date+(cursor?'&cursor='+encodeURIComponent(cursor):'');
  let requests=0;
  async function get(date,cursor,status=200,token=server.token){
   const r=await server.request(url(date,cursor),'GET',null,token);requests++;
   assert.equal(r.status,status,'read '+date);
   assert.ok(!r.raw.includes(server.tmp)&&!r.raw.includes('PRIVATE')&&!r.raw.includes(server.token));
   if(status!==200){assert.equal(r.body.items,undefined);return;}
   assert.match(r.headers['cache-control'],/no-store/);return r.body;
  }
  async function walk(date,missing=false){
   const pages=[];let view;
   do{
    const page=await get(date,view?.cursor);
    pages.push(page);view=appendStrategyPage(view,page,date);
   }while(view.cursor);
   assert.equal(pages.length,3);
   const signals=verify(view,date,missing);
   return {date,view,pages,signals,head:pages[0].nextCursor};
  }
  const a=await walk(days[0]),b=await walk(days[1]);
  const left=appendStrategyPage(null,a.pages[0],a.date),right=appendStrategyPage(null,b.pages[0],b.date);
  assert.throws(()=>appendStrategyPage(left,b.pages[1],a.date));
  assert.throws(()=>appendStrategyPage(right,a.pages[1],b.date));
  assert.throws(()=>appendStrategyPage(left,a.pages[2],a.date));
  assert.throws(()=>appendStrategyPage(a.view,a.pages[0],a.date));
  assert.equal(left.rows.length,50);assert.equal(right.rows.length,50);
  await get(a.date,b.head,409);await get(b.date,a.head,409);
  // Damage exactly one copied trigger receipt. No signal from the affected
  // lane may survive. Other suppliers, the other date and originals remain.
  const dir=path.join(server.tmp,'data','signal-evidence',a.date,'600000');
  const file=path.join(dir,fs.readdirSync(dir).sort().at(-1)),bytes=fs.readFileSync(file);
  fs.appendFileSync(file,'damaged');
  await get(a.date,a.head,409);
  const reduced=await walk(a.date,true);
  assert.equal(reduced.view.sources.find(s=>s.source==='signals').status,'unavailable');
  assert.notEqual(a.view.snapshotId,reduced.view.snapshotId);
  assert.throws(()=>appendStrategyPage(left,reduced.pages[1],a.date));
  const continued=appendStrategyPage(right,await get(b.date,b.head),b.date);
  assert.equal(continued.rows.length,100);assert.equal(continued.snapshotId,b.view.snapshotId);
  fs.writeFileSync(file,bytes);
  await get(a.date,reduced.head,409);
  const recovered=await walk(a.date);
  assert.equal(a.view.snapshotId,recovered.view.snapshotId);
  const owners=await server.request('/api/lock/devices');
  const self=owners.body.items.find(v=>v.role==='edit'&&v.fp==='studio-fixture-admin');
  assert.ok(self);
  const revoked=await server.request('/api/lock/revoke','POST',{confirm:true,id:self.id});
  assert.equal(revoked.body.ok,true);
  await get(a.date,recovered.head,403);await get(b.date,continued.cursor,403);
  console.log(JSON.stringify({controlled:true,dispatch:false,requests,days:2,sources:6,kinds:8,stocks:[a.view.stocks,b.view.stocks],
   originalMatches:[a.signals,b.signals],damagedLane:reduced.signals,recovered:recovered.signals,
   independentDate:true,priorCursorRejected:true,latePageRejected:true,revoked:2,fullMarketCertified:false}));

 }finally{if(server)await server.close();for(const f of cleanup.reverse())f();}
}
main().catch(e=>{console.error(e.name,e.message?.slice(0,108),e.stack?.split('\n').slice(1,5));process.exitCode=1;});
