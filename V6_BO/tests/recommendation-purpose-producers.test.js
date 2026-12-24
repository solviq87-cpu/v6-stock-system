'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),{createRequire}=require('node:module');
const serverPath=require.resolve('../server.js'),source=fs.readFileSync(serverPath,'utf8');
const close=Date.parse('2026-11-13T15:45:00+08:00');
function fn(name){let a=source.indexOf('function '+name+'(');const b=source.indexOf('\n}\n',a)+2;assert.ok(a>=0&&b>a,name);if(source.slice(a-6,a)==='async ')a-=6;return source.slice(a,b);}
function engine(at=close){
 const sent=[],logged=[];
 class Clock extends Date{constructor(...args){super(...(args.length?args:[at]));}static now(){return at;}getHours(){return new Date(this.getTime()+28800000).getUTCHours();}getMinutes(){return new Date(this.getTime()+28800000).getUTCMinutes();}}
 const c=vm.createContext({Date:Clock,require:createRequire(serverPath),Buffer,SignalEvidence:require('../src/core/signal-evidence-chain'),console:{log(){},error(){}},S:{ztPool:[],yierList:[],lianbanList:[]},
  todayStr:()=> '20261113',isTradeDay:()=>true,inQuietHours:()=>false,sentToday:()=>false,refreshStrategyCards(){},
  yierSentDate:'',erjinSanSentDate:'',yierAuctionSentDate:'',pushAll:(...args)=>{sent.push(args);return true;},
  logSignal:(...args)=>logged.push(args),learningSignalExtra:(row,extra)=>({...extra,sourceRecord:row}),
  buildYiErMessage:rows=>'盘后研究观察 '+rows.map(row=>row.researchEvidence.tradeDate).join(','),
  buildLianbanRelayMessage:rows=>'盘后研究观察 '+rows.map(row=>row.researchEvidence.tradeDate).join(','),
  buildYiErAuctionMessage:rows=>'竞价确认 '+rows.map(row=>row.code).join(','),
  zpDb:()=>({baseZt:.1,n:100}),laDb:()=>({baseZt:.1,n:100,prog:{}}),basisLine:()=>'',ppTxt:value=>value,govFoot:()=>'',
  modDayTake:()=>true,signTxt:value=>value,winLabel:key=>key,winShort:()=>'',_tsProg:{scanned:100,total:10},
  _ztSentPushed:new Set(),_fmtSealY:value=>value,pushIntensityOf:()=>1,sectorOfStock:()=> '板块',sectorHeat:()=>({hot:true}),sentLogPush(){},
  _arLastPush:{date:'',sig:'',ts:0,n:0},AR_PUSH_GAP:3600000,AR_PUSH_DAY_MAX:5});
 require('./helpers/news-known-empty-fixture').install(c);
 for(const name of ['reviewRecommendation','reviewedRows','reviewSnapshotFields','freezeRecommendationRows','recommendationSendOptions','prepareRecommendationDelivery','signalCondition','annotateSignalConditions',
  'pushYiEr','pushLianbanRelay','pushZtPre','pushSteadyUp','pushTrendScan','ztSealPush','pushAuctionResonanceTop3','pushYiErAuction'])vm.runInContext(fn(name),c);
 return {c,sent,logged};
}
const dated=patch=>({code:'000001',name:'正常股票',price:10,pct:2,prob:70,fused:72,level:2,
 researchEvidence:{tradeDate:'2026-11-12',source:'daily-provider',receivedAt:Date.parse('2026-11-12T15:30:00+08:00')},
 feat:['真实历史形态'],ztP:20,base:10,lift:10,run:4,cum:8,volTrend:1.2,ma20:9,maBull:1,ma20slope:1,dd60:3,runUp:4,zt60:1,upP:40,...patch});
