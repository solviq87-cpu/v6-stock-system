import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {quantUniverse,quantCoverage} from '../src/core/candidate-scan-coverage.js';
import {createV6MatchesSnapshotStore} from '../src/core/v6-matches-snapshot.js';
import {poolBoard} from '../public/nova/muse-wiring-shell.mjs';
import {extractC03,P1A43_COMPLEX22_IDS} from '../public/nova/muse-p1a43-extract.mjs';
import {dispatchP1a43,p1a43Candidate,p1a43CoreChain} from '../public/nova/muse-p1a-closeout.mjs';

const day='2026-11-30',compact=day.replaceAll('-',''),now=Date.parse(day+'T10:00:00+08:00');
const opts={day,now,role:'edit'};
const Q='/api/quant-picks',A='/api/auction-resonance',I='/api/intraday-strong',W='/api/wash-trend',
 P='/api/preseal',S='/api/shortline',M='/api/v6/matches';
const routes=[Q,A,I,W,P,S,M];
// Place the existing isolated input fixtures on one trading morning before
// calling each original producer. No legacy assertion, production function
// or published receipt is edited. These are synthetic consistency tests.
const req=createRequire(import.meta.url);
function harness(file,names,dates={}){
 const target=req.resolve(file);
 let src=readFileSync(target,'utf8');
 src=src.slice(0,src.includes("\ntest('")?src.indexOf("\ntest('"):src.indexOf('module.exports='));
 for(const [from,to] of Object.entries(dates)){
  assert.ok(src.includes(from),from);src=src.replaceAll(from,to);
 }
 return Function('require','__dirname',src+'\nreturn {'+names+'}')(createRequire(target),path.dirname(target));
}
const wash=harness('./fayo-1151-wash-receipt.test.js','setup,stock,second,day');
const momentum=harness('./fayo-1151-momentum-receipt.test.js','scanner,tick,join,day',{'2026-11-26':day,'20261126':compact});
const auction=harness('./auction-resonance-read-isolation.test.js','engine,attachOpeningReceipts',{'2026-11-09':day,'20261109':compact});
const preseal=harness('./helpers/fayo-1151-preseal-fixture.js','fixture,observedAt,priorAt',
 {'2026-11-16':day,'16:00':'10:00','15:05':'09:59'});
const shortline=harness('./helpers/fayo-1151-shortline-fixture.js','fixture',
 {'2026-11-16':day,'2026-11-13':'2026-11-27','14:00':'10:00'});
const supply=readFileSync(new URL('./fayo-1151-p1a-scan-supply.test.mjs',import.meta.url),'utf8');
const scan=Function('assert','quantUniverse','quantCoverage','createV6MatchesSnapshotStore','day','at','version',
 supply.slice(supply.indexOf('function scan('),supply.indexOf('function published('))+'\nreturn scan;')(
 assert,quantUniverse,quantCoverage,createV6MatchesSnapshotStore,day,now,'e'.repeat(64));
const original=readFileSync(new URL('../test/muse-p1a43-extract.test.mjs',import.meta.url),'utf8');
const old=Function(original.slice(original.indexOf('const DAY'),original.indexOf("\ntest('"))+'\nreturn OK;')();

async function inputs(){
 const {quant,store,first}=scan(62);
 const {S:state,events,scan:run}=auction.engine();auction.attachOpeningReceipts(state);
 const opening=structuredClone(await run({board:'all'}));
 assert.equal(events.pushed+events.logged,0);
 const intraday=await momentum.scanner([momentum.join(),momentum.tick('600002',{speed:null,speedStatus:'missing'})])();
 const retained=structuredClone(await wash.setup({stocks:[wash.stock(),wash.second()]}).scan());
 assert.equal(wash.day,day);
 const f=preseal.fixture(1);
 f.S.ztSentLog.push({code:'600002',at:preseal.observedAt,type:'surge'},
  {code:'600003',at:preseal.priorAt,type:'rush'},{code:'600003',at:preseal.observedAt+5,type:'seal'});
 const prior=f.read();
 const shortlist=shortline.fixture(12).read();
 const table={[Q]:quant,[A]:{...opening,snapshotDay:compact},[I]:intraday,
  [W]:{...retained,snapshotDay:compact,items:retained.items.slice(0,1)},[P]:prior,[S]:shortlist,[M]:first};
 return {table,store};
}
const {table,store}=await inputs();

