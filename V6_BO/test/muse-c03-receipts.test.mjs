import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createV6MatchesSnapshotStore } from '../src/core/v6-matches-snapshot.js';
import { quantUniverse } from '../src/core/candidate-scan-coverage.js';
import { page,display } from '../src/server/close-scan-runtime.js';
import { projectMarketCardQuotes } from '../src/core/dashboard-view.js';
import { POOLS,closedPoolArchiveState,emptyPoolOutcome,reviewDate,rowsFrom,poolReportedCount,poolMatchFirst,poolMatchAppend,poolMatchUrl,independentCardQuote,independentCardBaseQuote,shortlineScope } from '../public/nova/market.js';
import { projectCardPrices } from '../public/nova/market-evidence.js';

const day='2026-11-16',now=Date.parse(day+'T14:00:01+08:00'),version='a'.repeat(64);
const rows=Array.from({length:51},(_,i)=>({code:String(600000+i),price:12,pct:1,
 quoteAt:now-800,receivedAt:now-500,quoteSource:'tencent',tradeDate:day,priceBasis:'unadjusted',hit:[{id:2,text:'缩量上涨'}]}));

test('C03 pins six-rule pages to the published scope and renews first-page evidence',()=>{
 const store=createV6MatchesSnapshotStore(),{counts}=quantUniverse([],now);
 Object.assign(counts,{receivedRows:51,evaluated:51,stockSnapshotAt:now,stockSnapshotVersion:version});
 assert.ok(store.publish({items:rows,asOf:now,totalScanned:51,board:'all',evidence:{hotSectorsReady:true,scanCoverage:counts}}).ok);
 const first=poolMatchFirst({},store.page({limit:50})),url=new URL(poolMatchUrl({},first),'http://localhost');
 assert.equal(first.completeForScope,true);
 const second=store.page({limit:Number(url.searchParams.get('limit')),cursor:url.searchParams.get('cursor')});
 const all=poolMatchAppend({},first,second);
 assert.equal(all.items.length,51);
 assert.equal(poolMatchFirst({},first,all).items.length,51);
 assert.throws(()=>poolMatchAppend({},first,{...second,items:[first.items[0]]}));
 assert.throws(()=>poolMatchFirst({},{...first,scanCoverage:{...first.scanCoverage,missingSector:1}}));
 assert.throws(()=>poolMatchFirst({},first,{...all,items:[{...all.items[0],price:15},...all.items.slice(1)]}));
});

test('C03 only uses same-session market-bound close pages if no retained list exists',()=>{
 const at=Date.parse(day+'T15:15:00+08:00');
 const market={day,source:'腾讯收盘行情 · 新浪名册',quoteAt:at,knownAt:at,observed:51,total:52,adv:50,dec:1,flat:0};
 const breadth={...market,kind:'local-close-breadth',canTrade:false,canNotify:false};
 const items=rows.map(r=>({...r,quoteAt:at,receivedAt:at,quoteRecordId:version,rawScore:20,score:50,unknown:[5],indicators:[],
  basis:{avail:84},historyReceivedAt:at,historyThrough:day,historicalOnly:true,canTrade:false,canNotify:false,liveCertified:false,decisionUsable:false}));
 const scan={items,candidates:items,day,market,knownAt:at,snapshotId:'a'.repeat(24),totalSignals:51,ruleCoverage:Array.from({length:6},(_,i)=>({
  id:i+1,hits:i===1?51:0,unknown:i===4?51:0,misses:i===1||i===4?0:51})), counts:{observed:51,roster:52,unobserved:1,
  evaluated:51,scored:51,prescreened:51,matched:51,outsideBoard:0,excludedByPolicy:0,invalidHistory:0,missingHistory:0,missingCapital:0}};
 const empty={ok:false,status:'not-ready',scope:'quant-picks-six-rules'};
 const state={marketClock:{trading:false},closeSession:{day,archiveOnlyRead:true,cards:{matches:empty}},localCloseBreadth:breadth};
 Object.assign(state,display(state,breadth,scan));
 const first=poolMatchFirst(state,empty),url=new URL(poolMatchUrl(state,first),'http://localhost');
 assert.equal(first.completeForScope,false);
 assert.equal(url.searchParams.get('scope'),'close');
 const second=page(scan,'matches',50,url.searchParams.get('cursor'));
 assert.equal(poolMatchAppend(state,first,second).items.length,51);
 assert.throws(()=>poolMatchFirst(state,{...empty,status:'error'}));
 assert.throws(()=>poolMatchFirst({...state,marketClock:{trading:true}},empty));
 assert.throws(()=>poolMatchAppend({...state,localCloseBreadth:{...breadth,flat:1}},first,second));
});

