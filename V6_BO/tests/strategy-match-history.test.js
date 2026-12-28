'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createV6MatchesSnapshotStore}=require('../src/core/v6-matches-snapshot');
const {readStrategyMatches}=require('../src/core/strategy-match-history');
const {createHistoryReader}=require('../src/server/strategy-matches-read');
const {experimentInput,day,last,at}=require('./helpers/native-experiment-fixture.cjs');
const S=require('../src/core/research-workspace-store');
const {runUnifiedStrategyProject}=require('../src/core/unified-strategy-project');
function context(t){
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'strategy-archive-'));
 t.after(()=>fs.rmSync(parent,{recursive:true,force:true}));
 const roots={historyRoot:path.join(parent,'history'),dailyRoot:path.join(parent,'picks'),workspaceRoot:path.join(parent,'workspace'),
   signalRoot:path.join(parent,'signals'),displayFile:path.join(parent,'display.json')};
 const errors=[];
 const store=createV6MatchesSnapshotStore({file:roots.displayFile,historyRoot:roots.historyRoot,onError:e=>errors.push(e)});
 function publish(date,n=250,delay=0,persist=true){
  const asOf=at(date,'10:15:00')+delay;
  const {counts}=require('../src/core/candidate-scan-coverage').quantUniverse([],asOf);
  Object.assign(counts,{receivedRows:n,evaluated:n,stockSnapshotAt:asOf,stockSnapshotVersion:'a'.repeat(64)});
  const items=Array.from({length:n},(_,i)=>({code:['60','00','30','68'][i%4]+String(i).padStart(4,'0'),
    name:'原始样本'+i,sector:'板块'+(i%7),price:10,pct:1,quoteAt:asOf-11,receivedAt:asOf-10,quoteSource:'tencent',
    hit:[{id:'1',text:'实际条件一'},{id:'6',text:'实际条件六'}]}));
  const p=store.publish({items,asOf,totalScanned:n,board:'all',persist,evidence:{hotSectorsReady:true,scanCoverage:counts}});
  assert.equal(p.ok,true,JSON.stringify(p));
  assert.deepEqual(errors,[]);
  return items;
 }
 const calls=[];
 const run=async payload=>{calls.push(payload);return {ok:true,result:readStrategyMatches(payload.options)};};
 const client=createHistoryReader({run});
 const read=(date,options={})=>{
  const {cursor,limit=31,credential='session-A-private',extra=[]}=options;
  const q=new URLSearchParams({scope:'strategies',day:date,limit:String(limit)});
  if(cursor!=null)q.set('cursor',cursor);
  for(const [key,value] of extra)q.append(key,value);
  return client(q,{roots,credential,connected:()=>true});
 };
 return {parent,roots,publish,read,calls,run};
}
test('two original dates, 250 instruments each, multi-condition rows and experiment hits remain individually recoverable',async t=>{
 const {roots,publish,read,calls}=context(t);
 const input=experimentInput(roots.workspaceRoot);runUnifiedStrategyProject(input.history,input.options);
 publish(day);publish(last);
 assert.equal(S.readEventReceipt(path.join(roots.historyRoot,day)).rows.length,1);
 const files=()=>fs.readdirSync(roots.historyRoot,{recursive:true}).sort();
 const before=files();
 for(const d of [day,last]){
  const rows=[],ids=new Set();
  let cursor,snapshot;
  do{
   const page=await read(d,{cursor});
   assert.equal(page.ok,true,JSON.stringify(page.error));
   assert.equal(page.scope,'strategies');assert.equal(page.tradeDate,d);assert.equal(page.totalStocks,250);
   assert.equal(page.totalSignals,500+(d===day?7:6),JSON.stringify(page.sources));
   assert.equal(page.offset,rows.length);
   assert.equal(page.canTrade,false);assert.equal(page.canTrain,false);assert.equal(page.canNotify,false);
   assert.equal(page.fullMarketCertified,false);assert.equal(page.allStrategyEngines,false);
   assert.equal(page.matchListComplete,false);
   snapshot??=page.snapshotId;assert.equal(page.snapshotId,snapshot);
   for(const row of page.items){
    rows.push(row);assert.equal(row.signals.filter(r=>r.kind==='quant').length,2);
    for(const s of row.signals){
     assert.match(s.reference,/^[a-f0-9]{64}$/);assert.ok(s.conditions.length);
     assert.ok(!ids.has(s.id));ids.add(s.id);
     if(s.kind==='quant'){
      assert.equal(s.quoteAt,at(d,'10:15:00')-11);assert.equal(s.at,at(d,'10:15:00'));
      assert.equal(s.source,'tencent');assert.match(s.version,/^[a-f0-9]{64}$/);
     }
    }
   }
   if(!cursor)assert.ok(page.hasMore);
   assert.equal(!!page.nextCursor,page.hasMore);cursor=page.nextCursor;
  }while(cursor);
  assert.equal(new Set(rows.map(r=>r.code)).size,250);
  assert.equal(rows.length,250);assert.equal(ids.size,500+(d===day?7:6));
 }
 assert.deepEqual(files(),before);assert.equal(calls.length,18);
 assert.equal(JSON.stringify(calls).includes('session-A-private'),false);
 assert.ok(calls.every(p=>p.action==='strategy-matches-read'));
});
test('a stale, foreign, modified or restarted cursor never switches snapshots or triggers an unsolicited refresh',async t=>{
 const {roots,publish,read,calls,run}=context(t);
 publish(day);const page=await read(day);assert.ok(page.nextCursor,JSON.stringify(page));
 const cursor=page.nextCursor;
 for(const [d,x] of [[last,{}],[day,{credential:'session-B-private'}],[day,{limit:30}],[day,{cursor:cursor.replace('.31.','.32.')}]]){
  const denied=await read(d,{cursor,...x});
  assert.equal(denied.httpStatus,409);assert.equal(denied.items,undefined);
 }
 for(const extra of [[['day',day]],[['token','x']],[['force','1']],[['board','all']],[['scope','close']]]){
  assert.equal((await read(day,{extra})).httpStatus,400);
 }
 for(const d of ['2025-02-30','2025-3-1','2100-01-01','../../other'])assert.equal((await read(d)).httpStatus,400);
 assert.equal((await read(day,{cursor:'not_a_cursor'})).httpStatus,400);
 const q=new URLSearchParams({scope:'strategies',day,limit:'31',cursor});
 assert.equal((await createHistoryReader({run})(q,{credential:'session-A-private',connected:()=>true,roots})).httpStatus,409);
 assert.equal(calls.length,1);
 const stable=await read(day,{cursor});assert.equal(stable.offset,31);
 publish(day,250,2,false);
 assert.deepEqual(await read(day,{cursor}),stable,'display-only calculations cannot write a protected archive');
 publish(day,250,5);
 assert.equal((await read(day,{cursor})).httpStatus,409);
 const fresh=await read(day);
 assert.notEqual(fresh.snapshotId,page.snapshotId);assert.equal(fresh.totalSignals,1000);
});
test('unknown and corrupted sources cannot become a valid zero, expose private paths or outlive a session',async t=>{
 const {roots,read,publish,run}=context(t);
 const first=await read(day);
 assert.equal(first.status,'unavailable');assert.equal(first.totalStocks,null);
 assert.ok(Object.values(roots).every(x=>!fs.existsSync(x)));
 publish(day,2);publish(last,2);
 fs.appendFileSync(path.join(roots.historyRoot,day,'000001.json'),'broken');
 const damaged=await read(day);
 assert.equal(damaged.totalSignals,null);
 assert.ok(damaged.sources.some(s=>s.source==='quant'&&s.status==='unavailable'));
 assert.equal(JSON.stringify(damaged).includes(roots.historyRoot),false);
 let connected=true;
 const loading=createHistoryReader({run:async input=>{const r=await run(input);connected=false;return r;}});
 const denied=await loading(new URLSearchParams({scope:'strategies',day:last}),{credential:'session-A-private',roots,connected:()=>connected});
 assert.equal(denied.httpStatus,403);assert.ok(!denied.items);
});