// The auction basis records observation only. Even a valid underlying
// opening quote does not upgrade it to an authenticated action.
test('C03 reads original, deeply nested opening quotes as unverified research only',()=>{
 const read=p=>poolBoard({[A]:p},'edit',{expectDay:day,now}).find(r=>r.id==='auction');
 const before=structuredClone(table[A]),r=read(table[A]);
 assert.equal(r.state,'ready');assert.match(r.label,/未认证/);
 assert.equal(r.meta.reportedCount,2);assert.equal(r.meta.totalScanned,2);
 for(const v of [r.meta,...r.rows]){
  assert.equal(v.researchOnly,true);assert.equal(v.canTrade,false);assert.equal(v.canNotify,false);
  assert.equal(v.liveCertified,false);
 }
 assert.equal(r.rows[0].conditionCoverage.status,'partial');
 assert.equal(r.rows[0].conditionInputs[0].values.auctionBasis.status,'same-day-capture-unverified');
 assert.equal(r.rows[0].conditionInputs[0].values.auctionInput.fourteenAuctionEvidence.quoteSource,'tencent');
 assert.deepEqual(before,table[A]);
 for(const [k,mutate] of Object.entries({
  basis:p=>{p.auctionEvidence.verifiedLive=true;},
  basisClock:p=>{p.auctionEvidence.publishedAt=now+1;},
  sector:p=>{p.screening.outside++;},
  claimed:p=>{p.canNotify=true;},
  hidden:p=>{p.items[0].conditionCoverage.denied=true;},
  badBasis:(p,v)=>{v.auctionBasis.phase=1;},
  rejected:(p,v)=>{v.auctionInput.feed={quality:{revoked:true}};},
  missing:(p,v)=>{delete v.auctionInput.fourteenAuctionEvidence;},
  conflict:(p,v)=>{v.auctionInput.fourteenAuctionEvidence.amount++;},
  quote:(p,v)=>{v.auctionInput.fourteenAuctionEvidence.quoteSource='simulated';},
  nested:(p,v)=>{v.auctionInput.fourteenAuctionEvidence.sourceReceipt={quality:{sourceConflict:true}};},
  blocked:(p,v)=>{v.auctionInput.fourteenAuctionEvidence.hidden=true;},
  fields:(p,v)=>{v.auctionInput.fourteenAuctionEvidence.quality={source:'mock'};},
  row:p=>{p.items[0].conditionCoverage.missing[0].simulated=true;},
  arrays:p=>{p.items[0].conditionInputs.simulated=true;},
  nestedClock:(p,v)=>{v.auctionInput.fourteenAuctionEvidence.firstKnownAt=now;},
  unsupported:p=>{p.items[0].conditionInputs[0].producer='other';},
  inherited:p=>{Object.setPrototypeOf(p.items[0].conditionInputs[0].values,{simulated:true});},
  nonEnumerable:(p,v)=>{Object.defineProperty(v.auctionInput.fourteenAuctionEvidence,'revoked',{value:true});}
 })){
  const bad=structuredClone(table[A]);mutate(bad,bad.items[0].conditionInputs[0].values);
  const b=read(bad);
  assert.notEqual(b.state,'ready',k);assert.equal(b.count,null,k);
 }
});

