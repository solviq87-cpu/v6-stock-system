'use strict';
// Offline projection controls only. Original C03 clock fixture, one explicit prior selection marker.
// Backend receipt -> dashboard -> original Phoenix opportunities and refresh. No external feed or writes.
if(!process.env.TMPDIR||require('node:os').networkInterfaces().eth0)throw Error('run in the isolated network namespace');

const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createMarketDisplaySnapshot}=require('../src/core/market-display-snapshot'),{dashboardView}=require('../src/core/dashboard-view');
const {scanCoverage,reconcileScanCoverage,buildScanEvidence}=require('../src/core/candidate-scan-coverage');
const text=fs.readFileSync(path.join(__dirname,'phoenix-focus-dashboard.test.js'),'utf8');
const {base,quote,version,day,now,code,publication}=Function(text.slice(text.indexOf('const day='),text.indexOf('function setup('))+';return {base,quote,version,day,now,code,publication}')();
Date.now=()=>now;
const store=createMarketDisplaySnapshot({file:path.join(fs.mkdtempSync(path.join(process.env.TMPDIR,'snap-')),'snapshot.json'),clock:()=>Date.now()});
const session={trading:true,openDay:true};
async function main(){
 const native=await import('../public/nova/market.js');
 const stages=new Map(),coverage=scanCoverage({universe:[base],prescreened:[code],scored:[base]},stages);
 reconcileScanCoverage(coverage,stages,{published:[base]});
 const evidence=buildScanEvidence({coverage,prescreened:1,published:1,day});
 const oldReceipt={day,receivedAt:publication,snapshotVersion:version,finishedAt:publication+500,observed:1,prescreened:1,scored:1,published:1,scanEvidence:evidence};
 const older={...base,focused:true,paths:['待算撤下控制标记'],score:81};
 const old={stocks:[base],stocksAt:publication,stocksVersion:version,candidatePool:[older],candidateScanReceipt:oldReceipt,lastPx:new Map()};
 const current={...old,stocks:[quote],stocksAt:now-100,stocksVersion:'b'.repeat(64)};
 const vm=require('node:vm'),html=fs.readFileSync(path.join(__dirname,'../public/nova/tianshu.html'),'utf8');
 const sec=(a,b)=>{const start=html.indexOf(a),end=html.indexOf(b,start);assert(start>0&&end>start);return html.slice(start,end)};
 const ui=vm.createContext({Date,API:{},CFG:{mode:'live'},marketEvidence:await import('../public/nova/market-evidence.js'),nativeMarket:native,
  LIVE_BY_CODE:{},LIVE_STOCKS:[],LIVE_STATUS:{},LIVE_FRESH:{},capSummary:null,curPool:0,POOLS:[{id:'ranked'},{id:'focused'}]});
 vm.runInContext(sec('  function nowISO()','  function delay(')+sec('  var STATE_POOLS=','  // Only the UI knows')+
   sec('  function poolOutcome(','  function fmtNum(')+'var TianShuAPI={'+sec('    statePoolRevision:function','    focusFacts:function')+
   sec('    opportunities: function(poolId,','        var id=POOL_ROUTES[poolId]')+'}}};'+sec('function poolGeneration(state){','// Keep re-computation'),ui);
 const states=[];
 const completed={...current,candidateScanReceipt:{...oldReceipt,receivedAt:current.stocksAt,snapshotVersion:current.stocksVersion,finishedAt:now-10}};
 for(const [phase,input] of [['prior',old],['pending',current],['completed',completed]]){
  const selected=store.select(input,session);
  const dash=dashboardView(selected.state,null,now);
  const state={...selected.meta,authenticated:true,sessionRole:'edit',marketClock:{trading:true,day},dashboard:dash};
  states.push(state);
  const row=dash.rows[0],presentation={};
  for(const id of ['ranked','focused']){
   ui.curPool=id==='ranked'?0:1;
   const env=await ui.TianShuAPI.opportunities(id,state);
   const p=env.data?.pool;
   presentation[id]={status:env.status,count:p?.count,stale:p?.stale,fresh:p?.fresh,note:p?.note,
    rows:p?.idx.map(i=>({code:env.data.stocks[i].code,quoteAt:env.data.stocks[i].quoteAt})),
    wouldRedraw:ui.poolGeneration(states[0])!==ui.poolGeneration(state)};
  }
  const home=native.homeCommandReadout(state,{role:'edit'}).focused;
  const focus=native.poolStateResult(native.POOLS.find(r=>r[0]==='focused'),state,now);
  const ranked=native.selectResearchPicks(state,{now});
  console.log(JSON.stringify({phase,presentation,home,now,observedAt:dash.observedAt,candidateDisplay:dash.candidateDisplay,counts:dash.counts,row:{code:row?.code,quoteAt:row?.quoteAt,focused:row?.focused,currentQuoteAt:row?.currentQuote?.quoteAt},focus:{codes:focus.items.map(r=>r.code),snapshot:focus.isSnapshot,day:focus.snapshotDay},ranked:{codes:ranked.items.map(r=>r.code),label:ranked.label}}));
 }
 fs.writeFileSync(path.join(process.env.P,'frames.json'),JSON.stringify({now,states}));
 const [prior,pending,done]=states;
 assert.equal(pending.dashboard.candidateDisplay.pending,true);
 assert.equal(done.dashboard.candidateDisplay.published,1);
 const codes=state=>({
  ranked:native.partitionResearchPicks(native.selectResearchPicks(state,{now})).selected.map(r=>r.code),
  focused:native.poolStateResult(native.POOLS.find(p=>p[0]==='focused'),state,now).items.map(r=>r.code),
  home:native.homeCommandReadout(state,{role:'edit'}).focused.count
 });
 for(const [phase,state] of [['retained',{...prior,marketFrozen:true,snapshotRetained:true}],
   ['pending-with-pool',{...pending,pool:[older],dashboard:{...pending.dashboard,rows:[]}}],
   ['closed-archive',{...prior,isSnapshot:true,snapshotRetained:true,marketClock:{trading:false,day},trading:false}]]){
   console.log(JSON.stringify({phase,...codes(state)}));
 }
 const closeSrc=fs.readFileSync(path.join(__dirname,'automatic-research-and-close.test.js'),'utf8');
 const start=closeSrc.indexOf(' const rows=Array.from(',closeSrc.indexOf("test('shortlist ranks only"));
 const closeFixture=Function('friday','close',closeSrc.slice(start,closeSrc.indexOf(' const picked=',start))+';return state')('2026-11-20',d=>Date.parse(d+'T15:30:00+08:00'));
 const observed=native.partitionResearchPicks(native.selectResearchPicks({...closeFixture,marketFrozen:true,trading:false,isSnapshot:true},{now}));
 console.log(JSON.stringify({phase:'independent-close',selected:observed.selected.map(r=>r.code),observed:observed.observed.map(r=>r.code)}));
 const noop=()=>{},c=ui;
 const market=()=>({raw:prior,home:[0],quoteAt:now-40000,trading:true,tradeDate:day,focusCounts:prior.dashboard.counts});
 Object.assign(c,{currentReceipt:prior,_mkt:market(),API:c.TianShuAPI,renderScanRows:noop,renderStateDisclosures:noop,
   poolController:{},lastPool:null,bootView:{isConnected:true},currentStock:null,chanRender:noop,toast:noop,
   isLive:()=>true,chKey:{basePeriod:10,period:10,layer:'focus',fails:0},chMarket:{},chSector:{},degradeLevel:0,breadthRead:0,breadthAccepted:0,
   renderSentiment:noop,renderDashboard:noop,renderHomeStocks:noop,renderHomeExtras:noop,homeKey:'old',SENTIMENT:null,
   $:()=>({classList:{add:noop,remove:noop}})});
 vm.runInContext(sec('  function missingMarket(state,message){','  function candidateKpi(')+
    sec('  API.acceptFocusPrices=','  API.poolObservation=')+
    sec('function publishedBatch(state){','var _mkt = bootData(')+
    sec('function replaceBreadth(','if(isLive()){\n  if(boot.market.status'),c);
 const source=()=>c.poolSelectionState?c.poolSelectionState():c._mkt.raw;
 for(const id of ['focused','ranked']){
  c.curPool=id==='ranked'?0:1;c._mkt=market();c.currentReceipt=prior;c.latestBatch=c.publishedBatch(prior);
  let redraws=0,reads=0;
  c.renderPools=()=>{redraws++};
  const held=c.poolGeneration(source());
  const live=()=>held===c.poolGeneration(source());
  const late=c.API.opportunities(id,source(),null,live);
  // A real API completion is async. Verify its late-paint predicate against the new state.
  for(const [phase,frame] of [['pending-index-missing',pending],['same-batch-restored',done]]){
   const before=c.poolGeneration(source());
   c.API.refresh=async()=>{reads++;return c.missingMarket(frame,'offline index missing')};
   await c.fetchChan(c.chKey,false);
   const after=c.poolGeneration(source()),env=await c.API.opportunities(id,source());
   const latePaintAllowed=live()&&(await late).status==='ok';
   const actual={phase,id,reads,redraws,latePaintAllowed,changed:before!==after,
    storedOriginal:c._mkt.raw===prior,indexAdvanced:c._mkt.quoteAt!==now-40000,home:c._mkt.home.length,
    status:env.status,count:env.data?.pool?.count,rows:env.data?.pool?.idx.map(i=>c.LIVE_STOCKS[i].code),failure:c.chKey.failure};
   console.log(JSON.stringify(actual));
  }
  for (const [phase,frame] of [['unchanged',done],['older-publication',prior],['view-role',{...done,sessionRole:'view'}],['session-revoked',{...done,authenticated:false}]]){
   const redrawBefore=redraws;
   c.API.refresh=async()=>{reads++;return c.missingMarket(frame,'offline index missing')};
   await c.fetchChan(c.chKey,false);
   const env=await c.API.opportunities(id,source());
   console.log(JSON.stringify({phase,id,reads,redrawDelta:redraws-redrawBefore,status:env.status,reason:env.error?.code,
     count:env.data?.pool?.count,failure:c.chKey.failure,indexAdvanced:c._mkt.quoteAt!==now-40000}));
  }
 }
}
main();