function originalScreen(now){
 const bars=Array.from({length:140},(_,i)=>({date:new Date(now-86400000*(139-i)).toISOString().slice(0,10),
  open:10+i/100,high:10.23+i/100,low:9.91+i/100,close:10.06+i/100,
  volume:i===139?5e7:2e7,amount:4e8}));
 const fields=require('../strategies/a-share-strategy-pack.json').strategies.flatMap(s=>s.rules.map(r=>r.field));
 const stock={symbol:'600001',code:'600001',name:'合成历史',market:'main',
  feed:{source:'imported',timestamp:now-10},bars,close:bars.at(-1).close,
  ...Object.fromEntries(fields.map(f=>[f,f==='riskScore'?10:90]))};
 return require('../src/strategy/universe-scanner').scanUniverse({stocks:[stock],now,opportunityResearch:true});
}
test('original screen on prior day retains each driver, no board on eligibility alone and no invented quote',async t=>{
 const {roots,read}=context(t), now=at(day,'15:10:00'),saved=at(last,'09:30:00');
 const D=require('../src/core/research-workspace-decision');
 const report=originalScreen(now), row=report.items[0];
 assert.equal(row.ladder.eligible,true);assert.equal(row.ladder.streak,0);
 const drivers=row.strategy.strategies.filter(s=>s.pass);
 assert.ok(drivers.length>=4);assert.ok(drivers.flatMap(s=>s.hits).length>row.strategy.topDrivers.length);
 const record=D.screeningRecord(report,{asOf:saved});
 assert.equal(record.matchAsOf,now);
 S.appendEvent(roots.workspaceRoot,'screen',record,{now:saved+1,requestId:'original_native_screen'});
 const page=await read(day);
 assert.equal(page.totalStocks,1,JSON.stringify(page.sources));
 const signals=page.items[0].signals;
 const strategies=signals.filter(s=>s.sourceId==='strategy');
 assert.equal(strategies.length,drivers.length);
 for(const raw of drivers){
  const kept=strategies.find(s=>s.strategyId===(raw.strategyId||raw.strategyIdentity));
  assert.deepEqual(kept.conditions.map(c=>c.id),raw.hits.map(h=>h.id));
  assert.equal(kept.quoteAt,null);assert.equal(kept.feedAt,now-10);assert.equal(kept.at,now);
  assert.equal(kept.quality,'historical');assert.ok(kept.incomplete);
 }
 assert.ok(signals.some(s=>s.sourceId==='playbook'));
 assert.ok(!signals.some(s=>s.sourceId==='ladder'));
 assert.equal((await read(last)).totalStocks,null);
 assert.throws(()=>D.screeningRecord({...report,asOf:now-1},{asOf:saved}),/筛选原始/);
 row.strategy.strategies[0].hits.pop();
 assert.throws(()=>D.screeningRecord(report,{asOf:saved}),/筛选原始/);
});
test('frozen research candidates show original checks and original observation day without recomputing',async t=>{
 const {roots,read}=context(t);
 const W=require('../src/core/research-workspace'),D=require('../src/core/research-workspace-decision');
 const {fixture,dates,at:time}=require('./helpers/research-workspace-fixtures');
 const f=fixture();
 f.research36=require('../src/strategy/research36-observation').compileObservation(f,{tradingDates:dates,config:{}}).result;
 const run=D.buildWorkspaceDecision(f);
 S.appendEvent(roots.workspaceRoot,'analysis',{...run,codeVersion:W.codeVersion()},{now:time(70)+1,requestId:'sealed_rule_earlier'});
 const raw=run.research36.evaluations.filter(v=>v.status==='research_candidate');
 assert.equal(raw.length,1);
 const page=await read(run.tradeDate);
 assert.equal(page.totalStocks,1,JSON.stringify(page.sources));
 const hits=page.items[0].signals.filter(s=>s.kind==='rules');
 assert.equal(hits.length,1);
 assert.equal(hits[0].strategyId,raw[0].id);
 assert.equal(hits[0].at,run.asOf);assert.equal(hits[0].basisDay,run.tradeDate);
 assert.equal(hits[0].sourceId,run.research36.receiptHash);
 assert.deepEqual(hits[0].conditions.map(c=>c.id),raw[0].conditionIds);
});
test('an archived quote veto overrides a fresh label without erasing the trigger or conflating use permission',async t=>{
 const {roots,read}=context(t),now=at(day,'10:12:00');
 const E=require('../src/core/signal-evidence-chain'),J=require('../src/core/production-signal-journal');
 const samples=[{canNotify:false},{tradable:false},{withdrawn:true},{receivedAt:now+1},{price:0},{quoteAt:now-15001}];
 for(const [i,patch] of samples.entries()){
  const e=E.createProductionSignalEvidence({code:String(600000+i),type:'资金流入',recordKind:'trigger',triggerAt:now,
   strategyVersion:'v1',quote:{price:10,quoteAt:now-200,receivedAt:now,quoteSource:'tencent',quoteFreshness:'fresh',...patch},
   conditions:[{id:'flow',label:'资金增量',value:1,threshold:0,operator:'>',source:'v1',updatedAt:now}]});
  J.appendEvidence(roots.signalRoot,e,{clock:()=>now+1});
 }
 const page=await read(day),source=page.sources.find(r=>r.source==='signals');
 assert.equal(page.totalSignals,6);assert.equal(source.status,'partial');assert.equal(source.gaps,4);
 for(const row of page.items){
  const s=row.signals[0];
  assert.equal(s.conditions[0].value,1);assert.equal(s.incomplete,true);
  if(+row.code<600002){assert.equal(s.quality,'fresh');assert.match(s.state,/受限/);}
  else{assert.equal(s.quality,'原报价不可用');assert.match(s.state,/无效/);}
 }
});
test('chronological trigger journals retain independent repeated events and stop on damage to a single file',async t=>{
 const {roots,read}=context(t);
 const E=require('../src/core/signal-evidence-chain'),J=require('../src/core/production-signal-journal');
 for(const shift of [1,2]){
  const now=at(day,'10:15:00')+shift;
  const e=E.createProductionSignalEvidence({code:'600000',type:'大单快速流入',triggerAt:now,strategyVersion:'rules-v1',
   recordKind:'trigger',quote:{price:10,pct:1,quoteAt:now-1000,receivedAt:now,quoteSource:'eastmoney'},
   conditions:[{id:'flow',label:'资金增量',value:5e7,threshold:3e6,operator:'>',source:'rule-v1',updatedAt:now}],
   risk:{text:'观察风险'}});
  J.appendEvidence(roots.signalRoot,e,{clock:()=>now+3});
 }
 const page=await read(day);
 assert.equal(page.totalStocks,1,JSON.stringify(page.sources));
 assert.equal(page.totalSignals,2);
 const [a,b]=page.items[0].signals;
 assert.equal(a.kind,'signal');assert.notEqual(a.id,b.id);assert.equal(a.at,b.at+1);
 assert.equal(a.quoteAt,a.at-1000);assert.equal(a.conditions[0].id,'flow');assert.equal(a.risk,'观察风险');
 const dir=path.join(roots.signalRoot,day,'600000');
 fs.appendFileSync(path.join(dir,fs.readdirSync(dir)[0]),'x');
 const page2=await read(day);
 assert.equal(page2.totalSignals,null);
 assert.equal(page2.sources.find(s=>s.source==='signals').status,'unavailable');
});