test('C03 sector-only and historical same-day candidates retain their distinct provenance',async()=>{
 for(const source of ['legacy','sector','published']){
  const {scan:run,S:state}=auction.engine();
  if(source!=='legacy')auction.attachOpeningReceipts(state);
  if(source==='sector')state.auction.strong[0].withdrawn=true;
  if(source==='published'){
   state.auction.signalObservedAt=Date.parse(day+'T09:25:07+08:00');
   state.auction.publishedAt=Date.parse(day+'T09:25:11+08:00');
  }
  const p=structuredClone(await run({board:'all'}));p.snapshotDay=compact;
  const read=poolBoard({[A]:p},'edit',{expectDay:day,now}).find(r=>r.id==='auction');
  assert.equal(read.state,'ready',source);assert.equal(read.meta.canNotify,false);
  const row=read.rows.find(x=>x.code==='000001');
  assert.equal(row.auctionInputStatus,source==='legacy'?'auction-snapshot-unverified':'sector-only');
  assert.equal(row.openingEvidence,null);assert.equal(row.auctionQuoteAt,null);
  assert.equal(row.liveCertified,false);assert.equal(row.canTrade,false);
 }
});

test('C03 seven native receipts preserve each denominator, first and final pages and distinct populations',()=>{
 const before=structuredClone(table),first=extractC03(table,opts);
 assert.equal(first.state,'ready',JSON.stringify(first));
 assert.equal(first.poolCount,7);assert.equal(first.rowTotal,117);
 assert.equal(first.denominatorTotal,219);assert.equal(first.dedupRemoved,0);
 assert.deepEqual(first.pools.map(p=>[p.route,p.day,p.count,p.reportedCount,p.denominator,p.denominatorField]),[
  [Q,day,50,62,100,'scanCoverage.evaluated'],[A,day,2,2,2,'totalScanned'],
  [I,day,1,1,2,'momentumScope.inScope'],[W,day,1,2,2,'washCoverage.boardSymbols'],
  [P,day,3,3,1,'sealedN'],[S,day,10,12,12,'screening.submitted'],[M,day,50,62,100,'scanCoverage.evaluated']]);
 assert.equal(first.pools[2].unjudged,1);assert.equal(first.pools[3].matched,2);
 assert.equal(first.pools[4].priorCount,1);assert.equal(first.pools[5].truncated,2);
 assert.equal(first.pools[6].offset,0);assert.equal(first.pools[6].hasMore,true);
 assert.equal(first.pools[6].nextCursor,table[M].nextCursor);
 for(const output of [first,dispatchP1a43('C03',table,opts)]){
  assert.equal(output.canTrade,false);assert.equal(output.canNotify,false);
  assert.equal(output.researchOnly,true);assert.equal(output.realPayloadVerified,false);
  assert.doesNotMatch(JSON.stringify(output),/never-sent-to-screen|样本|auctionInput|"codes"/);
 }
 assert.deepEqual(before,table);
 const second=store.page({limit:50,cursor:table[M].nextCursor});
 const last=extractC03({...table,[M]:second},opts);
 assert.equal(last.state,'ready');assert.equal(last.rowTotal,79);assert.equal(last.denominatorTotal,219);
 assert.deepEqual([last.pools[6].count,last.pools[6].reportedCount,last.pools[6].offset,last.pools[6].hasMore],[12,62,50,false]);
 const empty=scan(0),zero=extractC03({...table,[M]:empty.first,[Q]:empty.quant},opts);
 assert.equal(zero.state,'ready');assert.equal(zero.rowTotal,17);assert.equal(zero.denominatorTotal,219);
 for(const i of [0,6])assert.deepEqual([zero.pools[i].state,zero.pools[i].reportedCount],['empty',0]);
});

