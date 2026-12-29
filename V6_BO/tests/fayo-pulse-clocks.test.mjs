import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {pulseBreadth,missingLocalMarket,indexDisplaySession} from '../public/nova/market-evidence.js';
import {displaySession,progressOf} from '../public/nova/market-display.mjs';

const day='2026-11-16', now=Date.parse(day+'T10:30:00+08:00');
const html=fs.readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
const start=html.indexOf('function replaceBreadth(');
const stop=html.indexOf('if(isLive()){\n  if(boot.market.status',start);
assert.ok(start>0&&stop>start);
// Run the real display and session dependencies of the clock handler too.
// A missing binding inside fetchChan's catch block would mask its reason.
function snippet(begin,end){
  const i=html.indexOf(begin),j=html.indexOf(end,i);
  assert.ok(i>=0&&j>i,begin);
  return html.slice(i,j);
}
const clockScript=new vm.Script([
  snippet('function currentIndexSession()', 'function renderCapsule()'),
  snippet('var viewQuotes,progressTimer;', 'function observationLabel('),
  snippet('function visibleQuoteTargets()', 'if(isLive()){\n  finishBootCards();'),
  html.slice(start,stop)
].join('\n'));
function screen(sentiment){
  const noop=()=>{}, chKey={fails:0,basePeriod:5};
  const ui=vm.createContext({Date:class extends Date {static now(){return now;}},
    SENTIMENT:sentiment,DASH:{segs:[]},isLive:()=>true,renderSentiment:noop,renderDashboard:noop,
    chKey,chSector:{},chMarket:{},chanRender:noop,bootView:{isConnected:true},currentStock:null,
    _mkt:{quoteAt:now-36000},breadthRead:0,breadthAccepted:0,batchFailure:()=>null,
    poolController:null,currentReceipt:undefined,scanReads:[],renderScanRows(){ui.scanReads.push(ui.currentReceipt);},
    renderStateDisclosures:noop,lastPool:null,degradeLevel:0,toast:noop,
    $:()=>({classList:{add:noop,remove:noop}}),clearTimeout,
    TianShuAPI:{indexSession:indexDisplaySession,marketDisplaySession:r=>displaySession(r,ui.Date.now()),
      marketProgress:r=>progressOf(r,ui.Date.now())},
    applyQuoteData(data){ui.SENTIMENT=data.sentiment;ui._mkt=data;}
  });
  clockScript.runInContext(ui);
  ui.refresh=async (quoteAt,next)=>{
    const data={trading:true,raw:{authenticated:true},quoteAt,partial:false,sentiment:next,dashboard:{segs:[]},acceptStocks:noop};
    ui.TianShuAPI.refresh=async()=>({data,status:'ok',receivedAt:now});
    await ui.fetchChan(chKey,true);
  };
  return ui;
}
const dist=(at,adv)=>({kind:'market-distribution-intraday',day,scope:'沪深京 A 股（含 ST）',source:'打板客盘中涨跌分布',
  adv,dec:5480-adv,flat:20,observed:5500,total:5580,upLimit:30,downLimit:20,quoteAt:at,knownAt:at+500});
const state={trading:true,marketClock:{day,trading:true},dashboard:{observedAt:now-500,mood:{
  upN:1,downN:2,flatN:0,verdict:'今天谨慎',scope:{snapAt:now-14000,sample:3,quality:{
    observed:3,decisionEligible:true,oldestQuoteAt:now-14000,newestQuoteAt:now-1000,
    excludedSymbols:0,invalidIdentityRows:0,universeSize:3,scope:'roster-bound-A-share-publication'}}}}};
const distribution=(age,adv)=>pulseBreadth({trading:true,marketDistribution:dist(now-age,adv)},null,now);

test('C01 a verified local gap allows one timely boundary read without treating the index as received',async()=>{
 for(const time of ['11:30','13:00','15:00'])for(const seconds of [1,8,45]){
  const until=Date.parse(day+'T'+time+':00+08:00'),at=until-seconds*1000,trading=time!=='13:00';
  const receipt={authenticated:true,sessionRole:'edit',snapshotSchemaVersion:1,now:at-100,
   marketClock:{day,openDay:true,trading,nextOpenAt:trading?null:until},trading,stocksAt:0,
   localMarket:{syncEnabled:false,reviewConfigured:false}};
  const gap=missingLocalMarket(receipt,at);
  assert.equal(gap.until,until);
  const ui=screen(null);ui.Date=class extends Date{static now(){return at}};
  ui._mkt={quoteAt:0};ui.lastTick=at;ui.degradeLevel=1;
  let reads=0;
  const reply=async(change={},message=gap.detail)=>{
   ui.TianShuAPI.refresh=async()=>{reads++;return {status:'error',error:{code:'SHAPE_TODO',message},
    stateReceipt:{...receipt,marketGap:gap,...change}}};
   await ui.fetchChan(ui.chKey);
   assert.equal(ui.chKey.lastOk,undefined);assert.equal(ui._mkt.quoteAt,0);
  };
  await reply();
  assert.equal(reads,1);
  assert.equal(ui.chKey.left,Math.min(30,Math.max(5,seconds)));
  assert.equal(ui.chKey.fails,1);
  assert.equal(ui.currentReceipt.marketClock.trading,trading);
  // A transport failure with an earlier good clock cannot reuse that clock.
  ui.TianShuAPI.refresh=async()=>{throw Error('offline')};
  await ui.fetchChan(ui.chKey);assert.equal(ui.chKey.left,30);
  for(const change of [{authenticated:false},{sessionRole:'view'},{snapshotSchemaVersion:2},
   {marketClock:{...receipt.marketClock,openDay:false}},{marketGap:{...gap,until:at}},
   {marketGap:{...gap,from:at+1}},{now:at+1}]){
   await reply(change);assert.equal(ui.chKey.left,30);
  }
  await reply({},'permission denied');assert.equal(ui.chKey.left,30);
  ui._mkt.quoteAt=at-1000;
  ui.TianShuAPI.refresh=async()=>({status:'error',error:{code:'SHAPE_TODO',message:gap.detail},
   stateReceipt:{...receipt,marketGap:gap}});
  await ui.fetchChan(ui.chKey);assert.equal(ui.chKey.left,30);
 }
});

