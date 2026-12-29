'use strict';
// Offline controls. Run the original cache writer and both clients' dashboard
// projection. Fixed clocks isolate the individual quote TTL from base rotation.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const vm=require('node:vm'),fs=require('node:fs');
const server=require.resolve('../server.js'),source=fs.readFileSync(server,'utf8');
const {dashboardView,projectMarketCardQuotes}=require('../src/core/dashboard-view');
const {quoteRecordId}=require('../src/core/quote-observation-view');
const day='2026-12-28',now=Date.parse(day+'T10:03:00+08:00'),code='600000';
const publication=now-120000,version='a'.repeat(64);
const quote={code,name:'浦发银行',tradeDate:day,price:10.2,preClose:10,pct:2,volume:150,volumeUnit:'lots',
  amount:153000,amountUnit:'CNY',amountMethod:'reported',turnover:1.3,quoteSource:'tencent',
  priceBasis:'unadjusted',quoteAt:now-1000,receivedAt:now-100,canTrade:true,canNotify:true};
const base={...quote,price:10.1,pct:1,volume:100,amount:101000,turnover:1.1,quoteAt:publication-1000,receivedAt:publication};
function setup(row=base,publishedAt=publication){
 const S={stocks:[row],stocksAt:publishedAt,stocksVersion:version,candidatePool:[{...row,focused:true}],lastPx:new Map()};
 const ctx={S,require:require('node:module').createRequire(server),Date:class extends Date{static now(){return now;}},
   measureSession:d=>d===day};
 const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
 ctx.previousResearchDay=()=>day;ctx.marketDisplaySession=()=>({day,openDay:true,...ctx.market});
 ctx.buildDashboardState=ctx.buildMobileDigest=()=>({dashboard:{...dashboardView(S,null,ctx.Date.now(),{measureSession:ctx.measureSession}),...ctx.market}});
 ctx.marketCardState=(_kind,value)=>{ctx.stored=value.dashboard;return value;};
 vm.runInNewContext(section('function ingestPx(rows)','function paperPrices()')+'\n'+
  section('function sharedMarketRead(kind,edit)',"  if(kind==='mobile')state.idxDisc=")+'return state;}',ctx);
 let clock=now;ctx.Date.now=()=>clock;
 const read=(at=now,market={trading:true},edit=true)=>{
  clock=at;ctx.market=market;
  const out=ctx.sharedMarketRead('state',edit).dashboard.rows[0];
  assert.equal(ctx.stored.rows[0].currentQuote?.focus,undefined,'C03 overlay outside shared archive');
  return out;
 };
 return {S,ingest:(...rows)=>ctx.ingestPx(rows),read};
}
test('C03 reads the latest same-stock focus tick without replacing the original candidate, broad publication or research batch',()=>{
 const {S,ingest,read}=setup();
 const input={...quote};
 ingest(input,{...quote,code:'000001'}); input.price=11;input.volume=200;input.pct=10;
 const result=read(),current=result.currentQuote;
 console.log('offline C03 projection',JSON.stringify({publishedAt:S.stocksAt,cacheAt:S.lastPx.get(code)?.quoteAt,
  selectedPrice:result.price,basePrice:result.baseQuote?.price,currentPrice:current?.price??null,currentAt:current?.quoteAt??null}));
 assert.equal(current?.price,quote.price);assert.equal(current.quoteAt,quote.quoteAt);
 assert.equal(current.receivedAt,quote.receivedAt);assert.equal(current.publishedAt,now);
 assert.equal(current.quoteRecordId,quoteRecordId(quote));assert.equal(current.pct,quote.pct);
 assert.equal(current.volumeShares,15000);assert.equal(current.amountYuan,quote.amount);assert.equal(current.turnover,quote.turnover);
 assert.equal(current.canTrade,false);assert.equal(current.canNotify,false);assert.equal(current.verifiedLive,false);
 assert.equal(result.price,base.price);assert.equal(result.volume,base.volume);assert.equal(result.quoteAt,base.quoteAt);
 assert.equal(result.baseQuote.price,base.price);assert.equal(result.baseQuote.publishedAt,publication);
 assert.equal(S.stocksAt,publication);assert.equal(S.stocksVersion,version);assert.deepEqual(S.stocks,[base]);
 const research=projectMarketCardQuotes('quant',{items:[{code}]},S,now);
 assert.equal(research.items[0].currentCardObservation.quote,null);
});
test('C03 expiry is from original quote time and only active owner, same trading day, exact wire and current session qualify',()=>{
 for(const change of [
  tick=>{tick.p=9},tick=>{tick.wireQuote.code='000001'},tick=>{tick.wireQuote.price=9},
  tick=>{tick.wireQuote.quoteAt++},tick=>{tick.wireQuote.receivedAt++},tick=>{tick.wireQuote.quoteSource='eastmoney'},
  tick=>{tick.wireQuote.tradeDate='2026-12-25'},tick=>{tick.wireQuote.quoteMissingReason='stale'},
  tick=>{tick.wireQuote.feedStatus='withdrawn'},tick=>{tick.incompleteWire=true},tick=>{tick.priceConflict=true},
  tick=>{tick.t++},tick=>{tick.wireQuote.currentPrice=9},tick=>{tick.wireQuote.symbol='000001'}]){
  const {S,read,ingest}=setup();ingest(quote);change(S.lastPx.get(code));
  assert.equal(read().currentQuote,null,String(change));
 }
 for(const change of [
  S=>{S.stocksVersion='missing'},S=>{S.stocks=[]},S=>{S.candidatePool[0].currentSourceConfirmed=false},
  S=>{S.candidatePool[0].symbol='000001'},S=>{S.candidatePool[0].quoteAt=now+1},
  S=>{S.candidatePool[0].quoteAt-=86400000},S=>{S.stocks[0]={...base,quoteAt:base.quoteAt-86400000}}]){
  const {S,read,ingest}=setup();ingest(quote);change(S);assert.equal(read().currentQuote,null,String(change));
 }
 const {ingest,read}=setup();ingest(quote);
 assert.equal(read(quote.quoteAt+15000).currentQuote?.quoteAt,quote.quoteAt);
 assert.equal(read(quote.quoteAt+15001).currentQuote,null);
 for(const market of [{trading:false},{trading:true,marketFrozen:true},{trading:true,isSnapshot:true},{trading:true,snapshotRetained:true}])
  assert.equal(read(now,market).currentQuote,null);
 assert.equal(read(now,{trading:true},false).currentQuote,null);
});
test('C03 newer conflict or withdrawal vetoes even a fresh older base and only a strictly newer original restores it',()=>{
 const earlier={...base,quoteAt:now-11000,receivedAt:now-10000};
 for(const change of [{status:'delayed'},{feedStatus:'withdrawn'},{sourceConflict:true},{symbol:'000001'}]){
  const {S,ingest,read}=setup(earlier,earlier.receivedAt);
  ingest(quote);Object.assign(S.lastPx.get(code).wireQuote,change);
  assert.equal(read().currentQuote,null);
 }
 for(const correction of [{price:10.21},{feedStatus:'withdrawn',canTrade:false}]){
  const {ingest,read}=setup(earlier,earlier.receivedAt);
  ingest(quote);ingest({...quote,...correction});
  const row=read();assert.equal(row.currentQuote,null);assert.equal(row.quoteReview?.status,'conflict');
  assert.equal(row.quoteReview.quoteAt,quote.quoteAt);
  ingest(quote);assert.equal(read().currentQuote,null);
  ingest({...quote,quoteAt:now-60,receivedAt:now-50});assert.equal(read().currentQuote?.quoteAt,now-60);
 }
});
test('C03 never borrows missing fields, changes paper authority for malformed optional fields or rolls a newer quote back',()=>{
 const {S,ingest,read}=setup();ingest({...quote,pct:{},amount:Infinity,turnover:[1]});
 const tick=S.lastPx.get(code);
 assert.equal(tick.incompleteWire,false);assert.equal(tick.wireQuote.canTrade,true);
 const current=read().currentQuote;
 assert.equal(current?.price,quote.price);assert.equal(current.pct,null);
 assert.equal(current.amountYuan,null);assert.equal(current.turnover,null);
 ingest({...quote,quoteAt:now-5000,price:11,pct:10,receivedAt:now-1});
 assert.equal(read().currentQuote.price,quote.price);
});