test('actual post-close relay producers retain dated observations rather than requiring a fifteen-second daily quote',()=>{
 for(const [name,key] of [['pushYiEr','yierList'],['pushLianbanRelay','lianbanList']]){
  const e=engine();e.c.S[key]=[dated(),dated({code:'000002',researchEvidence:null})];e.c[name]();
  assert.equal(e.sent.length,1,name);assert.match(e.sent[0][0],/盘后研究观察 2026-11-12/);
  assert.equal(e.logged.length,0,'dated observations cannot become a new learning sample today');
  assert.equal(e.c.S[key].length,2,'observation display is preserved');
 }
});
function currentRelay(e,key,level=key==='yierList'?1:2,code='000001'){
 const researchEvidence={tradeDate:'2026-11-13',source:'em',receivedAt:close-600000};
 const row=dated({code,level,researchEvidence,maxLb:7});
 const s=e.c.S;
 s.ztDay='20261113';s[key==='yierList'?'yierAsOf':'lianbanAsOf']=s.ztDay;
 s.ztPool.push({code,price:row.price,limitUpCount:level,sourceTradeDate:researchEvidence.tradeDate,
  tradeDate:researchEvidence.tradeDate,src:'em',receivedAt:researchEvidence.receivedAt,researchEvidence:{...researchEvidence}});
 s.ztPoolFetchOk=true;s.ztPoolSourceStatus={status:'ready',requestedTradeDate:researchEvidence.tradeDate,
  sourceTradeDate:researchEvidence.tradeDate,receivedAt:researchEvidence.receivedAt};
 return row;
}
for(const [name,key,cache] of [['pushYiEr','yierList','yierYesterday'],['pushLianbanRelay','lianbanList','lianbanYesterday']]){
 test(name+' preserves the dated observation but only learns matching pool members',()=>{
  const e=engine(),s=e.c.S;
  const candidate=currentRelay(e,key);
  s[key]=[candidate,dated({code:'000002'}),dated({code:'000003',researchEvidence:null})];
  e.c[name]();
  assert.equal(e.sent.length,1);assert.match(e.sent[0][0],/2026-11-13,2026-11-12/);
  assert.deepEqual(e.logged.map(r=>r[1]),[candidate.code]);
  assert.deepEqual(Array.from(s[cache].items,r=>r.code),[candidate.code]);
  assert.equal(s[key].length,3);
 });
 test(name+' does not project missing, stale, duplicate or conflicting evidence as today',()=>{
  for(const edit of [
   s=>s.ztDay='20261112',s=>s[key==='yierList'?'yierAsOf':'lianbanAsOf']='20261112',
   s=>s.ztPool[0].sourceTradeDate='2026-11-12',s=>s.ztPool[0].researchEvidence.receivedAt--,
   s=>s.ztPool[0].researchEvidence.source='other',s=>s.ztPool[0].price++,s=>s.ztPool[0].limitUpCount++,
   s=>s.ztPool.push(s.ztPool[0]),s=>s.ztPool=[],s=>s.ztPoolSourceStatus.receivedAt++,
   s=>s.ztPoolSourceStatus.status='unavailable',s=>s.ztPool[0].sourceConflict=true,
   s=>s.ztPoolFetchedAt=s.ztPool[0].receivedAt+1,
   s=>{const at=Date.parse('2026-11-13T14:59:59+08:00');
    s.ztPool[0].receivedAt=s.ztPool[0].researchEvidence.receivedAt=s.ztPoolSourceStatus.receivedAt=s[key][0].researchEvidence.receivedAt=at;},
   s=>s.ztPool[0].researchEvidence.retracted=true,s=>s.ztPool[0].tradeDate='2026-11-12'
  ]){
   const e=engine(),s=e.c.S;s[key]=[currentRelay(e,key)];edit(s);e.c[name]();
   assert.equal(e.logged.length,0,String(edit));assert.equal(e.sent.length,1);
   assert(!s[cache]?.items.length);
  }
 });
}
test('actual daily-bar research broadcasts label the originating close and date, never a current quote',()=>{
 for(const [name,key] of [['pushZtPre','ztPre'],['pushSteadyUp','steadyUp'],['pushTrendScan','trendScan']]){
  const e=engine();e.c.S[key]=[dated()];e.c[name]();assert.equal(e.sent.length,1,name);
  assert.match(e.sent[0][0],/研究收盘价10（2026-11-12）/);assert.doesNotMatch(e.sent[0][0],/现价10/);
  const unknown=engine();unknown.c.S[key]=[dated({researchEvidence:null})];unknown.c[name]();assert.equal(unknown.sent.length,0);
 }
});
test('the actual seal broadcaster preserves sourced facts without claiming a stale price is current',()=>{
 const e=engine(),fact={...dated(),sealAmount:1e8,factEvidence:{kind:'provider-limit-up-pool-record',tradeDate:'2026-11-12',source:'pool-provider',observedAt:close-86400000}};
 e.c.ztSealPush([fact],1);assert.equal(e.sent.length,1);assert.match(e.sent[0][0],/来源记录观察|池中记录价 10/);
 assert.match(e.sent[0][0],/2026-11-12/);assert.doesNotMatch(e.sent[0][0],/盘中实时|现价 10/);
 const missing=engine();missing.c.ztSealPush([dated({sealAmount:1e8})],1);assert.equal(missing.sent.length,0);assert.equal(missing.c._ztSentPushed.size,0);
});
test('actual auction resonance and morning relay outputs require each candidate own price evidence before dedup writes',()=>{
 const at=Date.parse('2026-11-13T09:25:20+08:00'),live={...dated(),quoteAt:at-1000,receivedAt:at,quoteSource:'vendor-original',mode:'public-live-unverified',canNotify:true,amount:1e8,auctionPct:2,score:70};
 for(const bad of [{quoteAt:null},{quoteAt:at-60000},{canNotify:false},{amount:0}]){
  const e=engine(at);e.c.pushAuctionResonanceTop3([{...live,...bad}]);assert.equal(e.sent.length,0);assert.equal(e.c._arLastPush.n,0);assert.equal(e.c._arLastPush.sig,'');
  e.c.scanYiErAuction=()=>[{...live,...bad}];e.c.pushYiErAuction();assert.equal(e.sent.length,0);assert.equal(e.c.yierAuctionSentDate,'');
 }
 const good=engine(at);good.c.pushAuctionResonanceTop3([live]);assert.equal(good.sent.length,0);
 const openingEvidence={code:live.code,price:live.price,quoteAt:at-1000,receivedAt:at,source:'tencent',amount:1e8};
 good.c.pushAuctionResonanceTop3([{...live,openingEvidence}]);assert.equal(good.sent.length,1);assert.equal(good.c._arLastPush.n,1);
 good.c.scanYiErAuction=()=>[live];good.c.pushYiErAuction();assert.equal(good.sent.length,2);assert.equal(good.c.yierAuctionSentDate,'20261113');
 for(const [text,,options] of good.sent){assert.equal(options.newsCoverageRequired,false);Object.defineProperty(good.c.S.news,'riskSnapshot',{configurable:true,value:{status:'unknown',checkedAt:at-300001}});const r=good.c.prepareRecommendationDelivery(text,options,at);assert.equal(r.ok,true);assert.equal(r.canRecommend,true);}
});
test('actual sector scan shares its normalized key with message construction and does not consume cooldown for missing evidence',async()=>{
 const at=Date.parse('2026-11-13T10:00:00+08:00');
 for(const valid of [true,false]){
  const e=engine(at),c=e.c,errors=[],inputs=[],selected=[];
  Object.assign(c,{fundsNumber:value=>typeof value==='number'?value:null,_prevSectorFlow:new Map([['板块',0]]),_sectorAlertMap:new Map(),
   prevSnapUsable:()=>true,prevSnapMark(){},isTradingTime:()=>true,themeOfSec:()=> '归并板块',calibratedProb:value=>value,
   em:{fetchSinaSectorStocks:async()=>[{code:'000001',name:'正常股票'}],fetchBatchSnapshot:async()=>[{...dated(),pct:4,quoteAt:valid?at-1000:null,receivedAt:at,quoteSource:'vendor-original',mode:'public-live-unverified',canNotify:true,volume:1e6,amount:4e8}]},
   govFilter:(_type,list)=>{selected.push(...list);return list;},govTrim:list=>list,modDayKeepOrDrop:(_type,list)=>list,
   A:{nextDayLimitProb:input=>{inputs.push(input);return 80;}},probTag:()=>'',pickLogic:()=>'',fuseLine:()=>'',signTxt:value=>value,
   console:{error:(...args)=>errors.push(args.join(' ')),log(){}}});
  c.S.sectors=[{name:'板块',mainInflow:4e7,pct:1}];c.S.extCache={sectors:[{name:'板块',node:'node'}]};c.S.ztBySector={'归并板块':[{},{}]};
  for(const name of ['pickNotableSectors','sectorSurgeScan'])vm.runInContext(fn(name),c);
  await c.sectorSurgeScan();await new Promise(setImmediate);
  assert.deepEqual(errors,[]);assert.equal(e.sent.length,valid?1:0);assert.equal(e.logged.length,valid?1:0);
  assert.equal(c._sectorAlertMap.has('板块'),valid);
  if(valid){assert.equal(inputs[0].sectorZT,2);assert.equal(selected[0].quoteAt,at-1000);assert.match(e.sent[0][0],/板块异动/);assert.equal(e.sent[0][2].newsRecommendationRows[0].newsCoverageRequired,false);
   Object.defineProperty(c.S.news,'riskSnapshot',{configurable:true,value:{status:'unknown',checkedAt:at-300001}});
   assert.equal(c.prepareRecommendationDelivery(e.sent[0][0],e.sent[0][2],at).ok,true);}
 }
});