test('C03 all 22 extractors, candidate and core adapters retain original closure checks with a dated seven-pool source',()=>{
 assert.equal(P1A43_COMPLEX22_IDS.length,22);
 for(const id of P1A43_COMPLEX22_IDS){
  const [payload,context]=id==='C03'?[table,opts]:old[id];
  const r=dispatchP1a43(id,payload,context??{});
  assert.equal(r.extractor,true,id);assert.equal(r.state,'ready',id);
  assert.equal(r.acceptance,'not-formally-accepted',id);assert.ok(r.externalRemaining,id);
  assert.notEqual(dispatchP1a43(id,{}).state,'ready',id);
 }
 const core=p1a43CoreChain({payloadByRoute:table,payloadById:{REVIEW09:{...old.REVIEW09[0],day}},role:'edit',day},{now});
 assert.equal(core.items.find(r=>r.id==='C03').state,'ready');
 assert.equal(core.undecided.length,41);assert.equal(core.remaining.formallyAcceptedNew,0);
 assert.ok(core.wiredLines.some(line=>line.startsWith('p1a43:C03=ready')));
 const cand=p1a43Candidate({C03:table},opts);
 assert.equal(cand.items[0].state,'ready');assert.equal(cand.undecided.length,42);
 const legacy=extractC03(...old.C03);
 assert.equal(legacy.state,'missing');assert.equal(legacy.rowTotal,null);assert.equal(legacy.denominatorTotal,null);
});

test('C03 will not reconstitute a denominator from raw aliases after the chosen source fails',()=>{
 const scan3=scan(3),small={...table,[Q]:scan3.quant,[M]:scan3.first};
 const check=(route,bad,key)=>{
  const r=extractC03({[route]:bad},opts),p=r.pools.find(v=>v.route===route);
  assert.notEqual(r.state,'ready',route+key);
  assert.deepEqual([r.denominatorTotal,r.rowTotal,p.denominator,p.reportedCount,p.count],[null,null,null,null,null],route+key);
 };
 for(const [route,field] of [[Q,'scanCoverage'],[A,'screening'],[I,'momentumScope'],[W,'washCoverage'],
     [P,'presealScope'],[S,'screening'],[M,'scanCoverage']]){
  const d=small[route],member=route===S?'candidates':'items';
  for(const [key,change] of Object.entries({
   missing:p=>{delete p[field];p.denominator=999;p.totalScanned=999;p.totalStocks=999;p.total=999;p.count=1;},
   denied:p=>{p.sessionRole='view';},
   hidden:p=>{p[field].hidden=true;},
   revoked:p=>{p[field].sourceReceipt={quality:{revoked:true}};},
   displaced:p=>{p[field].feed={quality:{knownAt:now+1}};},
   stale:p=>{p[member][0].feed={quality:{validUntil:now-1}};},
   conflict:p=>{p[member][0].sourceReceipt={quality:{sourceConflict:true}};},
   duplicate:p=>{p[member].push(structuredClone(p[member][0]));},
   wrongDay:p=>{p.tradeDate='2026-11-27';},
   wrongSource:p=>{p.denominator=999;},
   wrongCount:p=>{p.reportedCount=999;}
  })){
   const bad=structuredClone(d);change(bad);check(route,bad,key);
  }
 }
 const conflicts=[
  [M,{...table[M],nextCursor:'stale'}],[M,{...small[M],totalStocks:100}],
  [Q,{...small[Q],scanCoverage:{...small[Q].scanCoverage,missingFloatCap:1}}],
  [S,{...small[S],screening:{...small[S].screening,omittedRanks:[3,12]}}],
  [W,{...small[W],washCoverage:{...small[W].washCoverage,matched:40}}],
  [P,{...small[P],sealedN:5}],[I,{...small[I],momentumScope:{...small[I].momentumScope,inScope:3}}]
 ];
 for(const [route,bad] of conflicts)check(route,bad,'native');
 const expired=extractC03(small,{...opts,now:now+600001});
 assert.equal(expired.denominatorTotal,null);
 for(const route of [I,W,S])assert.equal(expired.pools.find(p=>p.route===route).denominator,null);
 for(const changed of [
   {...small,[Q]:{...small[Q],snapshotId:'b'.repeat(24)}},
   {...small,[Q]:{...small[Q],items:[...small[Q].items].reverse()}},
   {...small,[M]:table[M]}
 ]){
  const r=extractC03(changed,opts);assert.equal(r.state,'conflict');assert.equal(r.denominatorTotal,null);
 }
 const state={snapshotDay:day,marketClock:{day},closeSession:{tradeDate:day,cards:{
  quant:{...small[Q],sourceReceipt:{quality:{withdrawn:true}}}}}};
 const fromClose=extractC03({...small,'/api/state':state},opts);
 assert.equal(fromClose.state,'missing');assert.equal(fromClose.pools[0].denominator,null);
 assert.equal(fromClose.pools[6].denominator,100);
});