test('private GET reads from the original worker, refuses mixed parameters and rechecks owner revocation on page two',async t=>{
 const {roots,publish}=context(t);
 publish(day);publish(last);
 const f=await require('./helpers/v6-studio-fixture').createFixture({count:0});
 t.after(()=>f.close());
 const target=path.join(f.tmp,'data','strategy-matches');
 require('./helpers/copy-private-fixture.cjs').copyPrivateFixture(roots.historyRoot,target);
 const archive=path.join(target,day),where=fs.readdirSync(archive);
 const url='/api/v6/matches?scope=strategies&day='+day+'&limit=25';
 assert.equal(fs.statSync(target).mode&0o777,0o700);
 assert.equal(fs.statSync(archive).mode&0o777,0o700);
 // The fixture parent is private. Temporarily make only this synthetic
 // subdirectory over-permissive and require the real worker to reject it.
 fs.chmodSync(archive,0o755);
 try{
  const blocked=await f.request(url);
  assert.equal(blocked.body.sources.find(x=>x.source==='quant').status,'unavailable');
  assert.equal(blocked.body.totalStocks,null);
  assert.deepEqual(blocked.body.items,[]);
 }finally{fs.chmodSync(archive,0o700);}
 const first=await f.request(url);
 assert.equal(first.status,200,JSON.stringify(first.body?.error));
 assert.equal(first.body.totalStocks,250,JSON.stringify(first.body?.sources));
 assert.equal(first.body.totalSignals,500);
 assert.equal(first.body.items.length,25);assert.match(first.headers['cache-control'],/no-store/);
 assert.equal(first.raw.includes(f.token),false);
 const cursor=url+'&cursor='+first.body.nextCursor;
 const second=await f.request(cursor);
 assert.equal(second.status,200);assert.equal(second.body.offset,25);
 assert.equal(second.body.snapshotId,first.body.snapshotId);
 assert.equal((await f.request(cursor.replace(day,last))).status,409);
 for(const suffix of ['&limit=20','&scope=close','&force=1','&day='+last,'&token=invalid','&cursor=x','&write=1']){
  const bad=await f.request(url+suffix);
  assert.ok([400,403].includes(bad.status),suffix+' '+bad.status);
  assert.equal(bad.body?.items,undefined);
 }
 assert.ok([403,405].includes((await f.request(url,'POST',{})).status));
 for(const token of [f.viewerToken||'no-session','']){
  const denied=await f.request(url,'GET',null,token);
  assert.ok([401,403].includes(denied.status),JSON.stringify([!!token,denied.status,denied.body?.error,!!denied.body?.items]));
  assert.equal(denied.body?.items,undefined);
 }
 const devices=await f.request('/api/lock/devices');
 const device=devices.body.items.find(x=>x.role==='edit'&&x.fp==='studio-fixture-admin');
 assert.ok(device);
 assert.equal((await f.request('/api/lock/revoke','POST',{confirm:true,id:device.id})).body.ok,true);
 const revoked=await f.request(cursor);
 assert.equal(revoked.status,403);assert.equal(revoked.body?.items,undefined);
 assert.deepEqual(fs.readdirSync(archive),where);
});