function boardCardFixture(src, run) {
  const at=Date.parse('2026-11-13T10:15:00+08:00');
  class Clock extends Date{constructor(...args){super(...(args.length?args:[at]));}static now(){return at;}}
  const quote=(price)=>({code:'000001',name:'样本',price,pct:3,mainPct:7,mainInflow:1e7,
    quoteAt:at-20000,receivedAt:at-19000,quoteSource:'eastmoney',priceBasis:'unadjusted',canNotify:true,
    fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',
    fundsSourceTimestamp:at-20000,fundsRetrievedAt:at-19000,amount:3e8,floatCap:5e9,turnover:4,mktCap:6e9});
  const leader={code:'000009',name:'龙头',limitUpCount:2};
  const S={stocks:[quote(11)],stocksAt:100,stocksVersion:'a',pre:{time:null,items:[]},buzhang:{time:null,items:[]},
    ztPool:[leader],ztBySector:{板块:[leader]},sectors:[{name:'板块',code:'BK1',pct:3,mainInflow:1}],bkOfSector:()=> 'BK1',secStocks:new Map()};
  const bars=Array.from({length:25},()=>({close:9,high:12,low:8,amount:1e8}));
  const marks={},tasks=[],board={...quote(10),mainPct:40,mainInflow:9e7};
  let boardCalls=0;
  const globals={S,Date:Clock,require:createRequire(serverPath),console:{log(){},error(){}},marketReady:()=>S.stocks.length>0,
    staleMark:(pool,kind)=>marks[pool]=kind,staleOf:pool=>marks[pool],
    taskSet:(pool,value)=>tasks.push(value),outN:()=>1,outWhy:()=>'',emptyWhyOf:()=>'',A:{isJunkName:()=>false},
    em:{fetchBoardStocks:async()=>{boardCalls++;return [board];}},klineRows:async()=>bars,laProb:()=>null,
    newsTitlesFor:()=>({good:[],bad:[]}),LOGIC:{attribute:()=>({kind:'不明'})},reviewSnapshotFields:r=>({quoteAt:r.quoteAt??null}),
    annotateSignalConditions(){},classifySectorRoles:arr=>({leader:arr[0]}),isTradingTime:()=>false};
  const a=src.indexOf('let _preBusy = false'),b=src.indexOf('async function scanPrePush()',a);
  const c=src.indexOf('async function computeBuZhang()'),d=src.indexOf('\n}\n',c)+2;
  const code=src.slice(src.indexOf('function fundsNumber('),src.indexOf('// Carry the original funds stream'))+'\n'+src.slice(a,b)+'\n'+src.slice(c,d);
  const engine=run(code,globals);
  return {S,marks,tasks,bars,quote,board,globals,engine,boardCalls:()=>boardCalls};
}

