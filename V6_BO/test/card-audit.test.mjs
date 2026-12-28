import test from 'node:test';
import assert from 'node:assert/strict';
import {readCardEvidence,cardDataSummary,fieldStateLabel} from '../public/nova/card-audit.mjs';
import {projectStateRead} from '../public/nova/market-read-scope.mjs';
const state=(patch={})=>({sessionRole:'edit',authenticated:true,snapshotSchemaVersion:1,
 marketClock:{day:'2026-12-20',openDay:false,trading:false},
 dashboard:{indices:[],mood:{ok:false}},taskState:{stale:true},...patch});
const options=api=>({api,role:'edit',code:'000001',signal:new AbortController().signal});
test('clock survives independent feed failures without passing rejected feed values',()=>{
 const raw=state();
 const p=projectStateRead(raw);
 assert.deepEqual(p.state.dashboard.indices,[]);
 assert.deepEqual(p.excluded.map(x=>x.key),['dashboard.mood','taskState']);
 assert.equal(p.state.taskState,undefined);
 assert.equal(raw.taskState.stale,true);
 assert.equal(projectStateRead(state({dashboard:{ok:false,indices:[1]}})).state.dashboard,undefined);
});
test('40 cards share approved GETs and an observed close, no credentials returned',async()=>{
 const urls=[];
 const result=await readCardEvidence(options(async(url,opts)=>{
  assert.equal(opts.method,'GET');
  urls.push(url);
  if(url==='/api/state')return state();
  if(url.startsWith('/api/kline?'))return {code:'000001',asOf:'2026-12-18',rows:[{date:'2026-12-18'}]};
  if(url.startsWith('/api/diag'))throw Object.assign(Error('PRIVATE'),{status:403});
  return {ok:true,token:'PRIVATE'};
 }));
 assert.equal(result.cards.length,40);
 // The retired approval list must never be requested or earn a success.
 assert.equal(urls.some(url=>url.startsWith('/api/lock/pending-')),false);
 const c15=result.cards.find(c=>c.cardId==='C15');
 assert.match(c15.routes.find(r=>r.path==='/api/lock/pending-list').reason,/已撤销.*不计通过/);
 assert.equal(c15.fields.some(f=>f.route==='/api/lock/pending-list'&&f.state!=='retired'),false);
 assert.deepEqual(c15.fields.filter(f=>f.state==='retired').map(f=>f.field).sort(),['items[].idleLeftHours','viewIdleHours']);
 assert.equal(c15.fields.filter(f=>f.route==='/api/lock/devices'&&f.state!=='retired').length,3);
 assert.match(fieldStateLabel('retired'),/已撤销，不计通过/);
 const sample=states=>cardDataSummary([{issues:0,fields:states.map(state=>({state}))}]);
 assert.equal(sample(['retired']).normal,0);
 assert.equal(sample(['retired','ok']).normal,1);
 assert.equal(sample(['retired','missing']).normal,0);
 assert.equal(result.date,'2026-12-18');
 const clock=result.cards[0].fields.find(f=>f.field==="marketClock.day");
 assert.equal(clock.state,"ok");
 assert.ok(urls.includes('/api/research/strategy36?date=2026-12-18&symbol=000001'));
 assert.ok(urls.includes('/api/auction-review?code=000001&date=2026-12-18'));
 assert.ok(urls.includes('/api/decision-center/pick-review?day=2026-12-18&view=central'));
 assert.ok(urls.some(u=>u.startsWith('/api/research/stock-observations?')&&u.endsWith('&view=bars')));
 assert.equal(urls.length,new Set(urls).size+1);
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
 assert.match(JSON.stringify(result),/HTTP 403/);
});
test('reject unverified identity, locked state and changed role',async()=>{
 for(const patch of [{authenticated:false},{locked:true},{sessionRole:'view'}]){
  await assert.rejects(readCardEvidence(options(async()=>state(patch))));
 }
 let n=0;
 await assert.rejects(readCardEvidence(options(async url=>url==='/api/state'?state(++n===2?{sessionRole:'view'}:{}):{})));
});
test('401 cancels siblings and prevents readout',async()=>{
 const seen=[];
 await assert.rejects(readCardEvidence(options(async(url,{signal})=>{
  if(url==='/api/state')return state();
  if(url.startsWith('/api/kline?'))return {};
  seen.push(signal);
  throw Object.assign(Error(),{status:401});
 })));
 assert.ok(seen.length>0&&seen.length<=3&&seen.every(signal=>signal.aborted));
});