test('C01 a partial market page keeps its own clock and clears on revocation without a successful index read',async()=>{
  const ui=screen(null),progress={},original=ui.$;
  const view=[];
  ui.$=s=>s==='#marketProgress'?progress:original(s);
  ui.viewQuotes={clear:()=>view.push('clear'),request:force=>view.push(force)};
  ui.timeText=t=>new Date(t+28800000).toISOString().slice(0,19);
  const expiry=[];
  ui.setTimeout=(_,ms)=>{expiry.push(ms);return 1};
  const receipt={now,authenticated:true,sessionRole:'edit',marketClock:{day,trading:true,openDay:true},
    marketPreview:{day,status:'collecting',observed:22,expected:5584,revision:2,completeForScope:false,
      startedAt:now-5000,receivedAt:now-1000,publishedAt:now-400,canTrade:false,canNotify:false,verifiedLive:false}};
  const run=async stateReceipt=>{
    ui.TianShuAPI.refresh=async()=>({status:'error',stateReceipt,error:{message:'指数未就绪'}});
    await ui.fetchChan(ui.chKey);
    assert.equal(ui.chKey.lastOk,undefined);
    assert.equal(ui._mkt.quoteAt,now-36000);
  };
  await run(receipt);
  assert.equal(ui.chKey.left,5);
  assert.equal(progress.hidden,false);
  assert.equal(progress.textContent,'分批接收 22 / 5584 只 · 10:29:59 收到 · 非入选数');
  assert.deepEqual(expiry,[595001]);
  assert.deepEqual(view,[true]);
  await run({...receipt,authenticated:false});
  assert.equal(ui.chKey.left,30);
  assert.equal(progress.hidden,true);
  assert.equal(progress.textContent,'');
  assert.deepEqual(view,[true,'clear',true]);
});

test('C02 advances the accepted distribution on stale and rolled-back indices without advancing the quote clock',async()=>{
  const ui=screen(distribution(70000,1100));
  await ui.refresh(now-36000,distribution(4000,3300));
  assert.equal(ui.SENTIMENT.pct,60);
  assert.equal(ui.chKey.fails,1);
  assert.equal(ui.scanReads.length,1);
  assert.equal(ui.scanReads[0],ui.currentReceipt);
  assert.equal(ui.chKey.lastOk,undefined);
  await ui.refresh(now-2000,distribution(7000,2200));
  assert.equal(ui.SENTIMENT.pct,60);
  assert.equal(ui._mkt.quoteAt,now-2000);
  await ui.refresh(now-3000,distribution(1000,4400));
  assert.equal(ui.SENTIMENT.pct,80);
  assert.equal(ui._mkt.quoteAt,now-2000);
  await ui.refresh(now-3000,null);
  assert.equal(ui.SENTIMENT,null);
  assert.equal(ui.scanReads.length,4);
  const scanOnly={authenticated:true,dailyPoolRuns:{steadyUp:"computing"}};
  ui.TianShuAPI.refresh=async()=>({status:'error',stateReceipt:scanOnly});
  await ui.fetchChan(ui.chKey,true);
  assert.equal(ui.scanReads[4],scanOnly);
  ui.TianShuAPI.refresh=async()=>({status:'error'});
  await ui.fetchChan(ui.chKey,true);
  assert.equal(ui.scanReads.length,6);
  assert.equal(ui.scanReads[5],undefined);
  assert.equal(ui._mkt.quoteAt,now-2000);
});

test('C02 drops a local sample on rollback ahead of the last constituent or the recorded snapshot',()=>{
  for(const t of [now-2000,now-501]){
    const ui=screen(pulseBreadth(state,null,now));
    assert.equal(ui.SENTIMENT.pct,33);
    ui.expireBreadth(t);
    assert.equal(ui.SENTIMENT,null);
    assert.equal(pulseBreadth(state,null,t),null);
  }
  assert.equal(pulseBreadth(state,null,now-500).pct,33);
});

test('C02 retains a separate distribution when only the local risk clock is invalid',()=>{
  const read=()=>screen(pulseBreadth({...state,marketDistribution:dist(now-3000,3300)},null,now));
  for(const t of [now-2000,now-501,now+1001]){
    const ui=read();
    assert.equal(ui.SENTIMENT.separateRisk.label,'今天谨慎');
    ui.expireBreadth(t);
    assert.equal(ui.SENTIMENT.pct,60);
    assert.equal(ui.SENTIMENT.risk,'未判定');
    assert.equal(ui.SENTIMENT.separateRisk,null);
  }
  const ui=read();
  ui.expireBreadth(now+1000);
  assert.equal(ui.SENTIMENT.separateRisk.label,'今天谨慎');
  ui.expireBreadth(now-2501);
  assert.equal(ui.SENTIMENT,null);
});