test('board-card consumers use one committed quote batch, not independent or cached board prices',async()=>{
  const f=boardCardFixture(source,(code,globals)=>{const c=vm.createContext(globals);vm.runInContext(code,c);return c;});
  const {S,engine:c,quote,marks,bars}=f;
  const pre=await c.scanPreBreakout(true);assert.equal(pre[0].price,11);assert.equal(pre[0].mainPct,7);
  await c.computeBuZhang();assert.equal(S.buzhang.items[0].price,11);assert.equal(S.buzhang.items[0].mainInflow,1e7);
  assert.equal(S.pre.quoteCoverage.matched,1);assert.equal(S.buzhang.quoteCoverage.matched,1);
  const n=f.boardCalls();await c.scanPreBreakout();assert.equal(f.boardCalls(),n);
  S.stocks=[quote(12)];S.stocksAt=101;S.stocksVersion='b';c.boardQuotePublicationChanged();
  assert.equal(marks.pre,'held');assert.equal(marks.buzhang,'held');
  assert.equal((await c.scanPreBreakout())[0].price,12);
  await c.computeBuZhang();assert.equal(S.buzhang.items[0].price,12);
  const oldPre=S.pre,oldBz=S.buzhang;
  c.em.fetchBoardStocks=async()=>[{...f.board,code:'000002'}];
  assert.equal((await c.scanPreBreakout(true)).length,0);await c.computeBuZhang();
  assert.equal(S.pre,oldPre);assert.equal(S.buzhang,oldBz);
  assert.equal(marks.pre,'held');assert.equal(marks.buzhang,'held');
  c.em.fetchBoardStocks=async()=>[f.board];
  let releaseKline,enteredKline;
  const klineEntered=new Promise(resolve=>{enteredKline=resolve;});
  c.klineRows=()=>new Promise(resolve=>{releaseKline=resolve;enteredKline();});
  const pending=c.scanPreBreakout(true);
  // Wait for the actual asynchronous reader, not an assumed number of VM
  // microtasks. Early completion is a failure, not permission to skip the race.
  await Promise.race([klineEntered,pending.then(()=>{throw Error('pre-breakout completed before K-line read');})]);
  assert.equal(typeof releaseKline,'function');
  S.stocks=[quote(13)];S.stocksAt=102;S.stocksVersion='c';
  releaseKline(bars);assert.equal((await pending).length,0);assert.equal(S.pre,oldPre);
  let releaseBoard,enteredBoard;
  const boardEntered=new Promise(resolve=>{enteredBoard=resolve;});
  c.em.fetchBoardStocks=()=>new Promise(resolve=>{releaseBoard=resolve;enteredBoard();});
  const bzPending=c.computeBuZhang();
  await Promise.race([boardEntered,bzPending.then(()=>{throw Error('catch-up completed before board read');})]);
  assert.equal(typeof releaseBoard,'function');
  S.stocks=[quote(14)];S.stocksAt=103;S.stocksVersion='d';
  releaseBoard([f.board]);await bzPending;assert.equal(S.buzhang,oldBz);
});