import {verifiedCloseRules} from '../public/nova/close-strategy-panel.mjs';
test('36 rule inspection requires original stock, date, distinct IDs and check sources',()=>{
 const date='2026-12-18',code='000001';
 const strategies=Array.from({length:36},(_,n)=>({id:'rule'+n}));
 const evaluations=strategies.map(({id})=>({id,status:'insufficient_data',checks:[]}));
 const data={ok:true,catalog:{strategies},result:{code,tradeDate:date,evaluations}};
 assert.equal(verifiedCloseRules(data,code,date).counts.insufficient,36);
 assert.equal(verifiedCloseRules(data,'600000',date),null);
 assert.equal(verifiedCloseRules(data,code,'2026-12-17'),null);
 const first=evaluations[0];
 first.id=evaluations[1].id;
 assert.equal(verifiedCloseRules(data,code,date),null);
 first.id=strategies[0].id;
 first.checks.push({value:1,op:'gt',threshold:0,unit:'ratio',evidence:{code}});
 assert.equal(verifiedCloseRules(data,code,date),null);
 first.checks[0].evidence={code,source:'test',evidenceId:'1',unit:'ratio',observedAt:100,availableAt:110};
 assert.equal(verifiedCloseRules(data,code,date),null);
 first.checks[0].evidence.source="tencent";
 assert.ok(verifiedCloseRules(data,code,date));
 first.checks[0].evidence.availableAt=90;
 assert.equal(verifiedCloseRules(data,code,date),null);
});

import {reviewCardFacts} from '../public/nova/review-card-facts.mjs';
test('archive facts keep empty samples distinct from a measured zero',()=>{
 const ctx={code:'000001',date:'2026-12-18'};
 const learning={'/api/learn-status':{ok:true,samples:0,hits:0,pending:2}};
 assert.match(reviewCardFacts('C23',learning,{},ctx)[0],/没有可复算/);
 learning['/api/learn-status'].hits=1;
 assert.deepEqual(reviewCardFacts('C23',learning,{},ctx),[]);
 const history={ok:true,readOnly:true,canTrade:false,capturedTransitions:0,rows:[],wholeHistoryComplete:false};
 assert.match(reviewCardFacts('C39',{'/api/investment-assistant/history':history},{},ctx)[0],/之前的历史未知/);
 const market={kind:'local-close-breadth',day:ctx.date,adv:3,dec:1,flat:1,observed:5,total:6,canNotify:false,canTrade:false};
 const verify=()=>reviewCardFacts('C02',{'/api/state':{localCloseBreadth:market}},{},ctx);
 assert.match(verify()[0],/5\/6/);
 market.flat++;
 assert.deepEqual(verify(),[]);
});
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {observeStock,readStockObservationResearch} from '../src/core/stock-observation-research.js';