test('a failed index cannot freeze C03, bypass a withdrawal or accept a rejected batch; no second read',async()=>{
 const html=fs.readFileSync(require.resolve('../public/nova/tianshu.html'),'utf8');
 const text=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
 const noop=()=>{},chKey={basePeriod:5,period:5,layer:'focus',fails:0};
 const desk={observedAt:publication,snapshotVersion:version,rows:[base]};
 const initial={authenticated:true,sessionRole:'edit',dashboard:desk,marketClock:{trading:true,day}};
 const indexAt=now-40000,market={raw:initial,trading:true,home:[0],tradeDate:day,quoteAt:indexAt};
 const {displaySession,progressOf}=await import('../public/nova/market-display.mjs');
 const c=vm.createContext({Date:class extends Date{static now(){return now;}},clearTimeout,
   API:{marketDisplaySession:r=>displaySession(r,now),marketProgress:r=>progressOf(r,now)},LIVE_STOCKS:[],LIVE_BY_CODE:{},
   LIVE_STATUS:{},LIVE_FRESH:{},marketEvidence:await import('../public/nova/market-evidence.js'),
   nativeMarket:{...await import('../public/nova/market.js')},capSummary:null,bootView:{isConnected:true},isLive:()=>true,
   chKey,chMarket:{},chSector:{},breadthRead:0,breadthAccepted:0,currentReceipt:initial,currentStock:null,SENTIMENT:null,
   _mkt:market,poolController:null,lastPool:null,degradeLevel:0,renderScanRows:noop,renderStateDisclosures:noop,
   chanRender:noop,toast:noop,renderHomeStocks:noop,renderDashboard:noop,renderSentiment:noop,
   $:()=>({classList:{add:noop,remove:noop}})});
 const native=fs.readFileSync(require.resolve('../public/nova/market.js'),'utf8');
 vm.runInContext(native.slice(native.indexOf('function quarantineDisplayQuote('),native.indexOf('export function conflictLines('))+
    ';nativeMarket.quarantineDisplayQuote=quarantineDisplayQuote;'+text('  function num(v){','  function liveStockArrays(')+
    (html.includes('  API.acceptFocusPrices=')?text('  API.acceptFocusPrices=','  API.focusClock='):'')+
    text('  API.focusClock=','  API.poolObservation=')+text('function publishedBatch(state){','var _mkt = bootData(')+
    text('function currentIndexSession()', 'function renderCapsule()')+
    text('var viewQuotes,progressTimer;', 'function observationLabel(')+
    text('function visibleQuoteTargets()', 'if(isLive()){\n  finishBootCards();')+
    text('function replaceBreadth(','if(isLive()){\n  if(boot.market.status'),c);
 c.TianShuAPI=c.API;c.regStock(base,'机会池重点股');
 const card=c.LIVE_STOCKS[0],q={...quote,quoteStatus:'recent-unverified',quoteRecordId:quoteRecordId(quote),publishedAt:now,
   volumeShares:15000,amountYuan:quote.amount,volRatio:1.4,
   canTrade:false,canNotify:false,verifiedLive:false,quoteUse:'display-only',focus:true};
 let reads=0;
 async function refresh(row,changes={},failed=false){
  c.API.refresh=async layer=>{
   assert.equal(layer,'focus');reads++;
   const receipt={...initial,dashboard:{...desk,rows:[row]},...changes};
   return failed?{status:'error',stateReceipt:receipt}:
    {status:'ok',data:{raw:receipt,trading:true,quoteAt:indexAt,partial:false,dashboard:{segs:[]},sentiment:null}};
  };
  await c.fetchChan(chKey,false);
 }
 await refresh({...base,currentQuote:q});
 console.log('offline C03 index separation',JSON.stringify({reads,index:market.quoteAt,price:card.price,quoteAt:card.quoteAt,
   fails:chKey.fails,retrySeconds:chKey.period,indexAccepted:!!chKey.lastOk}));
 assert.equal(reads,1);assert.equal(card.price,quote.price);assert.equal(card.pct,quote.pct);
 assert.equal(c.API.focusClock(card,market,now),quote.quoteAt);
 assert.equal(card.volume,15000);assert.equal(card.volumeUnit,'股');assert.equal(card.amount,quote.amount);
 assert.equal(card.vol,'1.4');assert.equal(card.turnover,quote.turnover);
 assert.equal(card.raw.volume,base.volume);assert.equal(card.canTrade,false);assert.equal(card.canNotify,false);
 assert.equal(chKey.fails,1);assert.equal(chKey.period,5);assert.equal(chKey.lastOk,undefined);
 assert.equal(c._mkt.quoteAt,indexAt);assert.equal(c._mkt.raw,initial);
 const veto={...base,quoteReview:{status:'conflict',code,quoteAt:q.quoteAt}};
 for(const change of [{authenticated:false},{sessionRole:'view'},{marketFrozen:true},{isSnapshot:true},
   {marketClock:{trading:true,day:'2026-12-25'}},{dashboard:{...desk,snapshotVersion:'b'.repeat(64),rows:[veto]}}]){
  await refresh(veto,change);assert.equal(card.price,quote.price);assert.equal(chKey.lastOk,undefined);
 }
 await refresh(veto,{},true);assert.equal(card.price,null);assert.equal(card.quoteConflict,true);
 for(const field of ['amount','vol','volume','turnover','pct'])assert.equal(card[field],null,
  'a quarantined current price cannot retain the last amount or quantity: '+field);
 assert.equal(card.raw.volume,base.volume,'the original selection is still independently available');
 await refresh({...base,currentQuote:q});assert.equal(card.price,null);
 const newer={...q,quoteAt:now-50,receivedAt:now-20,volumeShares:null,volRatio:null,amountYuan:null,
  pct:null,turnover:null};
 newer.quoteRecordId=quoteRecordId(newer);
 await refresh({...base,currentQuote:newer});assert.equal(card.price,quote.price);
 assert.equal(c.API.focusClock(card,market,now),now-50);
 for(const field of ['amount','vol','volume','turnover','pct'])assert.equal(card[field],null,field);
 c.API.refresh=async()=>({status:'error'});await c.fetchChan(chKey,false);
 assert.ok(chKey.period>chKey.basePeriod,'unavailable transport retains the original backoff');
});
test('C03 cold start can show an authenticated selection without promoting missing indices or imposing 15 seconds on a base quote',async()=>{
 const html=fs.readFileSync(require.resolve('../public/nova/tianshu.html'),'utf8');
 const read=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
 const ctx=vm.createContext({API:{},marketEvidence:await import('../public/nova/market-evidence.js'),
   nativeMarket:await import('../public/nova/market.js'),Date:class extends Date{static now(){return now;}},
   LIVE_BY_CODE:{},LIVE_STOCKS:[],LIVE_STATUS:{},LIVE_FRESH:{},capSummary:null});
 vm.runInContext(read('  function num(v){','  function liveStockArrays(')+
   read('  API.acceptFocusPrices=','  API.focusClock='),ctx);
 const p=setup();p.ingest(quote);
 const r=p.read(),dashboard={rows:[r],observedAt:publication,snapshotVersion:version,trading:true};
 const state={authenticated:true,sessionRole:'edit',marketClock:{trading:true,day},dashboard};
 for(const opt of [{authenticated:false},{sessionRole:'view'},{isSnapshot:true},{marketFrozen:true},
  {marketClock:{trading:false,day}},{dashboard:{...dashboard,observedAt:now+1}},
  {dashboard:{...dashboard,rows:[r,r]}},{dashboard:{...dashboard,rows:[{...r,tradeDate:'2026-12-25'}]}}]){
   assert.equal(ctx.API.focusHome({...state,...opt},now),null);
 }
 assert.equal(ctx.LIVE_STOCKS.length,0);
 const cold={};
 assert.equal(ctx.API.acceptFocusPrices({ ...state,sessionRole:'view'},cold,now),null);
 assert.equal(cold.home,undefined);
 const noTick={...state,dashboard:{...dashboard,rows:[{...r,currentQuote:null}]}};
 assert.equal(ctx.API.focusHome(noTick,base.quoteAt+600001),null);
 const broad=ctx.API.focusHome(noTick,now);
 assert.equal(broad.partial,true);
 assert.equal(broad.quoteAt,undefined);
 assert.equal(ctx.LIVE_STOCKS[broad.home[0]].price,base.price);
 const changed=ctx.API.acceptFocusPrices(state,cold,now);
 assert.equal(changed?.size,1);
 assert.equal(cold.quoteAt,undefined);assert.equal(cold.partial,true);
 const result=ctx.API.focusHome(state,now);
 assert.equal(result.partial,true);assert.equal(result.quoteAt,undefined);
 assert.equal(result.home.length,1);
 const card=ctx.LIVE_STOCKS[result.home[0]];
 assert.equal(card.price,quote.price);assert.equal(card.canTrade,false);
 assert.equal(card.canNotify,false);assert.equal(state.dashboard.rows[0].price,base.price);
});