test('relay third-board height veto is per security and never vetoes eligible second boards',()=>{
 const e=engine();e.c.S.lianbanList=[{...currentRelay(e,'lianbanList',3),maxLb:4},{...currentRelay(e,'lianbanList',2,'000002'),maxLb:4}];
 e.c.pushLianbanRelay();assert.equal(e.sent.length,1);assert.equal(e.logged.length,1);assert.equal(e.logged[0][1],'000002');
 for(const maxLb of [4,undefined,NaN]){
  const blocked=engine();blocked.c.S.lianbanList=[dated({level:3,maxLb})];blocked.c.pushLianbanRelay();assert.equal(blocked.sent.length,0);
 }
 const allowed=engine();allowed.c.S.lianbanList=[currentRelay(allowed,'lianbanList',3)];allowed.c.pushLianbanRelay();assert.equal(allowed.sent.length,1);assert.equal(allowed.logged.length,1);
});

test('all five actual daily technical observation senders keep risk review independent of coverage freshness',()=>{
 for(const [name,key] of [['pushYiEr','yierList'],['pushLianbanRelay','lianbanList'],['pushZtPre','ztPre'],['pushSteadyUp','steadyUp'],['pushTrendScan','trendScan']]){
  const e=engine();e.c.S[key]=[dated()];
  Object.defineProperty(e.c.S.news,'riskSnapshot',{configurable:true,value:{status:'unknown',checkedAt:close-300001}});
  e.c[name]();assert.equal(e.sent.length,1,name);
  const [text,,options]=e.sent[0];
  assert.equal(options.newsCoverageRequired,false,name);
  assert.equal(options.newsRecommendationRows[0].newsCoverageRequired,false,name);
  const delivery=e.c.prepareRecommendationDelivery(text,options,close);
  assert.equal(delivery.ok,true,name);assert.equal(delivery.canRecommend,false,name);
  assert.equal(delivery.newsReview.reviews[0].coverageStatus,'unknown',name);
  e.c.S.news.badAll=[{id:'unbound-original-negative',codes:['000001']}];
  assert.equal(e.c.prepareRecommendationDelivery(text,options,close).ok,false,name+' preserves unknown negative veto');
  e.c.S.news.badAll=[];e.c.newsEvidenceCurrent=()=>({unknown:true,latest:new Map()});
  assert.equal(e.c.prepareRecommendationDelivery(text,options,close).ok,false,name+' preserves archive integrity veto');
 }
});