test('C03 caller authority and date are independent of self-claimed fields and ledger membership',()=>{
 const data={...table,sessionRole:'edit'};
 for(const context of [{day,now},{...opts,role:'view'},{...opts,authenticated:false},{...opts,sessionRole:'view'},
  {...opts,fetchedCrossDay:true},{...opts,tradeDay:'2026-11-27'},{...opts,nowAt:now-1}]){
  const r=extractC03(data,context);assert.notEqual(r.state,'ready');
  assert.equal(r.rowTotal,null);assert.equal(r.denominatorTotal,null);assert.equal(r.pools,null);
 }
 for(const patch of [{sessionRole:'view'},{authenticated:false},{ok:false},{revoked:true},{fetchedCrossDay:true},
   {'/api/state':{snapshotDay:'2026-11-27'}},{'/api/state':{marketClock:{day},authenticated:false}}]){
  const r=extractC03({...data,...patch},opts);
  assert.notEqual(r.state,'ready');assert.equal(r.denominatorTotal,null);
 }
 let touched=false;
 const accessor={...data};Object.defineProperty(accessor,Q,{get(){touched=true;throw Error('not data')}});
 assert.equal(extractC03(accessor,opts).state,'missing');assert.equal(touched,false);
 const ledger={day,pools:routes.map((route,i)=>({route,day,state:i?'empty':'ready',
   codes:i?[]:['600000'],count:i?0:1,reportedCount:i?0:1,denominator:i+2}))};
 const r=extractC03(ledger);assert.equal(r.state,'ready');assert.equal(r.countsAsReal,false);
 assert.equal(r.rowTotal,1);assert.equal(r.denominatorTotal,35);
 for(const p of [{route:null},{route:A},{state:'paused'},{count:null},{rowCount:2},{state:'empty'},{denominator:null,total:2},
   {codes:['60000']},{count:2,codes:['600000','600000']},{totalScanned:500},{hasMore:true},{reportedCount:'1'}]){
  const bad=structuredClone(ledger);Object.assign(bad.pools[0],p);
  const result=extractC03(bad);assert.notEqual(result.state,'ready',JSON.stringify(p));
  assert.equal(result.denominatorTotal,null);assert.equal(result.rowTotal,null);
 }
});

test('C03 separates locked, unpublished, retained, absent and certified empty route receipts',()=>{
 const source=scan(0);
 for(const [label,patch] of [
   ['locked',{locked:true}],['unpublished',{status:'not-ready'}],['unpublished',{status:'computing'}],
   ['snapshot',{snapshotRetained:true}],['snapshot',{isSnapshot:true}],
   ['unavailable',{freezeUnavailable:true}],['zero-hit',{}]]){
  const q={...source.quant,...patch};
  const r=extractC03({[Q]:q},opts),p=r.pools[0];
  assert.equal(p.publicationState,label);assert.equal(r.pools[1].publicationState,'missing');
  if(label==='zero-hit')assert.deepEqual([p.state,p.count,p.reportedCount,p.denominator],['empty',0,0,100]);
  else assert.deepEqual([p.count,p.reportedCount,p.denominator],[null,null,null]);
 }
});
