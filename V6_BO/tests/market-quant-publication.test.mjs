import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createV6MatchesSnapshotStore} from '../src/core/v6-matches-snapshot.js';
import {quantUniverse,quantCoverage} from '../src/core/candidate-scan-coverage.js';
import * as market from '../public/nova/market.js';
import {matchScopeText,liveMatchPageIssue} from '../public/nova/close-scan-panel.mjs';
import {poolBoard} from '../public/nova/muse-wiring-shell.mjs';

const day='2026-12-21',at=Date.parse(day+'T10:15:00+08:00'),version='e'.repeat(64);
const archive=market.closedPoolArchiveState({snapshotDay:day},day);
function scan(hits=62,missing=0){
 const {counts}=quantUniverse([],at);
 Object.assign(counts,{receivedRows:100,evaluated:100-missing,missingHistory:missing,stockSnapshotAt:at-10,
  stockSnapshotVersion:version,expectedListed:100,listedWithoutSource:0,outsideListing:0,rosterHash:'a'.repeat(64)});
 const items=Array.from({length:hits},(_,i)=>({code:String(600001+i),name:'离线样本'+i,price:13,pct:1,quoteAt:at-500,
  quoteSource:'tencent',receivedAt:at-200,tradeDate:day,hitIds:[1],hit:[{id:1,text:'条件一'}]}));
 const c=quantCoverage(counts,counts.evaluated,true,hits);
 const store=createV6MatchesSnapshotStore();
 const saved=store.publish({items,totalScanned:c.evaluated,board:'all',asOf:at,evidence:{scanCoverage:c,hotSectorsReady:true}});
 assert.equal(saved.ok,true);
 const first=store.page({limit:50});
 return {first,store,quant:{ok:true,board:'all',asOf:at,snapshotDay:day,snapshotId:first.snapshotId,
  stockSnapshotVersion:version,stockSnapshotAt:at-10,totalScanned:c.evaluated,scanCoverage:c,
  completeForScope:c.completeForScope,count:hits,items:items.slice(0,50)}};
}
const count=p=>market.poolReportedCount(p,'quant',archive);
const html=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
const apply=runInNewContext(html.slice(html.indexOf('function poolOutcome('),html.indexOf('function fmtNum(v,digits){'))+';poolOutcome',{nativeMarket:market});
function owner(p){
 const pool={id:'quant',idx:p.items.map((_,i)=>i),count:p.count,reportedCount:p.count};
 apply(pool,p,{marketClock:{day,trading:true}});
 return pool;
}
const board=p=>poolBoard({'/api/quant-picks':p},'edit',{expectDay:day}).find(x=>x.id==='quant');

test('FD179 the quant page, C03 and the full publication agree on total hits and keep partial evidence',()=>{
 for(const [n,gaps] of [[62,0],[62,10],[2,10],[0,0],[0,10]]){
  const {quant:q,first:p,store}=scan(n,gaps),reported=n||(!gaps?0:null);
  assert.equal(count(q),reported);
  assert.equal(owner(q).count,reported);
  assert.equal(owner(q).reportedCount,reported);
  if(n)assert.equal(board(q).meta.reportedCount,n);
  assert.equal(p.totalStocks,n);
  assert.equal(p.totalScanned,100-gaps);
  assert.equal(p.completeForScope,!gaps);
  assert.equal(liveMatchPageIssue(p),null);
  if(n>50){
   const next=store.page({limit:50,cursor:p.nextCursor});
   const all=market.aggregateNextPage(p,market.checkMatchPage(next,50));
   assert.equal(all.items.length,n);assert.equal(all.hasMore,false);
   assert.deepEqual(all.items.slice(0,50).map(r=>r.code),q.items.map(r=>r.code));
  }
 }
});

test('FD179 rejects a page length substituted for the total or an unbound receipt without erasing original observations',()=>{
 const {quant:q}=scan(),before=structuredClone(q);
 for(const patch of [{count:101},{count:49},{count:50,total:62},{count:50,totalStocks:62},
   {completeForBoard:false},{boardFallback:true},{totalScanned:110},{hasMore:false},
   {stockSnapshotAt:at-9},{stockSnapshotVersion:'b'.repeat(64)},{day:'2026-12-18'},
   {asOf:at-50},{pending:true},{revoked:true},{offset:5},
   {scanCoverage:{...q.scanCoverage,zeroHitsVerified:true}},
   {scanCoverage:{...q.scanCoverage,expectedListed:102}},
   {scanCoverage:{...q.scanCoverage,receivedRows:101}},
   {items:[{...q.items[0],receivedAt:at-5},...q.items.slice(1)]},
   {items:[{...q.items[0],tradeDate:'2026-12-18'},...q.items.slice(1)]},
   {items:[q.items[1],...q.items.slice(1)]}]){
  const p={...q,...patch},label=Object.keys(patch).join(',');
  assert.equal(count(p),null,label);
  assert.equal(owner(p).count,null,label);
  assert.equal(owner(p).reportedCount,null,label);
  const checked=board(p);
  assert.equal(checked.meta?.reportedCount,undefined,label);
  assert.notEqual(checked.meta?.completeForScope,true,label);
 }
 assert.deepEqual(q,before);
});