test('unclocked stocks and sectors cannot affect the catch-up score, top-ten cut or zero evidence',async()=>{
 const fixture=()=>boardCardFixture(source,(code,globals)=>{const c=vm.createContext(globals);vm.runInContext(code,c);return c;});
 const {S,engine,quote}=fixture();
 const clean=quote(11);
 S.stocks=[{...clean,mainPct:null,mainInflow:null}];
 await engine.computeBuZhang();
 const plain=S.buzhang.items[0];
 const score=plain.prob;
 assert.equal(plain.mainInflow,null);assert.doesNotMatch(plain.reason,/净流入/);
 for(const problem of [{fundsSourceTimestamp:null},{fundsMethod:'vendor-active-order-estimate'},{fundsConflict:true}]){
  S.stocks=[{...clean,...problem}];await engine.computeBuZhang();
  assert.equal(S.buzhang.items[0].mainInflow,null);assert.equal(S.buzhang.items[0].prob,score);
 }
 S.stocks=[{...clean,mainInflow:0,mainPct:0}];await engine.computeBuZhang();
 assert.equal(S.buzhang.items[0].mainInflow,0);assert.equal(S.buzhang.items[0].prob,score);
 S.stocks=[clean];await engine.computeBuZhang();
 assert.equal(S.buzhang.items[0].prob,score+11);
 const at=engine.Date.now();
 Object.assign(S.sectors[0],{source:'eastmoney',sourceTimestamp:at-1000,retrievedAt:at,
  fundsUnit:'CNY',fundsMethod:'vendor-order-size-estimate'});
 await engine.computeBuZhang();assert.equal(S.buzhang.items[0].prob,score+16);
 const bad={...clean,code:'600010',mainInflow:1e12,amount:1e6,fundsSourceTimestamp:null};
 S.stocks=[bad,...Array.from({length:10},(_,i)=>({...clean,code:String(600000+i)}))];
 engine.em.fetchBoardStocks=async()=>S.stocks;
 await engine.computeBuZhang();assert.equal(S.buzhang.items.length,10);assert.ok(!S.buzhang.items.some(x=>x.code===bad.code));
});

test('board rotation, ambiguous prices and unavailable history hold prior cards',async()=>{
 for(const failure of ['rotation','duplicate','history','annotation']){
  const f=boardCardFixture(source,(code,globals)=>{const c=vm.createContext(globals);vm.runInContext(code,c);return c;});
  const {S,engine:c,quote,marks}=f;
  await c.scanPreBreakout(true);await c.computeBuZhang();
  const {pre,buzhang}=S;
  assert.ok(pre.items.length&&buzhang.items.length);
  if(failure==='rotation')c.em.fetchBoardStocks=async()=>{S.ztBySector={...S.ztBySector};return [f.board];};
  if(failure==='duplicate')S.stocks=[quote(11),quote(15)];
  if(failure==='history')c.klineRows=async()=>{throw Error('read');};
  if(failure==='annotation')c.annotateSignalConditions=()=>{throw Error('evidence');};
  await c.scanPreBreakout(true);
  assert.equal(marks.pre,'held',failure);assert.equal(S.pre,pre);
  if(['rotation','duplicate'].includes(failure)){
    await c.computeBuZhang();assert.equal(marks.buzhang,'held',failure);assert.equal(S.buzhang,buzhang);
  }
 }
});