test('C03 projects independent read-only observations without reviving conflicting or closed prices',()=>{
 const src=readFileSync(new URL('../public/nova/muse-live.js',import.meta.url),'utf8');
 const state={marketClock:{trading:true,day}};
 const scope={state,independentCardQuote,projectCardPrices,independentCardBaseQuote,num:String,stamp:String,text:String,Date:{now:()=>now}};
 vm.runInNewContext(src.slice(src.indexOf('function poolQuoteEvidence('),src.indexOf('function poolReadout(')),scope);
 const original={code:rows[0].code,price:10,pct:1,quoteAt:now-60000,priceBasis:'qfq',quoteSource:'tencent',poolDay:day};
 const payload={items:[original],status:'ready',count:1};
 const projected=projectMarketCardQuotes('quant',payload,{stocksAt:now-50,stocksVersion:version,stocks:[{...rows[0],canTrade:true,canNotify:true}]},now);
 const row=projected.items[0],quote=row.currentCardObservation.quote;
 assert.match(scope.poolQuoteEvidence(row),/独立报价.*12.*tencent/);
 assert.equal(row.price,10);
 for(const at of [quote.quoteAt,quote.quoteAt+1]){
  const conflict={...row,quoteAt:at,priceBasis:'unadjusted'};
  assert.doesNotMatch(scope.poolQuoteEvidence(conflict),/独立报价 · |基础观察 · /);
 }
 state.dashboard={observedAt:now-50,snapshotVersion:version,rows:[{code:row.code,currentQuote:{...quote,price:16}}]};
 assert.equal(independentCardQuote(state,row,now).quoteSourceConflict,true);
 assert.doesNotMatch(scope.poolQuoteEvidence(row),/独立报价 · |基础观察 · /);
 state.marketClock.trading=false;
 assert.equal(independentCardQuote(state,original,now),null);
 assert.equal(scope.poolQuoteEvidence(row),'');
});

test('C03 top-list counts cannot override unavailable, duplicate or partial rows',()=>{
 for(const key of ['intraday','wash']){
  const scope={day,state:'live'},items=rows.slice(0,2),data={items,count:3,snapshotDay:day};
  const report=patch=>poolReportedCount({...data,...patch},key,scope);
  assert.equal(report({}),3);
  for(const patch of [{count:1},{count:'3'},{count:null},{items:[]},{items:[items[0],items[0]]},
   {items:[{...items[0],tradeDate:'2026-11-17'}]},{items:[{...items[0],sourceConflict:true}]},
   {items:[],count:0,completeForScope:false},{momentumScope:{qualified:2},washCoverage:{matched:2}}])
   assert.equal(report(patch),null);
 }
});

// Replay retained HTTP response bodies. Their lack of eligible rows must
// remain explicit even when both the GET and POST requests succeeded.
test('C03 retains actual 2026-12-21 missing inputs in all eleven recorded responses',()=>{
 const src=readFileSync(new URL('../public/nova/muse-live.js',import.meta.url),'utf8');
 const scope={closedPoolArchiveState,poolReportedCount,reviewDate,shortlineScope,document:{createElement:()=>({})},state:{},
  archiveCheck(){},text:String,stamp:String,num:n=>Number.isFinite(n)?String(n):'未知',kv:JSON.stringify};
 vm.runInNewContext(src.slice(src.indexOf('function dateOf('),src.indexOf('function sameDayRows('))+
  src.slice(src.indexOf('function poolReceipt('),src.indexOf('function reviewGroupCoverage(')),scope);
 let checked=0;
 for(const [file,key,pattern] of [['momentum200','intraday',/未判定","164".*缺原生涨速","164"/],
   ['wash185','wash',/未判定","128".*板块不足","128"/],['short189','shortline',/同批绑定","否"/]]){
  const evidence=new URL('../../docs/validation/fayo-1149-'+file+'.json',import.meta.url);
  const source=JSON.parse(readFileSync(evidence,'utf8')),def=POOLS.find(p=>p[0]===key);
  for(const {data} of source.paths||source.rows){
   assert.equal(rowsFrom(data).length,0);
   const archive=closedPoolArchiveState(data);
   assert.equal(archive.day,'2026-12-21');
   assert.equal(emptyPoolOutcome(data,key,archive).state,'unjudged');
   let html;
   scope.poolReceipt(data,def,{append:detail=>html=detail.innerHTML});
   assert.match(html,pattern);
   assert.match(html,/来源声明数量","未知"/);
   checked++;
  }
 }
 assert.equal(checked,11);
});