// 构造本地供数后经原写入及回读路径，禁止测试自己编造能通过的 revision 或 observationHash。
async function localObservation(t,symbol,dates){
 const dir=mkdtempSync(join(tmpdir(),'card-receipt-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const provider='tencent',priceBasis='unadjusted',identity={symbol,provider};
 const observedAt=Date.parse('2026-12-18T18:00:00+08:00');
 t.mock.method(Date,'now',()=>observedAt);
 const bars=dates.map(date=>({date,open:10,high:13,low:8,close:10,volume:520,amount:5200}));
 const stock={...identity,name:'单元测试股票',priceBasis,source:provider,observedAt,bars};
 const bytes=Buffer.from(JSON.stringify(stock)),rawHash=createHash('sha256').update(bytes).digest('hex');
 const deps={observationRoot:join(dir,'obs'),memoryRoot:join(dir,'memory'),now:()=>observedAt,
  readCalendar:()=>({status:'unavailable',reason:'isolated-calendar'}),
  fetchHistory:async()=>({status:'observed-unverified',provider,source:provider,priceBasis,retrievedAt:observedAt,rawHash,
   rawEvidence:{encoding:'base64',data:bytes.toString('base64'),byteLength:bytes.length,sha256:rawHash},
   units:{volume:'shares',amount:'CNY'},errors:[],provenance:{source:provider,rawHash,firstObservedAt:observedAt,sourceTimestamp:null},stock})};
 const read=()=>readStockObservationResearch(identity,{...deps,barsOnly:true});
 const empty=read(),capture=await observeStock(identity,deps),archive=read();
 assert.equal(capture.status,'captured');
 assert.equal(archive.observation.observationHash,capture.observation.observationHash);
 assert.deepEqual(archive.stock.bars.map(b=>b.date),dates);
 return {archive,capture,empty};
}
test('research diagnostics do not accept wrong stock or denied envelope',async t=>{
 const ctx={code:'000001',date:'2026-12-18'};
 const response={ok:true,result:{status:'captured',researchOnly:true,canTrade:false,
  canNotify:false,verifiedLive:false,observation:{revision:1,observationHash:'a'.repeat(64)},
  history:{status:'stored-observation',tradeDate:ctx.date,priceBasis:'unadjusted',archiveReadOnly:true,provider:'tencent'},
  stock:{symbol:ctx.code,provider:'tencent',priceBasis:'unadjusted',bars:[{date:ctx.date,provider:'tencent',priceBasis:'unadjusted',knownAt:Date.now(),close:10}]}}};
 const verify=()=>reviewCardFacts('C26',{}, {'/api/research/stock-observations':response}, ctx);
 assert.deepEqual(verify(),[],'旧版缺少归属与时间的记录拒绝显示');
 response.result=(await localObservation(t,ctx.code,[ctx.date])).archive;
 assert.match(verify()[0],/1 根/);
 response.result.stock.symbol='600000';
 assert.deepEqual(verify(),[]);
 response.result.stock.symbol=ctx.code;
 response.locked=true;
 assert.deepEqual(verify(),[]);
});

test('single exchange amounts survive without claiming combined coverage, unseen refusals are retained',()=>{
 const day='2026-12-18';
 const m={date:day,receivedAt:Date.parse(day+'T20:00:00+08:00'),source:'sse+szse',unit:'CNY',
  sourceQuoteAt:null,verifiedLive:false,canTrade:false,canNotify:false,partial:true,error:'沪深同日两融余额暂缺',
  scope:'sse-only-partial-ex-bse',rzBalance:null,rqBalance:null,totalBalance:null,
  exchanges:{sse:{exchange:'sse',date:day,unit:'CNY',rzBalance:1100000000000,rqBalance:15000000000},szse:null}};
 const read=(patch={},extra={})=>projectStateRead(state({localCloseBreadth:{day},external:{items:{margin:{...m,...patch},...extra}}})).state;
 assert.equal(read().singleExchangeMargin.exchange,'sse');
 assert.equal(read().external.items.margin,undefined);
 for(const patch of [{canNotify:true},{locked:true},{stale:true},{date:'2026-12-17'},{rqBalance:1}])
  assert.equal(read(patch).singleExchangeMargin,undefined);
 assert.equal(read({},{locked:true}).external.items.locked,true);
});

import {cardReadIssue} from '../public/nova/card-read-integrity.mjs';

test('book choices and citations do not imply replay, but demo selection and test records do',()=>{
 const short='/api/research/shortline',book={id:'main',name:'主研究账户'},demo={id:'demo',name:'演示库'};
 const current={scope:'live',book,books:[book,demo],researchOnly:true,canTrade:false,canNotify:false};
 assert.equal(cardReadIssue(short,{ok:true,state:current}),null);
 for(const patch of [{book:demo},{books:[book,{...demo,mock:true}]},{plans:[{fixture:true}]},{canTrade:true}])
  assert.ok(cardReadIssue(short,{ok:true,state:{...current,...patch}}));
 const source='https://archive.nyu.edu/handle/2451/26706';
 const check=x=>cardReadIssue('/api/research/agent-status',{ok:true,catalog:[{source,id:'amihud_illiq20_rmb',version:'1.0.0',...x}]});
 assert.equal(check({}),null);
 assert.ok(check({source:source+'/replay'}));
 assert.ok(check({fixture:true}));
 assert.ok(cardReadIssue('/api/lock/devices',{ok:true,items:[{acceptance:{kind:'isolated-fixture'}}]}));
});
test('paper projections require reconciled independent account ids and no order permission',()=>{
 const account=id=>({schemaVersion:1,accountId:id,authoritative:true,paperOnly:true,mode:'authoritative-paper-readonly-projection',
  canSubmitOrders:false,canCancelOrders:false,brokerConnected:false,accounting:{auditStatus:'passed',cashEvidence:{accountId:id,status:'reconciled'}}});
 const read=patch=>cardReadIssue('/api/paper/ledger',{ok:true,paper:{pool:account('pool'),pre:{...account('pre'),...patch}}});
 assert.equal(read({}),null);
 for(const patch of [{canSubmitOrders:true},{accountId:'pool'},{events:[{mock:true}]},{brokerConnected:true}])assert.ok(read(patch));
});
test('native news journal still rejects simulated records and actionable flags',()=>{
 const flags={canTrade:false,canTrain:false,canNotify:false};
 const read=patch=>cardReadIssue('/api/research/news-evidence',{ok:true,result:{...flags,readonly:true,mode:'news-evidence-readonly',
  attention:{...flags,mode:'news-attention-local-journal',schemaVersion:1,researchOnly:true,...patch}}});
 assert.equal(read({}),null);
 for(const patch of [{canTrade:true},{items:[{mock:true}]},{researchOnly:false}])assert.ok(read(patch));
});
test('watch read validates the exact stored price condition on every linked card',async()=>{
 const {validateCardPayload}=await import('../public/nova/muse-closure-batch3.mjs');
 const condition={direction:'above',price:14.63,approachDistance:0,expiresAt:1797817990218};
 for(const id of ['C07','C38']){
  const read=c=>validateCardPayload(id,{'/api/fast-stock-moves/watch':{ok:true,limit:20,
   items:[{code:'002077',name:'大港股份',condition:c}]}}).fields.find(f=>f.path==='items[].condition')?.state;
  assert.equal(read(condition),'ok');
  for(const patch of [{price:0},{approachDistance:15},{direction:'any'},{expiresAt:1e17},{extra:true}])
   assert.equal(read({...condition,...patch}),'invalid');
  assert.equal(read(14.63),'invalid');
 }
});

test('C40 financial statement and capital expenditure are strictly bound to the selected batch and period',async()=>{
 const {statementFacts}=await import('../public/nova/review-card-facts.mjs');
 const {readFileSync}=await import('node:fs');
 const proof=JSON.parse(readFileSync(new URL('../../docs/validation/fayo-1149-supply.json',import.meta.url)));
 for(const row of proof.samples){
  const s={symbol:row.symbol,day:proof.day,snapshotId:proof.snapshot,fields:row.fields,knownAt:row.knownAt,
   researchOnly:true,canTrade:false,canNotify:false};
  const facts=patch=>statementFacts({...s,...patch},row.symbol,proof.day,proof.snapshot,row.asOf);
  assert.deepEqual(facts({}),row.facts.slice(0,3));
  for(const bad of [{symbol:'000001'},{knownAt:row.asOf+1},{canTrade:true},{snapshotId:'mismatch'}])
   assert.deepEqual(facts(bad),[]);
  for(const bad of [{reportDate:'2025-09-30'},{source:'other'},{value:0},{evidenceId:'wrong'}]){
   const result=facts({fields:{...s.fields,freeCashflow:{...s.fields.freeCashflow,...bad}}});
   assert.equal(result.some(x=>x.includes('自由现金流')),false);
  }
 }
});

test('rejected trend boards cannot suppress an independent clock or leak through its validation',()=>{
 const raw=state({closeTrendBoards:{trend:{ok:false},smallyang:{ok:false}}});
 const {state:clean,excluded}=projectStateRead(raw);
 assert.equal(clean.marketClock.day,raw.marketClock.day);
 assert.ok(!Object.hasOwn(clean,'closeTrendBoards'));
 assert.deepEqual(excluded.at(-1),{key:'closeTrendBoards',reason:'rejected'});
 assert.equal(raw.closeTrendBoards.trend.ok,false);
});

test('field lookup separates reads and writes and identifies the affected cards and input collection',async()=>{
 const {fieldDependencies}=await import('../public/nova/field-dependencies.mjs');
 const rows=fieldDependencies();
 assert.equal(rows.length,268);
 assert.deepEqual(rows.filter(r=>r.retired).map(r=>r.id),
  ['FD050','FD059','FD060','FD061','FD062','FD063','FD064','FD065','FD083','FD084']);
 assert.equal(rows.filter(r=>r.retired===false).length,258);
 for(const r of rows.filter(r=>r.retired))assert.match(r.calc,/不执行，不计通过/);
 assert.deepEqual(rows.find(x=>x.id==='FD034').deps,['ext:GET /api/search','FD033']);
 assert.deepEqual(rows.find(x=>x.id==='FD132').cards,['C01','C02','C17','C38']);
 assert.equal(rows.find(x=>x.id==='FD268').method,'POST');
 for(const method of ['GET','POST']){
  const assignments=rows.filter(x=>x.method===method).flatMap(x=>x.cards);
  assert.equal(assignments.length,method==='GET'?297:118);
 }
});

test('C26 rejects an earlier bar mismatch despite identical receipt and final close',async t=>{
 const {archiveMatches,emptyArchiveMatches}=await import('../public/nova/observation-archive.mjs');
 const provider='tencent',symbol='600519',priceBasis='unadjusted';
 const bars=['2026-12-17','2026-12-18'].map(date=>({date,close:10,volume:520,knownAt:Date.now(),provider,priceBasis}));
 const old={status:'captured',researchOnly:true,verifiedLive:false,canNotify:false,canTrade:false,scope:'archive-bars-only',
  history:{tradeDate:bars[1].date,archiveReadOnly:true,status:'stored-observation',provider,priceBasis},
  observation:{revision:1,observationHash:'b'.repeat(64)},stock:{symbol,provider,priceBasis,bars}};
 assert.equal(archiveMatches(old,symbol,provider,structuredClone(old)),false,'旧镜像不能证明原始采集');
 const {archive:r,capture,empty}=await localObservation(t,symbol,bars.map(b=>b.date));
 assert.equal(archiveMatches(r,symbol,provider,structuredClone(r)),false,'归档复本不能充当采集');
 assert.equal(archiveMatches(r,symbol,provider),true);
 assert.equal(archiveMatches(r,symbol,provider,capture),true);
 for(const [field,value] of Object.entries({close:12,volume:521,provider:'eastmoney',knownAt:1,date:bars[1].date})){
  const changed=structuredClone(r);
  changed.stock.bars[0][field]=value;
  assert.equal(archiveMatches(changed,symbol,provider,capture),false,field);
 }
 const pseudoEmpty={...old,status:'empty',stock:null,observation:{revision:0},history:{...old.history,symbol,status:'empty',tradeDate:null}};
 assert.equal(emptyArchiveMatches(pseudoEmpty,symbol,provider),false);
 assert.equal(emptyArchiveMatches(empty,symbol,provider),true);
 assert.equal(emptyArchiveMatches(empty,symbol,'eastmoney'),false);
 assert.equal(emptyArchiveMatches(empty,'600000',provider),false);
});

test('MD27 核对依据反查到直接使用者，区分同口径历史与原接口',async()=>{
 const {fieldDependencies}=await import('../public/nova/field-dependencies.mjs');
 const rows=fieldDependencies(),byId=new Map(rows.map(r=>[r.id,r]));
 assert.deepEqual(byId.get('FD105').affected,['FD104','FD106']);
 assert.deepEqual(byId.get('FD104').checks,['FD105','FD103']);
 assert.deepEqual(byId.get('FD021').affected,['FD025','FD043','FD044','FD045']);
 assert.equal(byId.get('FD043').route,'/api/analyze');
 assert.deepEqual(byId.get('FD217').checks,['FD214','FD215','FD216']);
 for(const r of rows){
  for(const id of r.affected)assert.ok(byId.get(id).deps.includes(r.id));
  for(const id of r.deps.slice(1))assert.ok(byId.get(id).affected.includes(r.id));
 }
});

test('distinguish rejected receiver evidence from a failed request without exposing either body',async()=>{
 const path='/api/opportunity-radar/receiver';
 for(const received of [true,false]){
  const result=await readCardEvidence({...options(async url=>{
   if(url==='/api/state')return state({snapshotDay:'2026-12-18'});
   if(!received)throw Error('PRIVATE');
   return {ok:true,result:{error:'PRIVATE'}};
  }),onlyPaths:[path]});
  const entry=result.cards.flatMap(c=>c.routes).find(r=>r.path===path);
  assert.equal(entry.reason,received?'回包未通过 · 已收到响应，未通过本地证据核验':'请求失败或超时');
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
 }
});