test('board ranking excludes expired prices before either shortlist is truncated',async()=>{
  const f=boardCardFixture(source,(code,g)=>vm.runInNewContext(code+';globalThis',g));
  const {S,engine:c,quote}=f;
  for(let i=0;i<10;i++) S.stocks.push({...quote(11),code:String(600000+i),pct:4,
    amount:9e10,quoteAt:c.Date.now()-600001,receivedAt:c.Date.now()-600000});
  c.em.fetchBoardStocks=async()=>S.stocks;
  const calls=[];
  c.klineRows=async code=>{calls.push(code);return f.bars;};
  await c.scanPreBreakout(true);
  await c.computeBuZhang();
  assert.deepEqual(calls,['000001']);
  for(const pool of [S.pre,S.buzhang]){
    assert.deepEqual(Array.from(pool.items,x=>x.code),['000001']);
    assert.equal(pool.quoteCoverage.unjudged,10);
  }
});

test('board prices expire across K-line waits and within the shortlist cache lifetime',async()=>{
  for(const late of [true,false]){
    const f=boardCardFixture(source,(code,g)=>vm.runInNewContext(code+';globalThis',g));
    const {engine:c,S,marks}=f;
    const now=c.Date.now();
    S.stocks[0].quoteAt=now-600000;
    S.stocks[0].receivedAt=now-599999;
    const expire=()=>{c.Date.now=()=>now+1;};
    await c.computeBuZhang();
    assert.equal(S.buzhang.items.length,1);
    if(late)c.klineRows=async()=>{expire();return f.bars;};
    assert.equal((await c.scanPreBreakout(true)).length,late?0:1);
    expire();
    c.boardQuotePublicationChanged();
    assert.equal(marks.buzhang,'held');
    assert.equal((await c.scanPreBreakout()).length,0);
    assert.equal(marks.pre,'held');
  }
});

test('archived trend rows never become fresh board picks on replay',async()=>{
  const rows=require('../../docs/validation/fayo-1149-trend-boards.json').boards.trend.items;
  assert.equal(rows.length,50);
  const f=boardCardFixture(source,(code,g)=>vm.runInNewContext(code+';globalThis',g));
  const {engine:c,S,marks}=f;
  S.stocks=rows;
  c.Date.now=()=>Math.max(...rows.map(row=>row.receivedAt));
  c.em.fetchBoardStocks=async()=>rows;
  let reads=0;
  c.klineRows=async()=>{reads++;return f.bars;};
  assert.equal((await c.scanPreBreakout(true)).length,0);
  await c.computeBuZhang();
  assert.equal(reads,0);
  assert.equal(marks.pre,'held');
  assert.equal(marks.buzhang,'held');
});

test('board pools retain prior results while the source or sector grouping is unresolved',async()=>{
 const f=boardCardFixture(source,(code,globals)=>vm.runInNewContext(code+';this',globals));
 const {S,engine:c,marks}=f;
 S.ztGroupingSource=S.ztPoolSourceStatus={status:'ready'};
 await c.scanPreBreakout(true);await c.computeBuZhang();
 const {pre,buzhang}=S,reads=f.boardCalls();
 assert.ok(pre.items.length&&buzhang.items.length);
 for(const status of ['unavailable','ready']){
  S.ztPoolSourceStatus={status};
  c.boardQuotePublicationChanged();
  await c.scanPreBreakout(true);await c.computeBuZhang();
  assert.equal(f.boardCalls(),reads);
  assert.equal(S.pre,pre);assert.equal(S.buzhang,buzhang);
  assert.equal(marks.pre,'held');assert.equal(marks.buzhang,'held');
 }
 S.ztGroupingSource=S.ztPoolSourceStatus;
 await c.scanPreBreakout(true);await c.computeBuZhang();
 assert.equal(marks.pre,'fresh');assert.equal(marks.buzhang,'fresh');
 const previous=[S.pre,S.buzhang];
 S.ztPool=[];S.ztBySector={};S.ztPoolFetchOk=false;
 await c.scanPreBreakout(true);await c.computeBuZhang();
 assert.equal(marks.pre,'held');assert.equal(marks.buzhang,'held');
 assert.equal(S.pre,previous[0]);assert.equal(S.buzhang,previous[1]);
 S.ztPoolFetchOk=true;c.poolConfirmedEmpty=()=>true;
 S.sectors=[{name:'板块',pct:0}];
 await c.scanPreBreakout(true);await c.computeBuZhang();
 assert.equal(marks.pre,'empty');assert.equal(marks.buzhang,'empty');
});