test('FD176 a complete received-row scope does not override invalid stages, a conflicting stock version or a zero claim',()=>{
 const {first}=scan();
 const c=first.scanCoverage;
 for(const patch of [{totalScanned:99},{stockSnapshotAt:at-9},{stockSnapshotVersion:'b'.repeat(64)},
  {scanCoverage:{...c,zeroHitsVerified:true}},{scanCoverage:{...c,invalidBatchClock:1}},
  {scanCoverage:{...c,listedWithoutSource:1}},{scanCoverage:{...c,diskHistory:101}},
  {scanCoverage:{...c,fullMarketCertified:true}},{scanCoverage:{...c,completeForScope:false}},
  {scanCoverage:{...c,missingSector:3}},{scanCoverage:{...c,revoked:true}}]){
  const p={...first,...patch},label=Object.keys(patch).join(',');
  assert.ok(liveMatchPageIssue(p),label);
  assert.doesNotMatch(matchScopeText(p),/本批输入齐全/,label);
  assert.doesNotMatch(market.matchSnapshotFacts(p,at).lines[2],/扫描范围完整 是/,label);
 }
});

test('C03 a zero requires a fully reconciled denominator and cannot borrow another stock publication',()=>{
 const {quant:q}=scan(0);
 assert.equal(owner(q).verifiedEmpty,true);
 for(const patch of [{stockSnapshotVersion:'b'.repeat(64)},{stockSnapshotAt:at},{total:3},
   {scanCoverage:{...q.scanCoverage,invalidBatchClock:1}}]){
  assert.equal(count({...q,...patch}),null);
  assert.equal(owner({...q,...patch}).verifiedEmpty,false);
 }
});

test('FD179 the original unsliced count survives pagination, both retained readers and cold restart',async t=>{
 const {mkdtempSync,rmSync}=await import('node:fs'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
 const {createMarketResponseSnapshot}=await import('../src/core/market-response-snapshot.js');
 const {createClosingCardSnapshot}=await import('../src/core/closing-card-snapshot.js');
 const root=mkdtempSync(join(tmpdir(),'fayo-quant-publication-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const {quant:q,first,store}=scan(),atDay=day.replaceAll('-','');
 const response=()=>createMarketResponseSnapshot({file:join(root,'response.json'),clock:()=>at});
 const cards=()=>createClosingCardSnapshot({file:join(root,'cards.json'),clock:()=>at});
 const cold=()=>createV6MatchesSnapshotStore({file:join(root,'matches.json')});
 const context={sourceDay:atDay,session:{day:atDay,trading:true}};
 const rest=store.page({cursor:first.nextCursor,limit:50});
 const full=[...first.items,...rest.items];
 const activate=(items,coverage=q.scanCoverage)=>cold().publish({items,board:'all',asOf:q.asOf,totalScanned:q.totalScanned,
  evidence:{hotSectorsReady:true,scanCoverage:coverage}});
 assert.equal(q.scanCoverage.reportedHits,62);
 assert.equal(first.scanCoverage.reportedHits,62);
 assert.equal(rest.scanCoverage.reportedHits,62);
 assert.equal(activate(full).ok,true);
 assert.equal(cold().page().scanCoverage.reportedHits,62);
 assert.equal(response().remember('quant','all',q,{day:atDay}),true);
 assert.equal(cards().remember('quant:all',q,context),true);
 const page=response().read('quant','all',{max:8});
 assert.equal(page.items.length,8);
 assert.equal(page.count,62);
 assert.equal(count(page),62);
 assert.equal(cards().read('quant:all').value.scanCoverage.reportedHits,62);
 for(const id of [0,50,63]){
  const wrong={...q,count:id};
  assert.equal(count(wrong),null);
  assert.equal(owner(wrong).count,null);
  assert.equal(activate(full,{...q.scanCoverage,reportedHits:id}).ok,false);
  assert.equal(liveMatchPageIssue({...first,scanCoverage:{...first.scanCoverage,reportedHits:id}})?.state,'invalid');
  assert.equal(cold().page().totalStocks,62);
 }
 assert.equal(activate(first.items).ok,false);
 for(const wrong of [{...q,count:50},{...q,count:63},{...q,items:[]}]){
  const fresh=createMarketResponseSnapshot({clock:()=>at});
  assert.equal(fresh.remember('quant','all',wrong,{day:atDay}),false);
  assert.equal(createClosingCardSnapshot({clock:()=>at}).remember('quant:all',wrong,context),false);
 }
});

test('reported hits are an optional original observation, never reconstructed from archived page length',()=>{
 const {quant:q}=scan(),c=q.scanCoverage;
 for(const n of [-1,101,0.5,'62',null]){
  assert.equal(quantCoverage({...c,reportedHits:n},100,true),null);
  assert.equal(quantCoverage(c,100,true,n),null);
 }
 const {reportedHits,...archived}=c;
 assert.equal(quantCoverage(archived,100,true).reportedHits,undefined);
 assert.equal(count({...q,scanCoverage:archived}),62);
 const {quant:partial}=scan(0,3);
 assert.equal(partial.scanCoverage.reportedHits,0);
 assert.equal(partial.scanCoverage.zeroHitsVerified,false);
 assert.equal(count(partial),null);
});