test('decision and producer receipts keep every source separately, with subsequent withdrawals and actual zero values',async t=>{
 const {roots,read}=context(t);
 const {captureProducerPublication,freezeProducerPublication}=require('../src/core/pick-producer-freeze');
 const {freezeBoard}=require('../src/core/daily-pick-review');
 const date='2026-11-20',now=at(date,'10:10:00'),decisionId='a'.repeat(64),authorize=()=>true;
 const authority='fayo-decision-center';
 const board={authority,schemaVersion:1,day:date,calculatedAt:now,sessionOpen:true,ruleVersion:'native-test-rule',
  scan:{status:'finished',validQuotes:1,examined:1},weather:{status:'green',canConsider:true},reasons:[],reviewControls:[],
  cards:[{code:'600000',authority,day:date,decisionId,reason:'原量价',priceBasis:'unadjusted',
   plan:{decisionId,buyLow:9.8,buyHigh:10,target:12,stop:9},quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:now-500,receivedAt:now-200},
   resonanceStrategies:[{id:'volume',label:'量价'},{id:'trend',label:'趋势'}],
   conclusion:{evidence:[{id:'values',label:'原量价条件',value:0,threshold:-1,operator:'>',updatedAt:now,account:'PRIVATE'}]}}]};
 freezeBoard(roots.dailyRoot,board,{now,authorize});
 const capturedAt=at(date,'18:45:00');
 const raw=Array.from({length:2},(_,i)=>({code:String(600000+i),name:'原研究'+i,price:10+i,
  canTrade:false,calibrationCertified:false,probKind:'model-estimate',risk:'原风险条件',
  researchEvidence:{source:'em',tradeDate:date,receivedAt:now},
  conditionEvidence:[{id:'original',label:'原发布条件',value:i,threshold:1,updatedAt:now}],
  conditionInputs:[{producer:'original',evaluatedAt:now,values:{risk:{retained:true},score:i}}]}));
 function write(rows,time){
  const p=captureProducerPublication({producer:'yier',sourceDay:date,rows,strategyVersion:'original-native-rule',
   ruleFingerprint:'b'.repeat(64),completePublishedList:true},{capturedAt:time});
  return freezeProducerPublication(roots.dailyRoot,p,{now:time,authorize});
 }
 const first=write(raw,capturedAt);
 const second=write([raw[1]],capturedAt+1);
 assert.equal(second.data.withdrawn.length,1);
 const page=await read(date);assert.equal(page.totalStocks,2,JSON.stringify(page.sources));assert.equal(page.totalSignals,5);
 const signals=page.items[0].signals;
 assert.equal(signals.length,3);assert.equal(signals[0].sourceId,first.data.rows[0].signalId);
 assert.equal(signals[0].state,'已被后续名单撤回');assert.equal(signals[0].feedAt,now);
 assert.equal(signals[0].quoteAt,null);
 const decisions=signals.filter(s=>s.kind==='decision');
 assert.deepEqual(decisions.map(s=>s.strategyId).sort(),['trend','volume']);
 assert.ok(decisions.every(v=>v.version==='native-test-rule'&&v.sourceId===decisionId&&v.at===now&&v.quoteAt===now-500));
 assert.deepEqual(decisions[0].conditions,[{id:'values',text:'原量价条件',value:0,threshold:-1,operator:'>',updatedAt:now}]);
 assert.equal(JSON.stringify(page).includes('PRIVATE'),false);
});

