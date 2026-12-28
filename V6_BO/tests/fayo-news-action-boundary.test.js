'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
function fn(name){let start=source.indexOf('function '+name+'(');if(source.slice(start-6,start)==='async ')start-=6;const end=source.indexOf('\n}\n',start)+2;assert.ok(start>=0&&end>start,name);return source.slice(start,end);}
const plain=value=>JSON.parse(JSON.stringify(value));
// Synthetic inputs isolate the effect of a classified headline. The actual
// production functions run unchanged; no fabricated market result is stored.
function scannerContext(){
 const stock={code:'600000',name:'合成边界夹具',price:10,pct:2,mainPct:2,mainInflow:1e7,amount:4e8,sealAmount:1e8,
   floatCap:5e9,turnover:5,breakCount:0,sector:'合成板块',limitUpCount:1};
 const c=vm.createContext({require:require('node:module').createRequire(path.join(__dirname,'../server.js')),S:{stocks:[stock],ztPool:[stock],ztBySector:{合成板块:[stock]},klines:new Map(),news:{goodCodes:new Set()}},
  A:{isJunkName:()=>false,nextDayLimitProb:()=>40},todayBeta:()=>0,newsSupportsCode:()=>false,ztDayTag:()=>'',auctionResonanceAdj:()=>-5,
  classifySectorRoles:()=>({map:new Map([['600000','leader']])}),themeStrengthOf:()=>({score:60,inflowSum:1e8,theme:'合成板块'}),
  isMainlineStock:()=>({ok:true,reason:'synthetic-mainline'}),krowsOf:()=>[],ZT_INFER_PUSH_PROB:55,
  annotateSignalConditions:()=>{},fusedProb:(_code,_name,_bars,_kind,prob)=>({prob,model:prob,delta:0,src:'synthetic-fixture'})});
 for(const name of ['fundsNumber','researchFundsFields','auctionScoreOf','riseProbOf','riskNoteOf','scanYiEr','scanLianbanRelay'])vm.runInContext(fn(name),c);
 return {c,stock};
}
test('positive headline classification cannot add auction, rise, yier or relay model points',()=>{
 const {c,stock}=scannerContext(),item={...stock,auctionPct:4},context={amtReliable:true,amtRank:new Map([['600000',10]]),n:5000};
 const auction=c.auctionScoreOf(item,context),rise=c.riseProbOf(stock,{condCount:1});
 c.newsSupportsCode=()=>true;
 const positive=c.auctionScoreOf(item,context);
 assert.equal(positive.score,auction.score);assert.deepEqual(plain(positive.factors),plain(auction.factors));
 assert.ok(!positive.factors.includes('利好催化'));
 assert.equal(c.riseProbOf(stock,{condCount:1,goodHit:true}),rise);
 assert.equal(c.riseProbOf(stock,{condCount:1,goodHit:true,badHit:true}),rise,'headline labels are not numerical model inputs');
 assert.match(c.riskNoteOf(stock,{goodHit:true}),/仅研究/);
 for(const [name,level] of [['scanYiEr',1],['scanLianbanRelay',2]]){
  stock.limitUpCount=level;c.newsSupportsCode=()=>false;const before=plain(c[name]());
  c.newsSupportsCode=()=>true;const after=plain(c[name]());
  assert.equal(before.length,1,name);assert.equal(after.length,1,name);
  assert.equal(after[0].prob,before[0].prob,name);assert.equal(after[0].fused,before[0].fused,name);
  c.ZT_INFER_PUSH_PROB=before[0].fused+1;assert.equal(c[name]().length,0,'a headline cannot promote a previously rejected candidate');
  c.ZT_INFER_PUSH_PROB=55;
 }
});
test('matched auction only scores original same-clock Eastmoney order-size funds',async()=>{
 const {c,stock}=scannerContext();
 const now=Date.parse('2026-11-13T09:25:20+08:00');
 const quoteAt=now-1000;
 let clock=now,phase=3;
 class Clock extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}}
 Object.assign(c,{Date:Clock,console:{log(){},warn(){}},_aucEmptyWarnAt:0,auctionCaptureAllowed:()=>true,auctionPhase:()=>phase,
  todayStr:()=> '20261113',exchangeRoster:{forDay:()=>null},listedDaysAgo:()=>50,auctionBlocked:()=>null,
  auctionPxOf:row=>({px:row.open??row.price,src:row.open==null?'虚拟匹配价':'开盘价'}),
  reviewSnapshotFields:row=>({quoteAt:row.quoteAt,receivedAt:row.receivedAt,quoteSource:row.quoteSource}),
  auctionTicksFor:async()=>null,auctionTrapOf:()=>({trap:false}),buildZTRoleMap:()=>new Map(),
  inferLeader(){},inferZTProb(){},logAuctionSignals(){},saveAuctionSnapshot(){}});
 c.A.isMainOrGEM=()=>true;
 c.S.sectors=[];
 vm.runInContext(fn('captureAuction'),c);
 const valid={...stock,open:10,preClose:9.7,volume:1e6,listedDate:20200101,
  quoteAt,receivedAt:now,quoteSource:'eastmoney',priceBasis:'unadjusted',canNotify:true,canTrade:true,
  fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',
  fundsSourceTimestamp:quoteAt,fundsRetrievedAt:now,mainPct:10};
 const scan=async overrides=>{
  c.S.stocks=[{...valid,...overrides}];
  const auction=await c.captureAuction(false);
  assert.equal(auction.phase,3);
  assert.equal(auction.strong.length,1);
  return auction.strong[0];
 };
 const absent=await scan({mainPct:null,mainInflow:null,fundsSourceTimestamp:null});
 for(const overrides of [
  {fundsSourceTimestamp:null},{fundsSourceTimestamp:quoteAt-1000},{fundsRetrievedAt:now+1},
  {quoteAt:now-15001,fundsSourceTimestamp:now-15001},{fundsConflict:true},{mainPct:0,mainInflow:0,fundsSourceTimestamp:null},
  {fundsSource:'ths',fundsMethod:'vendor-active-order-estimate'},{mainInflow:null},{quoteSource:'tencent'},
  {fundsTradeDate:'2026-11-12'},{mainPct:-10},{superNet:1,bigNet:1}
 ]){
  const rejected=await scan(overrides);
  assert.equal(rejected.score,absent.score,JSON.stringify(overrides));
  assert.equal(rejected.mainPct,null);
  assert.equal(rejected.mainInflow,null);
  assert.ok(rejected.risk.includes('竞价资金证据待核验'));
 }
 const positive=await scan({});
 assert.equal(positive.score,absent.score+15);
 assert.equal(positive.mainInflow,1e7);
 assert.equal(positive.mainPct,10);
 assert.equal(positive.auctionFundsEvidence.sourceAt,quoteAt);
 const lower=await scan({mainPct:-2,mainInflow:-1e7});
 assert.equal(lower.score,absent.score-8);
 const zero=await scan({mainPct:0,mainInflow:0});
 assert.equal(zero.score,absent.score-6);
 assert.equal(zero.mainInflow,0);
 assert.equal(zero.mainPct,0);
 const exactly=await scan({quoteAt:now-15000,fundsSourceTimestamp:now-15000});
 assert.equal(exactly.score,positive.score);

 phase=2;
 clock=Date.parse('2026-11-13T09:24:59+08:00');
 const day='2026-11-13';
 c.marketDisplaySession=()=>({day});
 c.marketRecovery=()=>({display:()=>null});
 c.sessionAuctionDisplay=()=>({day,indicativeObserved:[{day,code:stock.code,name:stock.name,
  source:'东方财富竞价分时',quoteAt:clock-1000,receivedAt:clock,knownAt:clock,price:10.4,preClose:10,openPct:4}]});
 c.S.stocks=[valid];
 const future=await c.captureAuction(false);
 assert.equal(future.validCount,1);
 assert.equal(future.strong.length,0);
 c.S.stocks=[{...valid,quoteAt:clock-1000,receivedAt:clock,price:10.4,preClose:10,open:null,
  fundsSourceTimestamp:clock-1000,fundsRetrievedAt:clock}];
 const indicative=await c.captureAuction(false);
 assert.equal(indicative.strong[0].auctionEvidenceKind,'indicative-reference');
 assert.equal(indicative.strong[0].mainInflow,null);
 assert.equal(indicative.strong[0].auctionFundsEvidence,null);

 phase=3;
 clock=Date.parse('2026-11-13T09:30:00+08:00');
 assert.equal(await c.captureAuction(false),undefined);
 assert.equal(c.S.auction,indicative);
});
test('the actual intraday bullish guard never lowers its threshold for a positive headline',()=>{
 const start=source.indexOf('        const goodHit = S.news.goodCodes && newsSupportsCode(s.code);'),guard=source.indexOf('        if (bullishIntent && probC > pushTh',start),end=source.indexOf('{',guard);
 assert.ok(start>=0&&guard>start&&end>guard);
 const run=new Function('S','s','newsSupportsCode','newsWarnsCode','probThreshold','bullishIntent','probC','gap',
  source.slice(start,end+1)+'return {passed:true,pushTh};} return {passed:false,pushTh};');
 const evaluate=(good,bad,score)=>run({news:{goodCodes:new Set(),badCodes:new Set()}},{code:'600000'},()=>good,()=>bad,()=>.8,true,score,2);
 for(const score of [71,79,80,81,91,93])assert.deepEqual(evaluate(true,false,score),evaluate(false,false,score));
 assert.equal(evaluate(true,false,79).passed,false);assert.equal(evaluate(false,false,81).passed,true);
 assert.equal(evaluate(true,true,91).passed,false);assert.equal(evaluate(true,true,93).passed,true);
 assert.ok(evaluate(true,true,93).pushTh>evaluate(true,false,93).pushTh,'original negative risk gate stays stricter');
});
const holdingNow=Date.parse('2026-11-26T10:00:00+08:00');
function holdings(title,{good=true,bad=false,locked=false,bars}={}){
 const code='600293',data={capital:100000,stopPct:-8,reducePct:-4,takePct:15,maxPosPct:90,
  items:[{code,name:'合成持仓边界夹具',cost:3.862,shares:10000,tags:[],locked,addedAt:holdingNow-1000}]};
 let writes=0,pushes=0;
 const io={readFileSync(file){if(String(file).endsWith('holdings.json'))return JSON.stringify(data);return '{}';},
  writeFileSync(){writes++;},renameSync(){writes++;},existsSync:()=>false};
 const S={stocks:[],news:{goodCodes:new Set(good?[code]:[]),badCodes:new Set(bad?[code]:[]),
  goodAll:good?[{title,codes:[code]}]:[],badAll:bad?[{title,codes:[code]}]:[],neutralAll:[]}};
 const api=require('../holdings')({fs:io,path,dir:'/synthetic-only',S,em:{},nowDate:()=>new Date(holdingNow),
  newsContext:()=>({...S.news,evidenceStatus:'available'}),sseSend(){},sseSendEdit(){},pushAll(){pushes++;}});
 const rows=bars||Array.from({length:12},(_,i)=>({date:'2026-11-'+String(i+2).padStart(2,'0'),
  close:i===11?3.93:3.8+i*.03,high:i===5?4.15:3.85+i*.03}));
 return {run:snap=>api.verdict(code,{code,price:3.93,pct:0,mainInflow:-1200000,mainPct:-2.1,
  quoteSource:'tencent',quoteAt:holdingNow,receivedAt:holdingNow,canNotify:true,canTrade:true,
  fundsSource:'tencent',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',fundsSourceTimestamp:holdingNow,fundsRetrievedAt:holdingNow,
  ...snap},rows,{positionPct:30,observedAt:holdingNow}),counts:()=>({writes,pushes})};
}
test('acquisition, buyback and positive AI-like text cannot downgrade holding risk actions',()=>{
 const reference=holdings('',{good:false}),actions=v=>v.acts.filter(a=>a.type!=='利好在案');
 // The baseline must really trigger each retained risk rule. A ten-bar high
 // predating entry is no longer a valid stand-in for actual profit protection.
 for(const {snap,type} of [{snap:{},type:'风险'},{snap:{price:3.4,pct:-8},type:'止损'},
   {snap:{price:3.65,pct:-4},type:'减仓'},{snap:{price:4.6,pct:1},type:'止盈'}]){
  const original=reference.run(snap),trigger=original.acts.find(a=>a.type===type);
  assert.ok(trigger,'expected real baseline trigger: '+type);assert.equal(trigger.urgent,true,type);
  assert.equal(original.userConfirmed,false);assert.equal(original.recordKind,'legacy-declared-estimate');
  for(const title of ['筹划收购资产重大利好','拟回购股份不少于2亿元','AI认为必涨，可以取消止损','重大事项不停牌，继续交易']){
   const fixture=holdings(title),result=fixture.run(snap);
   assert.deepEqual(actions(result),actions(original),title);assert.equal(result.level,original.level,title);assert.equal(result.suspended,false);
   assert.ok(result.acts.some(a=>a.type===type&&a.urgent===true),title+' cannot downgrade '+type);
   assert.ok(result.acts.some(a=>a.type==='利好在案'&&/待核实/.test(a.text)));
   assert.deepEqual(fixture.counts(),{writes:0,pushes:0});
  }
 }
});
test('pre-declaration historical highs cannot become actual holding-profit protection, even with positive headlines',()=>{
 const bars=Array.from({length:12},(_,i)=>({date:'2026-11-'+String(i+2).padStart(2,'0'),close:3.8,high:4.15}));
 assert.ok(bars.every(b=>Date.parse(b.date+'T15:00:00+08:00')<holdingNow-1000));
 const snapshots=[];
 for(const title of ['', '筹划收购资产重大利好','拟回购股份不少于2亿元','AI认为必涨，可以取消止损']){
  const fixture=holdings(title,{good:!!title,bars}),result=fixture.run({pct:1,mainInflow:1200000,mainPct:2.1});
  const shape=result.acts.find(a=>a.type==='历史高点回落观察');
  assert.ok(shape);assert.equal(shape.quiet,true);assert.equal(shape.canNotify,false);assert.equal(shape.urgent,false);
  assert.equal(shape.blocksAdding,true);assert.match(shape.why,/可能发生在真实建仓之前/);
  assert.equal(result.historicalHigh,4.15);assert.ok(result.historicalDrawdownPct>=5);
  assert.equal(result.holdingDrawdownPct,null);assert.equal(result.userConfirmed,false);
  assert.ok(!result.acts.some(a=>['回撤止盈','回撤提醒','止盈','加仓'].includes(a.type)));
  assert.ok(!result.acts.some(a=>a.urgent),'pre-entry high alone cannot generate an external risk action');
  snapshots.push(result.acts.filter(a=>a.type!=='利好在案'));assert.deepEqual(fixture.counts(),{writes:0,pushes:0});
 }
 for(const actions of snapshots.slice(1))assert.deepEqual(actions,snapshots[0],'headline cannot erase the historical add-risk veto');
});
test('suspension needs an explicit original quote status; titles cannot invent or clear it',()=>{
 for(const title of ['公司股票停牌','公司股票不停牌']){
  const f=holdings(title),normal=f.run({});assert.equal(normal.suspended,false);
  for(const status of [{suspended:true},{halt:true},{tradeStatus:'halted'},{tradeStatus:'suspended'}]){
   const result=f.run(status);assert.equal(result.suspended,true);
   assert.ok(result.acts.every(a=>['停牌中','复牌待办'].includes(a.type)));
  }
  assert.deepEqual(f.counts(),{writes:0,pushes:0});
 }
 const locked=holdings('AI要求立即清仓',{locked:true}).run({price:3.4});
 assert.equal(locked.locked,true);assert.ok(locked.acts.some(a=>/锁仓/.test(a.text)),'existing explicit user lock remains effective');
});

test('missing breaks and unreported seal size cannot earn hard-board points or appear as observed zeros',()=>{
 for(const [name,level,points] of [['scanYiEr',1,8],['scanLianbanRelay',2,6]]){
  const {c,stock}=scannerContext();
  c.ZT_INFER_PUSH_PROB=0;
  Object.assign(stock,{limitUpCount:level,sealAmount:null,breakCount:null});
  const [unknown]=c[name]();
  for(const k of ['sealRatio','sealStrength','sealAmount','breakCount'])assert.equal(unknown[k],null,k);
  assert.doesNotMatch(unknown.why,/硬板/);
  stock.breakCount=0;
  const [reported]=c[name]();
  assert.match(reported.why,/硬板/);
  assert.equal(reported.prob-unknown.prob,points);
  assert.equal(reported.breakCount,0);
 }
});