test('C03 follows the owner selection across a frozen start, changed or empty scans and same-batch recovery without accepting the index',async()=>{
 const html=fs.readFileSync(require.resolve('../public/nova/tianshu.html'),'utf8');
 const read=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
 const ctx=vm.createContext({API:{},marketEvidence:await import('../public/nova/market-evidence.js'),
   nativeMarket:await import('../public/nova/market.js'),Date:class extends Date{static now(){return now;}},
   LIVE_BY_CODE:{},LIVE_STOCKS:[],LIVE_STATUS:{},LIVE_FRESH:{},capSummary:null});
 vm.runInContext(read('  function num(v){','  function liveStockArrays(')+
   read('  API.acceptFocusPrices=','  API.poolObservation='),ctx);
 const receipt=(rows,at=publication,id=version)=>({authenticated:true,sessionRole:'edit',marketClock:{trading:true,day},
  dashboard:{observedAt:at,snapshotVersion:id,rows,counts:{candidates:rows.length,focused:rows.length}}});
 const stale={...receipt([],publication-86400000),marketFrozen:true,snapshotRetained:true};
 const market={raw:stale,marketFrozen:true,home:[],tradeDate:day,trading:true,quoteAt:now-40000};
 const refresh=r=>ctx.API.acceptFocusPrices(r,market,now);
 const visible=()=>Array.from(market.home,i=>ctx.LIVE_STOCKS[i].code);
 const a=setup();a.ingest(quote);
 const first=receipt([a.read()]);
 for(const bad of [{sessionRole:'view'},{authenticated:false},{marketFrozen:true},{snapshotRetained:true}])
  assert.equal(refresh({...first,...bad}),null);
 assert.deepEqual(visible(),[]);
 refresh(first);assert.deepEqual(visible(),[code]);
 assert.equal(ctx.API.focusClock(ctx.LIVE_STOCKS[market.home[0]],market,now),quote.quoteAt);
 const at=publication+1000,id='b'.repeat(64);
 const b=setup({...base,code:'600001',quoteAt:at-1000,receivedAt:at},at);
 const second=receipt([b.read()],at,id);
 refresh(second);assert.deepEqual(visible(),['600001']);
 assert.equal(ctx.API.focusClock(ctx.LIVE_STOCKS[market.home[0]],market,now),null);
 refresh(first);assert.deepEqual(visible(),['600001']);
 refresh(receipt([],at,'c'.repeat(64)));assert.deepEqual(visible(),['600001']);
 refresh(receipt([],at,id));assert.deepEqual(visible(),[]);
 assert.equal(market.focusCounts.focused,undefined);
 refresh(second);assert.deepEqual(visible(),['600001']);
 refresh({...second,marketFrozen:true,snapshotRetained:true});assert.deepEqual(visible(),[]);
 assert.equal(market.focusCounts.focused,undefined);
 refresh(second);assert.deepEqual(visible(),['600001']);
 assert.equal(market.raw,stale);assert.equal(market.quoteAt,now-40000);assert.equal(market.marketFrozen,true);
 const tomorrow=now+86400000,carried={...second,marketClock:{day:'2026-12-29',trading:true}};
 for(const bad of [carried,{...carried,marketFrozen:true,sessionRole:'view'},
  {...carried,marketFrozen:true,dashboard:{...second.dashboard,snapshotVersion:'f'.repeat(64)}}]){
  assert.equal(ctx.API.acceptFocusPrices(bad,market,tomorrow),null);
  assert.deepEqual(visible(),['600001']);
 }
 ctx.API.acceptFocusPrices({...carried,marketFrozen:true,snapshotRetained:true},market,tomorrow);
 assert.deepEqual(visible(),[]);
 assert.equal(market.focusCounts.focused,undefined);
 assert.equal(market.quoteAt,now-40000);
});