test('SYS42 browser checks every archived code, condition group and end marker including negative pages',async t=>{
 const {appendStrategyPage:join}=await import('../public/nova/strategy-match-history.mjs');
 const {roots,publish,read}=context(t);
 const input=experimentInput(roots.workspaceRoot);runUnifiedStrategyProject(input.history,input.options);
 publish(day);publish(last);
 for(const date of [day,last]){
  let view=null;
  do{
   const p=await read(date,{limit:50,cursor:view?.cursor});
   const count=view?.rows.length||0;
   const row=p.items[0],more=p.hasMore;
   const changes=[
    q=>q.totalSignals++,q=>q.tradeDate='2018-10-02',q=>q.canTrade=true,q=>q.canTrain=true,
    q=>q.liveCertified=true,q=>q.allStrategyEngines=true,q=>q.sources[0].signals++,
    q=>q.sources[0].source='other',q=>q.items.push(q.items[0]),q=>q.items[0].code='wrong',
    q=>q.items[0].signals.push(q.items[0].signals[0]),q=>q.items[0].signals[0].kind='unknown',
    q=>q.offset++,q=>q.hasMore=!more,q=>q.nextCursor=more?null:'old',q=>q.items[0].signals[0].at=0,
    q=>q.items[0].signals[0].conditions=[null],q=>q.incompleteSignals=q.totalSignals+1
   ];
   if(view)changes.push(q=>q.items[0].code=view.rows[0].code,q=>q.snapshotId='a'.repeat(64),
    q=>q.items[0].signals[0].id=view.rows[0].signals[0].id);
   for(const modify of changes){
    const copy=structuredClone(p);modify(copy);assert.throws(()=>join(view,copy,date),/archive-mismatch/);
   }
   assert.equal(view?.rows.length||0,count);
   view=join(view,p,date);
   assert.deepEqual(view.rows[count],row);
  }while(view.cursor);
  assert.equal(view.rows.length,250);assert.equal(view.ids.size,date===day?507:506);
 }
 const d='2020-07-03',empty=await read(d,{limit:50});
 assert.equal(join(null,empty,d).signals,null);
 assert.throws(()=>join(null,{...empty,totalSignals:0},d),/archive-mismatch/);
});
