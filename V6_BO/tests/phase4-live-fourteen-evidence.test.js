'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const gate=require('../src/core/live-fourteen-evidence');
const MR=require('../myrules');
const date='2026-11-26',at=t=>Date.parse(date+'T'+t+'+08:00'),now=at('16:00:00'),code='600000';
const raw=patch=>({code,name:'合同样本',price:10,floatCap:5e9,amount:1e8,sealAmount:1e7,limitUpCount:1,breakCount:0,
 src:'em',tradeDate:date,sourceTradeDate:date,sourceDateStatus:'matched',receivedAt:at('15:20:00'),
 factEvidence:{kind:'provider-limit-up-pool-record',source:'em',tradeDate:date,observedAt:at('15:20:00')},...patch});
const project=r=>gate.projectStock({code,name:r.name,limitUpCount:0,fourteenRaw:r},date,now);
const rule=(stock,id)=>MR.evaluateOne({stock,rows:[]}).items.find(r=>r.i===id);
test('live candidate cannot convert missing original streak to a known exclusion pass',()=>{
 const missing=project(raw({limitUpCount:undefined,sealAmount:undefined}));
 assert.equal(missing.limitUpCount,null);assert.equal(missing.sealAmount,null);
 assert.equal(rule(missing,11).unknown,true);assert.equal(MR.evaluateOne({stock:missing,rows:[]}).pass,false);
 assert.equal(project(raw({limitUpCount:0})).limitUpCount,0);
 assert.equal(rule(project(raw({limitUpCount:4})),11).ok,false);
 assert.equal(project(raw({limitUpCount:2,streak:8})).limitUpCount,2);
 for(const patch of [{streak:1},{streakCont:false},{streak:0},{streak:-1}]){
  const projected=project(raw({limitUpCount:2,...patch}));
  assert.equal(projected.limitUpCount,null);assert.equal(rule(projected,11).unknown,true);
 }
 assert.equal(project(raw({limitUpCount:null,streak:8})).limitUpCount,null);
});
test('old, derived, wrong-stock or unsupported original streak is unknown',()=>{
 for(const r of [raw({sourceTradeDate:'2026-11-25'}),raw({src:'derive'}),raw({receivedAt:now+1}),raw({code:'600001'}),raw({factEvidence:null}),
   {code,price:10,quoteAt:at('14:00:00'),receivedAt:at('14:00:01'),quoteSource:'eastmoney',limitUpCount:0}]){
  assert.equal(project(r).limitUpCount,null);
 }
});
test('sector missing and wrong-day rows are not zero; partial positive group retains support',()=>{
 const make=(rows,groups,day,meta)=>gate.projectSector('银行',rows,groups,day,meta,date,now,2);
 assert.equal(make([],{},date,{}).ztCount,null);assert.equal(make([],{},date,{}).pct,null);
 assert.equal(make([{name:'银行',pct:4,retrievedAt:now}],{},date,{}).pct,null);
 const a=raw({sector:'银行'}),b=raw({sector:'银行',code:'600001'});
 assert.equal(make([],{银行:[a]},date,{}).ztCount,null);
 assert.equal(make([],{银行:[a,b]},date,{}).ztCount,2);
 assert.equal(make([],{银行:[a,b]},'20261125',{}).ztCount,null);
 const real={name:'银行',pct:0,tradeDate:date,sourceTimestamp:at('15:00:00'),retrievedAt:at('15:01:00')};
 assert.equal(make([real],{},date,{}).pct,0);
});
const auction=(patch={},extra={})=>({date:'20261126',phase:3,amtReliable:true,strong:[{code,auctionAmount:0,auctionPct:4,
 fourteenAuctionEvidence:{code,quoteAt:at('09:25:00'),receivedAt:at('09:25:02'),quoteSource:'eastmoney',amount:3e7,pct:4,...extra}}],...patch});
test('old, non-auction, unbound and missing original amount cannot support auction rules',()=>{
 for(const a of [auction({date:'20261125'}),auction({amtReliable:false}),auction({phase:2}),auction({}, {quoteAt:at('09:30:00')}),auction({}, {amount:undefined}),auction({}, {receivedAt:at('09:24:59')})])
  assert.equal(gate.projectAuction(a,code,date,now),null);
 assert.deepEqual(gate.projectAuction(auction(),code,date,now),{auctionAmount:3e7,auctionPct:4});
 assert.equal(gate.projectAuction(auction({}, {amount:0}),code,date,now).auctionAmount,0);
});
// Use 60 distinct dates rather than duplicating the same date 59 times.
// Sixty exchange sessions, not sixty consecutive calendar dates.
const rows=[];
for(let ms=Date.parse(date+'T00:00:00Z');rows.length<60;ms-=86400000){
 const stamp=new Date(ms),d=stamp.toISOString().slice(0,10);
 if(![0,6].includes(stamp.getUTCDay())&&d!=='2026-09-25'&&!(d>='2026-10-01'&&d<='2026-10-07'))
  rows.unshift({date:d,close:10});
}
const meta=(patch={})=>({targetDate:date,cacheLayer:'source',snapshot:{receivedAt:at('15:20:00')},...patch});
test('postclose Kline rejects lagging, failed or unfinalized data without changing intraday contract',()=>{
 assert.equal(gate.usableKline(rows,meta(),date,now),true);
 assert.equal(gate.usableKline(rows,meta({snapshot:{receivedAt:at('14:59:00')}}),date,now),false);
 assert.equal(gate.usableKline(rows,meta({cacheLayer:'held-after-source-failure'}),date,now),false);
 assert.equal(gate.usableKline(rows.slice(0,59),meta(),date,now),false);
 assert.equal(gate.usableKline(rows.map((r,i)=>i===59?{...r,complete:false}:r),meta(),date,now),false);
 assert.equal(gate.usableKline(rows,meta({snapshot:{receivedAt:at('14:00:00')}}),date,at('14:01:00')),true);
});
test('auction ticks must belong to the same stock and original trading date',()=>{
 const t={code,tradeDate:date,receivedAt:at('09:26:00')};
 assert.equal(gate.projectTicks(t,code,date,now),t);
 assert.equal(gate.projectTicks({...t,tradeDate:'2026-11-25'},code,date,now),null);
 assert.equal(gate.projectTicks({...t,code:'600001'},code,date,now),null);
});
const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
function body(from,to){const a=source.indexOf(from),b=source.indexOf(to,a);assert.ok(a>=0&&b>a);return source.slice(a,b);}
test('real server projection preserves legacy next-plan fields while using raw evidence in fourteen scan',async()=>{
 const S={ztPool:[raw({limitUpCount:undefined})],stocks:[],bigMoney:{items:[]},trendPool:[],sectors:[],ztBySector:{},ztDay:date,auction:auction(),myrules:{date:'2026-11-25',count:9}};
 let captured=null,marks=[],overrideReceipt;
 let clock=now,boundary;
 const DateFixture=class extends Date{static now(){return clock;}};
 const actualRepairPlans=require('../src/strategy/repair-pattern-plan');
 let appendResearchOnly=false;
 const deps={S,measureSession:d=>rows.some(r=>r.date===d),RepairPlans:{...actualRepairPlans,joinRepairCandidates(...args){const rows=actualRepairPlans.joinRepairCandidates(...args);return appendResearchOnly?[...rows,{...rows[0],code:'600001',repairResearchOnly:true}]:rows;}},A:{isJunkName:()=>false,calcProfitRatio:()=>null},capTooSmall:()=>false,buzhangItems:()=>[],latestTradeDate:()=>date,NP:{localDate:()=>date},
  em:{pool:(items,fn)=>Promise.all(items.map(fn))},marketReady:()=>true,emptyWhyOf:()=>'',staleMark:(k,v)=>marks.push(v),
  klineRows:async(key,n,opts)=>{assert.equal(n,60);if(opts?.receipt)opts.receipt.meta=overrideReceipt||deps._klineReadMeta.get(key);return rows;},_klineReadMeta:new Map([[code,meta()]]),sectorOfStock:()=>'银行',
  auctionTicksFor:async()=>{if(boundary)clock=boundary;return null;},lhbMapCached:async()=>new Map(),MYRULES:{DEFAULTS:MR.DEFAULTS,scan:list=>{captured=list;return MR.scan(list);}},
  Date:DateFixture,console:{log(){},error(){}},require:id=>{
   if(id==='./src/core/live-fourteen-evidence')return gate;
   if(id==='./src/core/recommendation-evidence-review')return require('../src/core/recommendation-evidence-review');
   if(id==='./src/core/recommendation-board-risk')return require('../src/core/recommendation-board-risk');
   if(['./src/core/quote-observation-view','./src/core/a-share-calendar','./src/core/limit-reason-evidence'].includes(id))return require('.'+id);
   assert.fail('unexpected projection dependency: '+id);
  }};
 // The production projection now preserves the original quote through this
 // real server wrapper. Load its real implementation and module, not a stub
 // that would erase provenance or weaken the fourteen-rule evidence gate.
 const f=new Function(...Object.keys(deps),body('function reviewSnapshotFields(','\nfunction researchSnapshotFields')+'\n'+
  body('function boardHeight(row) {','\nfunction computeMainline')+'\n'+body('function nextPlanUniverse() {','\nasync function computeNextPlan')+'\n'+body('async function computeMyRules(limitN) {','\n// 竞价分时缓存（按日）')+'\nreturn {nextPlanUniverse,computeMyRules};')(...Object.values(deps));
 const original=S.ztPool[0],projected=f.nextPlanUniverse()[0];
 assert.equal(projected.limitUpCount,null);
 for(const sealAmount of [0,null,undefined,-1]){
  S.ztPool[0]={...original,sealAmount};
  assert.equal(f.nextPlanUniverse()[0].sealAmount,sealAmount===0?0:null);
 }
 S.ztPool[0]=original;
 for(const field of ['code','name','price','sealAmount','floatCap','amount','breakCount'])assert.equal(projected[field],original[field]);
 assert.deepEqual(projected.fourteenRaw,original);assert.notEqual(projected.fourteenRaw,original);
 assert.equal(projected.fourteenRaw.limitUpCount,undefined);
 appendResearchOnly=true;
 assert.equal(f.nextPlanUniverse().length,2);
 assert.equal(projected.quoteAt,null);assert.equal(projected.quoteSource,null);
 assert.equal(projected.receivedAt,original.receivedAt);assert.notEqual(projected.receivedAt,now);
 assert.notEqual(projected.canNotify,true);assert.notEqual(projected.canTrade,true);
 await f.computeMyRules(120);
 assert.equal(captured.length,1,'unreleased appended research must not enter original fourteen-rule scan');
 appendResearchOnly=false;
 assert.equal(captured[0].stock.limitUpCount,null);assert.equal(captured[0].sector.ztCount,null);assert.equal(S.myrules.count,0);
 assert.equal(S.myrules.date,date);assert.equal(S.myrules.canTrade,false);
 const record=S.myrules.all[0];
 assert.equal(record.tradeDate,date);assert.equal(record.evaluatedAt,now);
 assert.equal(record.historyThrough,date);assert.equal(record.historyReceivedAt,at('15:20:00'));
 assert.equal(record.receivedAt,original.receivedAt);assert.equal(record.quoteAt,null);
 assert.equal(record.inputSource,'em');assert.equal(record.items.length,14);
 assert.equal(record.canTrade,false);assert.equal(record.canNotify,false);
 assert.equal(record.minHits,MR.DEFAULTS.minHits);
 const previous=S.myrules;
 for(const patch of [{code:'600001'},{symbol:'600001'},{withdrawn:true},{complete:false},{mock:true},{availableAt:at('15:20:01')}]){
  overrideReceipt=meta({snapshot:{receivedAt:at('15:20:00'),...patch}});
  await f.computeMyRules(120);assert.equal(S.myrules,previous);assert.equal(marks.at(-1),'held');
 }
 for(const end of [at('15:00:00'),at('15:10:00')]){
  clock=end-1;boundary=end;overrideReceipt=meta({snapshot:{receivedAt:clock}});
  await f.computeMyRules(120);assert.equal(clock,end);assert.equal(S.myrules,previous);assert.equal(marks.at(-1),'held');
 }
 clock=now;boundary=null;overrideReceipt=null;
 deps._klineReadMeta.set(code,meta({cacheLayer:'held-after-source-failure'}));
 await f.computeMyRules(120);assert.equal(S.myrules,previous);assert.equal(marks.at(-1),'held');
 // A later same-code source must not lend funds or quote identity to an older pool row.
 S.stocks=[{code,name:'同股较新快照',price:11,quoteAt:now,receivedAt:now,quoteSource:'eastmoney',mainInflow:5e7}];
 const missingClock=f.nextPlanUniverse()[0];
 assert.equal(missingClock.quoteAt,null);assert.equal(missingClock.quoteSource,null);
 assert.equal(missingClock.receivedAt,original.receivedAt);assert.equal(missingClock.price,original.price);
 assert.deepEqual(missingClock.fourteenRaw,original);
 assert.equal(missingClock.planFunds,null);
 const dated={...original,quoteAt:at('15:00:00'),quoteSource:'eastmoney'};S.ztPool=[dated];
 const datedProjection=f.nextPlanUniverse()[0];
 assert.equal(datedProjection.quoteAt,dated.quoteAt);assert.equal(datedProjection.quoteSource,dated.quoteSource);
 assert.equal(datedProjection.receivedAt,dated.receivedAt);assert.notEqual(datedProjection.quoteAt,dated.receivedAt);
 assert.notEqual(datedProjection.quoteAt,now);assert.deepEqual(datedProjection.fourteenRaw,dated);
 const closing={...dated,priceBasis:'unadjusted',receivedAt:at('15:00:02')};
 const measured={...closing,mainInflow:0,mainPct:0,fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',
  fundsUnit:'CNY',fundsSourceTimestamp:closing.quoteAt,fundsRetrievedAt:closing.receivedAt};
 S.ztPool=[closing];S.stocks=[measured];
 assert.equal(f.nextPlanUniverse()[0].planFunds.amount,0);
 for(const change of [{quoteAt:at('15:00:01')},{price:10.01},{fundsSourceTimestamp:null},{fundsRetrievedAt:at('15:00:16')},
  {fundsConflict:true},{fundsSource:'ths',fundsMethod:'vendor-active-order-estimate'}]){
  S.stocks=[{...measured,...change}];
  assert.equal(f.nextPlanUniverse()[0].planFunds,null,JSON.stringify(change));
 }
 S.stocks=[{...measured,mainInflow:1e7,mainPct:4}];
 S.ztPool=[measured];
 assert.equal(f.nextPlanUniverse()[0].planFunds,null,'same-tick disagreement cannot replace a real zero');
 S.ztPool=[{...closing,fundsRetracted:true}];
 assert.equal(f.nextPlanUniverse()[0].planFunds,null,'same-tick fallback cannot revive a withdrawn receipt');
});

test('explicit imported, artificial or conflicting pool receipts never restore the exclusion gate',()=>{
 for(const patch of [{imported:true},{fixture:true},{sourceConflict:true},{mode:'replay'},{factEvidence:{...raw().factEvidence,mode:'simulation'}}]){
  const stock=project(raw(patch));
  assert.equal(stock.limitUpCount,null);
  assert.equal(rule(stock,11).unknown,true);
 }
});
test('same-day but preclose receipts cannot be promoted to the closing stock observation',()=>{
 const before=at('14:59:59');
 const pool=raw({receivedAt:before,factEvidence:{...raw().factEvidence,observedAt:before}});
 assert.equal(project(pool).limitUpCount,null);
 assert.equal(gate.projectStock({code,name:pool.name,fourteenRaw:pool},date,before).limitUpCount,1);
 const q={code,name:'报价',price:10,quoteSource:'eastmoney',quoteAt:before,receivedAt:before,amount:1e8};
 assert.equal(project(q).price,null);
 assert.equal(gate.projectStock({code,name:q.name,fourteenRaw:q},date,before).price,10);
 assert.equal(project({...q,quoteAt:at('15:00:00'),receivedAt:at('15:00:01')}).price,10);
});
test('auction and stock reject explicit quote identity conflict, import markers and unsupported providers',()=>{
 for(const patch of [{quoteSource:'synthetic-fixture'},{quoteSource:'unknown-provider'},{sourceConflict:true},{imported:true},
 {quoteProvider:'tencent'},{tradeDate:'2026-11-25'},{mode:'readOnlyBackup'}]){
  assert.equal(gate.projectAuction(auction({},patch),code,date,now),null,JSON.stringify(patch));
  const q={code,name:'报价',price:10,quoteSource:'eastmoney',quoteAt:at('15:00:00'),receivedAt:at('15:00:01'),...patch};
  assert.equal(project(q).price,null,JSON.stringify(patch));
 }
 assert.equal(gate.projectAuction(auction({}, {canTrade:false}),code,date,now).auctionAmount,3e7);
});
test('a complete market review union does not establish a complete sector below the positive threshold',()=>{
 const one=raw({sector:'银行'}),m={providerComplete:true,tradeDate:date};
 assert.equal(gate.projectSector('银行',[],{银行:[one]},date,m,date,now,2).ztCount,null);
 assert.equal(gate.projectSector('银行',[{name:'银行',pct:9,tradeDate:date,sourceTimestamp:at('15:00:00'),retrievedAt:at('15:01:00'),imported:true}],{},date,m,date,now,2).pct,null);
});
test('auction capture carries original provenance flags into its dedicated receipt',()=>{
 assert.ok(/fourteenAuctionEvidence:\s*\{\s*\.\.\.reviewSnapshotFields\(s\)/.test(source));
});

test('fourteen input adapter rejects duplicate, future, reversed, invalid and explicitly revoked bar observations',()=>{
 for(const change of [
  a=>{a[1].date=a[0].date;},a=>{a[5].date='2026-11-27';},
  a=>{[a[1],a[2]]=[a[2],a[1]];},a=>{a[8].date='2026-02-30';},
  a=>{a[7].close=null;},a=>{a[9].revoked=true;},a=>{a[8].simulated=true;}
 ]){
  const a=rows.map(r=>({...r}));change(a);
  assert.equal(gate.usableKline(a,meta(),date,now),false);
 }
 assert.equal(gate.usableKline(rows,meta(),date,now),true);
});

test('post-close analysis binds its exact daily receipt and cannot feed a scan or backdate a later calculation',async()=>{
 const bars=rows.map(x=>({...x,open:10,high:10,low:10,pct:0,volume:100,turnover:1}));
 bars.at(-1).close=11;bars.at(-1).high=11;
 const receivedAt=at('15:25:00'),quoteAt=at('15:15:00');
 const history={code,rows:bars,src:'em',adjust:'qfq',frequency:'1d',volumeUnit:'lots',sharesPerLot:100,receivedAt};
 const quote={code,tradeDate:date,quoteAt,receivedAt:at('15:20:00'),quoteSource:'tencent',priceBasis:'unadjusted',price:11,preClose:10};
 const quoteRecordId=require('../src/core/quote-observation-view').quoteRecordId(quote);
 quote.quoteRecordId=quoteRecordId;
 const volumeStats={status:'close',tradeDate:date,quoteAt,historyReceivedAt:receivedAt,historySource:'em',historyThrough:bars.at(-2).date};
 const later={code,tradeDate:date,quoteAt,quoteRecordId,computedAt:now,retrospective:true,canTrade:false,canNotify:false,volumeStats};
 const review=(q={},h={},a)=>gate.closeReview(code,'测试', {...history,...h},{...quote,closeReview:later,...q},now,a);
 const sessionReceipt={targetDate:date,cacheLayer:'source',snapshot:history};
 assert.equal(gate.usableKline(bars,sessionReceipt,date,now),true);
 const closed=bars.map(r=>({...r}));
 closed.at(-4).date='2026-11-22';
 assert.equal(gate.usableKline(closed,sessionReceipt,date,now),false);
 assert.equal(review({},{rows:closed}).status,'unavailable');
 const holiday=d=>d!=='2026-11-23';
 assert.equal(gate.usableKline(bars,sessionReceipt,date,now,holiday),false);
 assert.equal(gate.closeReview(code,'测试',history,quote,now,null,holiday).status,'unavailable');
 const r=review();
 assert.equal(r.status,'available',r.reason);
 assert.equal(r.quoteRecordId,quoteRecordId);
 assert.equal(r.retrospective,true);assert.deepEqual([r.canTrade,r.canNotify,r.canTrain],[false,false,false]);
 assert.equal(r.items.length,14);assert.equal(r.items[10].unknown,true);assert.equal(r.pass,false);
 assert(r.profitRatio>0.8);assert.equal(r.items[9].ok,false);
 assert.equal(review({},{rows:bars.map(b=>({...b,turnover:null}))}).items[9].ok,true);
 for(const patch of [{code:'600001'},{tradeDate:'2026-11-25'},{price:10},{quoteRecordId:'foreign'},
  {sourceConflict:true},{preClose:9.98},{closeReview:null,volumeStats},
  ...[{code:'600001'},{computedAt:receivedAt-1},{computedAt:now+1},{quoteRecordId:'foreign'},
    {canNotify:true},{canTrade:true},{retrospective:false},{volumeStats:{...volumeStats,historySource:'tx'}},
    {volumeStats:{...volumeStats,historyReceivedAt:receivedAt-1}}].map(x=>({closeReview:{...later,...x}}))]){
  assert.equal(review(patch).status,'unavailable');
 }
 for(const patch of [{code:null},{symbol:'600001'},{code:'600001'},{receivedAt:now+1},{complete:false},{withdrawn:true},
  {adjust:'unadjusted'},{rows:[{...bars[0],code:'600001'},...bars.slice(1)]}])
  assert.equal(review({},patch).status,'unavailable');
 const poolEvidence={source:'em',scope:'eastmoney-limit-up-pool',tradeDate:date,requestedDay:date,receivedAt,reportedCount:1,returnedCount:1,uniqueCount:1};
 const board=raw({price:11,receivedAt,poolEvidence,canTrade:false,canNotify:false,heldRecord:true,limitUpCount:2});
 const meta={tradeDate:date,source:'eastmoney',receivedAt,totalCount:1,providerComplete:true,status:'retained'};
 // A later day's original price is never a substitute for the closing
 // quote. Only individually evidenced inputs can be inspected, never a verdict.
 const next=at('10:00:00')+86400000;
 const nextQuote={...quote,tradeDate:'2026-11-27',quoteAt:next,receivedAt:next+20,floatCap:7e9,price:20};
 nextQuote.quoteRecordId=require('../src/core/quote-observation-view').quoteRecordId(nextQuote);
 const previousInputs=(q=nextQuote,b=board)=>gate.closeReview(code,'今日名称',history,q,next+40,{meta,rows:[b]});
 const partial=previousInputs();
 assert.equal(partial.status,'unavailable');assert.equal(partial.canNotify,false);
 const facts=partial.archivedInputs;
 assert.equal(facts.items.length,14);assert.equal(facts.board.limitUpCount,2);assert.equal(facts.items[10].val,2);
 assert.equal(facts.items[0].unknown,true);assert.equal(facts.items[1].unknown,true);
 assert.equal(facts.tradeDate,date);assert.equal(facts.receivedAt,history.receivedAt);
 for(const k of ['hits','pass','verdict','canTrain','price'])assert.equal(Object.hasOwn(facts,k),false);
 for(const patch of [{price:99},{code:'600002'},{quoteAt:next+100},{sourceConflict:true}])
  assert.equal(previousInputs({...nextQuote,...patch}).archivedInputs,undefined);
 for(const patch of [{price:12},{code:'600002'},{receivedAt:next},{name:''},{sourceConflict:true}])
  assert.equal(previousInputs(nextQuote,{...board,...patch}).archivedInputs,undefined);
 const boardReview=(changes={},other={})=>review({},{},{rows:[{...board,...changes}],meta,...other});
 const full=boardReview();
 const {fourteenView}=await import('../public/nova/muse-wiring-batch10.mjs');
 const {recheckFourteen}=await import('../public/nova/muse-fourteen-recheck.mjs');
 const {payloadRejection}=await import('../public/nova/muse-wiring-state.mjs');
 for (const review of [r,full,boardReview({limitUpCount:4,streak:4})]) {
  const payload=JSON.parse(JSON.stringify({code,fourteenReview:review}));
  assert.equal(payloadRejection(payload),null);
  const view=fourteenView(payload,{code}),check=recheckFourteen(payload,{code});
  assert.equal(view.state,'partial');assert.equal(view.judged,review.known,JSON.stringify(view.items));
  assert.equal(check.judged,review.known,JSON.stringify(check));
  assert.equal(check.hit,review.hits);
  for (const x of review.items)assert.equal(view.items[x.i-1].label,x.unknown?'未判定':x.ok?'满足':'未满足');
  for(const patch of [{denied:true},{error:'failure'},{revoked:true},{OK:false}]) {
    const bad=structuredClone(payload);Object.assign(bad.fourteenReview.items[0],patch);
    assert.ok(payloadRejection(bad));
  }
  assert.ok(payloadRejection({...payload,ok:false}));
  payload.fourteenReview.items[1].branches[0][0].val=100;
  assert.equal(fourteenView(payload,{code}).items[1].unknown,true);
  assert.equal(recheckFourteen(payload,{code}).items[1].recomputed,'unknown');
 }
 assert.equal(full.board.retained,true);assert.equal(full.items[8].ok,false);assert.equal(full.items[8].unknown,undefined);
 assert.equal(full.items[10].ok,true);assert.equal(full.board.breakCount,0);
 for(const [patch,other] of [[{price:12}],[{code:'600001'}],[{sourceTradeDate:'2026-11-25'}],[{mock:true}],
   [{streak:1}],[{streak:0}],[{streak:3,streakCont:false}],[{streak:2.5}],[{streak:'8'}],[{poolEvidence:{...poolEvidence,reportedCount:2}}],[{sourceConflict:true}],[{clsObservation:{price:9}}],
   [{},{rows:[board,board]}],[{},{meta:{...meta,providerComplete:false}}]]){
   const x=boardReview(patch,other);
   assert.equal(x.board,null);assert.equal(x.items[8].unknown,true);assert.equal(x.items[10].unknown,true);
 }
 // The original EM adapter maps lbc and zttj.days separately. A valid
 // eight-day window can end with only two consecutive boards (002045).
 for(const days of [2,3,8]){
  const x=boardReview({streak:days});
  assert.equal(x.board?.limitUpCount,2);
  assert.equal(x.board.windowDays,days);
  assert.equal(x.items[8].val.brk,0);
  assert.equal(x.items[8].val.lb,2);
  assert.equal(x.items[10].val,2);
  assert.equal(x.items[10].ok,true);
 }
 assert.equal(boardReview({streak:8,limitUpCount:null}).items[10].unknown,true);
 assert.equal(boardReview({streak:8,breakCount:null}).items[8].unknown,true);
 assert.equal(boardReview({streak:null}).board.windowDays,null);
 assert.equal(boardReview({limitUpCount:0}).items[10].unknown,true);
 // One confirmed source still has an aggregate totalCount of null. Only the
 // nested provider receipt can attest this pool's completeness.
 const paired={...poolEvidence,reportedCount:2,returnedCount:2,uniqueCount:2};
 const pair=[code,'600001'].map((c,i)=>raw({code:c,name:'名称'+i,sector:'行业',price:11+i,receivedAt,
  poolEvidence:paired,factEvidence:{kind:'provider-limit-up-pool-record',source:'em',tradeDate:date,observedAt:receivedAt},
  canTrade:false,canNotify:false}));
 const merged=require('../src/core/limit-review-pool').mergeLimitReviewPools({
  eastmoneyRows:pair,eastmoneyMeta:{receivedAt,totalCount:2},tradeDate:date});
 assert.equal(merged.meta.source,'eastmoney');assert.equal(merged.meta.totalCount,null);
 const {rows:reviewRows,meta:mergedMeta}=merged;
 const observed=review({},{},merged);
 assert.equal(observed.board?.industry?.members.length,2);
 assert.equal(observed.board.industry.scope,'eastmoney-limit-up-pool');
 const ready=require('../src/core/limit-review-pool').buildLimitReviewPool(pair,{providerMeta:{receivedAt,totalCount:2},tradeDate:date});
 assert.equal(review({},{},ready).board?.industry?.members.length,2);
 assert.equal(review({},{},{...merged,meta:{...merged.meta,sources:[{...merged.meta.sources[0],status:'unavailable'}]}}).board,null);
 assert.equal(observed.board.strategySector,null);assert.equal(observed.items[4].unknown,true);
 const mapped=pair.map(x=>({...x,sector:'原策略题材'}));
 const mappedProof={...merged,groups:{原策略题材:mapped},groupDay:date};
 const grouped=review({},{},mappedProof);
 assert.equal(grouped.board.strategySector.threshold,MR.DEFAULTS.secZtMin);
 assert.deepEqual(grouped.board.strategySector.members.map(x=>x.code),[code,'600001']);
 assert.equal(grouped.items[4].val.zt,2);assert.equal(grouped.items[4].ok,true);
 assert.deepEqual([grouped.canTrade,grouped.canNotify,grouped.canTrain],[false,false,false]);
 for(const patch of [
  {groups:{原策略题材:[mapped[0],mapped[0]]}},{groupDay:'2026-11-25'},
  {groups:{原策略题材:mapped,另一题材:[mapped[0]]}},
  ...[{factEvidence:null},{factEvidence:{...mapped[1].factEvidence,observedAt:receivedAt+1}},
   {price:12.01},{sector:'别组'},{name:'另一证券'},{strategyExcluded:true},
   {poolEvidence:{...paired,reportedCount:1}},{receivedAt:receivedAt-1},{knownAt:now+1},
   {sourceConflict:true},{code:'600002'}].map(x=>({groups:{原策略题材:[mapped[0],{...mapped[1],...x}]}})),
  {rows:[reviewRows[0],{...reviewRows[1],mock:true}]},
  {rows:[reviewRows[0],{...reviewRows[1],sourceTradeDate:'2026-11-25'}]},
  {meta:{...mergedMeta,status:'retained'}}
 ]){
  const unsafe=review({},{},{...mappedProof,...patch});
  assert.equal(unsafe.board?.strategySector??null,null);
  assert.equal(unsafe.items[4].unknown,true);
 }
 assert.equal(review({},{},{...merged,meta:{...mergedMeta,sources:[...mergedMeta.sources,mergedMeta.sources[0]]}}).board,null);
 const one=review({},{},{...mappedProof,groups:{原策略题材:[mapped[0]]}});
 assert.equal(one.board.strategySector.ztCount,null);assert.equal(one.items[4].unknown,true);
 assert.equal(review({},{},{...merged,rows:reviewRows.map(x=>({...x,sector:'未知'}))}).board.industry,null);
});

test('seat facts require completed, matching dated receipts; no future or unpublished seats',()=>{
 const receivedAt=at('15:30:00'),source='eastmoney',sourceTradeDate=date;
 const value={source,sourceTradeDate,receivedAt,whale:false,netBuy:0};
 const seat=(patch={},batch={})=>gate.seatEvidence(Object.assign(new Map([[code,{...value,...patch}]]),{
   lhbEvidence:{source,sourceTradeDate,receivedAt,requestedDate:date,complete:true,...batch}
 }),code,date,now);
 assert.deepEqual(seat(),value);
 for(const patch of [{receivedAt:now+1},{sourceTradeDate:'2026-11-27'},{code:'600001'},{sourceConflict:true},{source:'unknown'}])
  assert.equal(seat(patch),null);
 for(const batch of [{complete:false},{requestedDate:'2026-11-25'},{receivedAt:receivedAt+1}])assert.equal(seat({},batch),null);
});

test('intraday fourteen-condition inputs expire by provider time while the independent auction remains a separate observation',()=>{
 const priceAt=at('10:00:00');
 const read=(age,patch={})=>gate.projectStock({code,fourteenRaw:{code,quoteSource:'tencent',price:10,
   receivedAt:priceAt+age,quoteAt:priceAt,amount:2e7,priceBasis:'unadjusted',...patch}},date,priceAt+age);
 assert.equal(read(600000).price,10);assert.equal(read(600001).price,null);
 assert.equal(read(15001,{quoteSourceConflict:true}).price,null);
});

test('dated order archive supplements only a matching settled daily observation, never ranking or training',()=>{
 const receivedAt=at('15:30:00'),checked=at('16:00:00');
 const history={code,src:'tx',frequency:'1d',adjust:'qfq',receivedAt:at('15:40:00'),volumeUnit:'lots',sharesPerLot:100,
  amountUnit:'CNY',amountMethod:'close-times-volume-estimate',rows:[{date,open:9,high:10,low:9,close:10,volume:100000,amount:1e8,turnover:null}]};
 const bar={...require('../src/core/stock-measurements').dailyBar(history.rows[0],history),period:'day',periodComplete:true};
 const row=raw({price:10,floatCap:5e9,turnover:2,amount:99e6,receivedAt,canTrade:false,canNotify:false,
  poolEvidence:{source:'em',scope:'eastmoney-limit-up-pool',tradeDate:date,requestedDay:date,receivedAt,reportedCount:1,returnedCount:1,uniqueCount:1}});
 const meta={tradeDate:date,source:'eastmoney',receivedAt,totalCount:1,providerComplete:true};
 const check=(h=history,b=bar,r=row,m=meta)=>gate.archivedDailyMeasures(code,h,b,{rows:[r],meta:m},checked);
 const before=JSON.stringify({history,bar,row,meta}),proof=check();
 assert.ok(proof);assert.equal(proof.volumeShares,10000000);assert.equal(proof.amountYuan,99e6);
 assert.equal(proof.turnover,2);assert.equal(proof.availableAt,history.receivedAt);
 assert.equal(proof.canNotify||proof.canTrade||proof.canTrain,false);
 for(const patch of [{code:'000001'},{code:null},{receivedAt:checked+1},{adjust:'hfq'},{src:'ths'},{withdrawn:true}]){
  assert.equal(check({...history,...patch}),null);
 }
 for(const patch of [{volumeShares:100000},{periodComplete:false},{date:'2026-11-25'},{turnover:0},{close:11}]){
  assert.equal(check(history,{...bar,...patch}),null);
 }
 for(const patch of [{src:'cls'},{symbol:'600001'},{sourceDateStatus:'unknown'},{turnover:null},{turnover:1.99},{amountUnit:'USD'},{amountMethod:'estimate'},{knownAt:receivedAt+1},{amountYuan:1},
  {floatCapUnit:'wan'},{turnoverUnit:'ratio'},{receivedAt:checked+1},{retracted:true},{poolEvidence:null}]){
  assert.equal(check(history,bar,{...row,...patch}),null);
 }
 assert.equal(check(history,bar,row,{...meta,providerComplete:false}),null);
 assert.equal(gate.archivedDailyMeasures(code,history,bar,{rows:[row,row],meta},checked),null);
 assert.equal(JSON.stringify({history,bar,row,meta}),before);
});

function supplementalFixture({dailyTurnover=null,dailyAmount=null}={}){
 const history={code,src:'tx',frequency:'1d',adjust:'qfq',receivedAt:at('15:20:00'),volumeUnit:'lots',sharesPerLot:100,
  amountUnit:'CNY',amountMethod:dailyAmount==null?'close-times-volume-estimate':'reported',
  rows:[{date,open:9,high:10,low:9,close:10,volume:100000,amount:dailyAmount??1e8,turnover:dailyTurnover}]};
 const bar={...require('../src/core/stock-measurements').dailyBar(history.rows[0],history),period:'day',periodComplete:true};
 const row={symbol:'sh600000',date,open:'9.00',high:'10.00',low:'9.00',last:'10.00',volume:'100000',amount:'99000000.00',turnover:'2.00'};
 const sample={source:'ashareapi',scope:'historical-research',tier:'free',upstream:'multi',receivedAt:at('15:30:00'),rows:[row]};
 const receivedAt=at('15:19:00');
 const poolRow=raw({price:10,floatCap:5e9,turnover:2,amount:99e6,receivedAt,canTrade:false,canNotify:false,
  poolEvidence:{source:'em',scope:'eastmoney-limit-up-pool',tradeDate:date,requestedDay:date,receivedAt,
   reportedCount:1,returnedCount:1,uniqueCount:1}});
 const meta={tradeDate:date,source:'eastmoney',receivedAt,totalCount:1,providerComplete:true};
 const pool=gate.archivedDailyMeasures(code,history,bar,{rows:[poolRow],meta},now);
 return {history,bar,row,sample,pool};
}

test('supplemental daily review emits only bounded display fields for a matching receipt',()=>{
 const {history,bar,row,sample,pool}=supplementalFixture();
 sample.rows=[{...row,symbol:'sz000586'},{...row,date:'2026-11-25'},row];
 const before=JSON.stringify({history,bar,sample,pool});
 assert.deepEqual(gate.supplementalDailyReview(code,history,bar,pool,sample,now),{
  code,tradeDate:date,historyReceivedAt:history.receivedAt,receivedAt:sample.receivedAt,
  source:'ashareapi',scope:'historical-research',volumeBasis:'lots',turnover:2,turnoverStatus:'check',amountStatus:'same',
  canTrade:false,canNotify:false,canTrain:false});
 assert.equal(JSON.stringify({history,bar,sample,pool}),before);
});

test('supplemental daily review keeps the measured share or lot basis and isolates amount disagreements',()=>{
 const {history,bar,row,sample,pool}=supplementalFixture();
 const check=patch=>gate.supplementalDailyReview(code,history,bar,pool,{...sample,rows:[{...row,...patch}]},now);
 assert.equal(check({volume:'10000000'}).volumeBasis,'shares');
 const discrepancy=check({amount:'200000000'});
 assert.equal(discrepancy.turnover,2);
 assert.equal(discrepancy.amountStatus,'different');
 assert.equal(check({amount:null}).amountStatus,'unchecked');
 for(const patch of [{volume:'10000'},{volume:'0'},{volume:null},{amount:'0'},{amount:'990000'},
  {volume:'10000000000000000000'},{volumeUnit:'shares'},{amountUnit:'USD'},{turnoverUnit:'ratio'}])
  assert.equal(check(patch),null);
});

test('supplemental daily review uses original turnover and amount before aligned pool figures',()=>{
 const {history,bar,row,sample,pool}=supplementalFixture({dailyTurnover:2.01,dailyAmount:98e6});
 const check=(patch,measures=pool)=>gate.supplementalDailyReview(code,history,bar,measures,{...sample,rows:[{...row,...patch}]},now);
 assert.equal(check({}).turnoverStatus,'different');
 assert.equal(check({}).turnover,null);
 assert.equal(check({turnover:'2.014',amount:'98000000'}).turnoverStatus,'check');
 assert.equal(check({amount:'98000000'}).amountStatus,'same');
 assert.equal(check({turnover:null}).turnoverStatus,'missing');
 assert.equal(check({turnover:null}).turnover,null);
 const uncorroborated=supplementalFixture();
 for(const patch of [{code:'600001'},{tradeDate:'2026-11-25'},{historyReceivedAt:now},{price:9},{receivedAt:now+1},{sourceConflict:true}]){
  const review=gate.supplementalDailyReview(code,uncorroborated.history,uncorroborated.bar,{...uncorroborated.pool,...patch},sample,now);
  assert.equal(review.turnoverStatus,'reported');
  assert.equal(review.amountStatus,'unchecked');
 }
});

test('supplemental daily review rejects mismatched identity, unconfirmed source, duplicates and unfinished clocks',()=>{
 const {history,bar,row,sample,pool}=supplementalFixture();
 const check=(s=sample,h=history,b=bar,clock=now)=>gate.supplementalDailyReview(code,h,b,pool,s,clock);
 for(const patch of [{source:'unknown'},{tier:'pro'},{upstream:'tencent'},{scope:'live'},{mock:true},{receivedAt:now+1},
  {receivedAt:at('15:09:59')},{knownAt:now},{rows:[row,row]},{rows:Array(11).fill(row)},{rows:[{...row,date:'2026-11-27'}]},
  {rows:[{...row,date:'2026-11-25'}]},{rows:[{...row,symbol:'sz600000'}]},{rows:[{...row,symbol:'600000'}]},
  {rows:[{...row,sourceConflict:true}]},{rows:[{...row,finalized:false}]},{rows:[{...row,receivedAt:at('15:09:59')}]}])
  assert.equal(check({...sample,...patch}),null);
 for(const patch of [{code:'600001'},{src:'ths'},{adjust:'hfq'},{receivedAt:at('15:09:59')},{finalized:false},
  {volumeUnit:null},{rows:[{...history.rows[0],finalized:false}]},{rows:[history.rows[0],history.rows[0]]}])
  assert.equal(check(sample,{...history,...patch}),null);
 for(const patch of [{periodComplete:false},{finalized:false},{period:'month'},{code:'600001'},{open:8},
  {volumeShares:100000},{turnover:0},{sourceConflict:true},{amountConflict:true}])
  assert.equal(check(sample,history,{...bar,...patch}),null);
 assert.equal(check(sample,history,bar,at('15:10:00')),null);
});

test('supplemental daily review rejects provider price disagreements and malformed decimals',()=>{
 const {history,bar,row,sample,pool}=supplementalFixture();
 for(const patch of [{open:'9.01'},{last:'10.01'},{low:'8.99'},{high:'10.01'},{last:'10.000000000000000001'},
  {volume:100000},{open:'9.00\n'},{turnover:false},{turnover:'-1'},{turnover:'NaN'},{turnover:'Infinity'},
  {turnover:'2e0'},{turnover:'2%'},{amount:'99,000,000'},{amount:' 99000000'}])
  assert.equal(gate.supplementalDailyReview(code,history,bar,pool,{...sample,rows:[{...row,...patch}]},now),null);
});

function settledPair(options){
 const {history}=supplementalFixture(options);
 history.rows.unshift({...history.rows[0],date:'2026-11-25',close:9});
 const session=d=>!['2026-11-21','2026-11-22'].includes(d);
 const bar=require('../src/core/stock-measurements').chartSeries(history,{code,session,now}).rows.at(-1);
 const row={quoteSource:'tencent',code,tradeDate:date,priceBasis:'unadjusted',quoteMode:'public-live-unverified',
  quoteAt:at('15:14:00'),receivedAt:at('15:14:04'),price:10,preClose:9,low:9,open:9,high:10,volumeUnit:'lots',
  volume:100000,amountMethod:'reported',amount:99e6,amountUnit:'CNY',turnover:2,floatCap:5e9};
 const batch={rows:[row],at:at('15:14:05'),snapshotVersion:'a'.repeat(64)};
 const check=(patch={},h=history,b=bar,p={},clock=now,s=session)=>
  gate.marketCloseMeasures(code,h,b,{...batch,rows:[{...row,...patch}],...p},clock,s);
 return {history,bar,row,batch,check};
}
test('market close reconciles original amount and turnover independently without replacing estimated history',()=>{
 const {history,bar,batch,check}=settledPair();
 const before=JSON.stringify({history,bar,batch});
 const result=check();
 assert.equal(bar.amountStatus,'estimate');assert.equal(bar.amountYuan,null);
 assert.equal(result.amountStatus,'within');assert.equal(result.amountYuan,99e6);
 assert.equal(result.turnoverStatus,'consistent');assert.equal(result.recomputedTurnover,2);
 assert.match(result.quoteRecordId,/^[a-f0-9]{64}$/);
 assert.equal(result.snapshotVersion,batch.snapshotVersion);
 assert.equal(result.availableAt,history.receivedAt);
 assert.equal(check({},history,bar,{at:at('15:22:00')}).availableAt,at('15:22:00'));
 assert.equal(result.retrospective,true);
 for(const key of ['canTrade','canTrain','canNotify'])assert.equal(result[key],false);
 assert.equal(JSON.stringify({history,bar,batch}),before);
 const off=check({turnover:0});assert.equal(off.turnover,0);assert.equal(off.turnoverStatus,'different');
 assert.equal(off.amountStatus,'within');assert.equal(check({amount:1}).amountStatus,'review');
 assert.equal(check({amount:0}).amountStatus,'review');
 assert.equal(check({floatCap:null}).turnoverStatus,'unknown');
 assert.equal(check({amountUnit:'USD'}).amountStatus,'unusable');
 assert.equal(check({amountMethod:'estimate'}).amountYuan,null);
 assert.equal(check({amountConflict:true}).amountYuan,null);
 assert.equal(check({turnoverConflict:true}).turnover,null);
 assert.equal(check({turnoverUnit:'ratio'}).turnover,null);
 assert.equal(check({turnover:null,amount:null}),null);
 const conflict=settledPair({dailyTurnover:1,dailyAmount:98e6}).check();
 assert.equal(conflict.amountStatus,'different');assert.equal(conflict.turnoverStatus,'different');
});
test('market close blocks wrong clocks, unbound publication, identities, sessions and inconsistent quantity or prices',()=>{
 const {history,bar,row,check}=settledPair();
 for(const patch of [{quoteSource:'sina'},{quoteAt:at('14:59:59')},{receivedAt:at('15:13:59')},
  {quoteAt:at('15:14:07')},{tradeDate:'2026-11-25'},{mock:true},{retracted:true},{sourceConflict:true},
  {suspended:true},{symbol:'000586'},{quoteMode:'replay'},{volume:10},{volumeUnit:'shares'},{price:9},
  {priceBasis:'qfq'},{high:11},{preClose:8},{volumeShares:5},{code:'000586'},{quoteRecordId:'b'.repeat(64)}])
  assert.equal(check(patch),null,JSON.stringify(patch));
 for(const publication of [{at:at('15:14:02')},{at:now+1},{rows:[row,row]},{snapshotVersion:'bad'}])
  assert.equal(check({},history,bar,publication),null);
 assert.equal(check({},history,bar,{},now,()=>false),null);
 for(const h of [{code:'000586'},{receivedAt:at('15:09:59')},{receivedAt:now+1},{adjust:'bfq'},
  {receivedAt:now+86400000},{src:'ths'},{mock:true},{rows:[history.rows[1]]}])
  assert.equal(check({},{...history,...h},bar,{},now+86400000*(h.receivedAt===now+86400000)),null);
 for(const changed of [{periodComplete:false},{adjustedPreviousClose:10},{volume:4,volumeShares:400},
  {code:'000586'},{date:'2026-11-25'}])assert.equal(check({},history,{...bar,...changed}),null);
});

test('later retrieval retains true availability and never certifies the original batch',async()=>{
 const {bar,history,row}=settledPair(),late=now+86400000;
 const h={...history,receivedAt:late},q={...row,receivedAt:late-1,canTrade:false,canNotify:false};
 const read=(change={},data=h)=>gate.delayedCloseMeasures(code,data,bar,[{...q,...change}],late,()=>true);
 const m=read();
 assert.equal(m.availableAt,late);assert.equal(m.delayedReceipt,true);
 assert.equal(m.publishedAt,undefined);assert.equal(m.snapshotVersion,undefined);
 assert.equal(gate.marketCloseMeasures(code,h,bar,{rows:[q],at:late,snapshotVersion:'a'.repeat(64)},late,()=>true),null);
 for(const bad of [{price:9.8},{tradeDate:'2026-11-25'},{receivedAt:late+1},{canTrade:true},{canNotify:true},{mock:true},{retracted:true},{volume:500}]){
  assert.equal(read(bad),null,JSON.stringify(bad));
 }
 const {evaluateClose,closeQuery}=require('../src/strategy/research36-close');
 const {strategy36View}=await import('../public/nova/muse-wiring-batch10.mjs');
 const query=closeQuery(new URLSearchParams({date,symbol:code}));
 const focus={focusBar:bar,closeMeasures:m};
 const result=evaluateClose(query,focus,late);
 assert.equal(result.evaluations.length,36);assert.equal(result.canTrain,false);
 const view=strategy36View({ok:true,result},{code,date});
 assert.equal(view.state,'ready');
 assert.deepEqual(view.evaluations.find(e=>e.id==='turnover').checks.map(c=>c.pass),[false,true,true]);
 assert.equal(evaluateClose({...query,basis:'szse-turnover'},focus,late),null);
 assert.equal(evaluateClose(query,focus,late-1),null);
 for(const text of ['date=2026-02-30&symbol=600000','symbol=600000','symbol=600000&date=2026-11-26&basis=szse-turnover',
  'symbol=600000&date=2026-11-26&symbol=600001','symbol=000001&date=2026-11-26&basis=unknown']){
  assert.equal(closeQuery(new URLSearchParams(text)),null);
 }
});
test('dated statement supplements are bound to their original revision, without backdating receipts',async()=>{
 const {parseFinancials}=require('../src/core/public-stock-financials');
 const {getCatalog}=require('../src/strategy/research36');
 const {evaluateClose}=require('../src/strategy/research36-close');
 const {closeCardCheck}=await import('../public/nova/close-card-check.mjs');
 const {bar,history,row}=settledPair(),late=now+86400000;
 const m=gate.delayedCloseMeasures(code,{...history,receivedAt:late},bar,
  [{...row,receivedAt:late-1,canTrade:false,canNotify:false}],late,()=>true);
 function report(update){
  const period=parseFinancials(JSON.stringify({success:true,result:{data:[{
   SECURITY_CODE:code,SECUCODE:code+'.SH',CURRENCY:'CNY',REPORT_DATE:'2026-09-30',
   NOTICE_DATE:'2026-10-30',UPDATE_DATE:update,ROEJQ:12
  }]}}),{symbol:code,kind:'period',receivedAt:late});
  return evaluateClose({code,date},{focusBar:bar,closeMeasures:m},late,null,null,
    {financials:{source:period.source,symbol:code,datasets:{period}}});
 }
 const result=report('2026-10-31');
 assert.equal(result.statementEvidence.roePct.availableAt,late);
 assert.equal(report('2026-11-27').statementEvidence,undefined);
 const display=()=>closeCardCheck('C29',{'/api/research/strategy36':{ok:true,catalog:getCatalog(),result}},{code,date});
 assert.ok(display().some(line=>line.includes('事后取得，仅供复盘')),display()[0]);
 result.statementEvidence.roePct.updatedDate='2026-11-27';
 assert.match(display()[0],/未采信/);
});

test('the same fourteen-rule board shares in-flight work and releases on failure',async()=>{
 const state={},other={};
 let runs=0;
 const start=async()=>{runs++;throw Error('provider unavailable')};
 const first=gate.sharedScan(state,start);
 assert.equal(gate.sharedScan(state,start),first);
 assert.equal(await gate.sharedScan(other,async()=>42),42);
 await assert.rejects(first,/provider unavailable/);
 assert.equal(runs,1);
 assert.equal(await gate.sharedScan(state,async()=>7),7);
});

test('fourteen-rule gaps preserve the daily evidence gate and cannot overlap evaluated securities',async()=>{
 const {ruleGapLines}=await import('../public/nova/fourteen-receipt.mjs');
 const check=(bars,m)=>gate.historyGap(code,bars,m,date,now);
 assert.equal(check(rows,meta()),null);
 assert.equal(check([],meta()),'absent');
 assert.equal(check(rows.slice(-55),meta()),'short');
 assert.equal(check(rows.slice(0,-1),meta()),'session');
 assert.equal(check(rows,meta({cacheLayer:'held-after-source-failure'})),'held');
 assert.equal(check(rows,meta({cacheLayer:'partial-source'})),'partial');
 assert.equal(check(rows,meta({snapshot:{code:'600002'}})),'identity');
 assert.equal(check(rows,meta({snapshot:{receivedAt:now+1}})),'invalid');
 const gap={code,reason:'held'};
 assert.equal(ruleGapLines([gap],1,[]).length,1);
 assert.equal(ruleGapLines([gap],1,[code]),null);
 assert.equal(ruleGapLines([gap,gap],2,[]),null);
 assert.equal(ruleGapLines([{...gap,reason:'unverified'}],1,[]),null);
 assert.equal(ruleGapLines([],1,[]),null);
});

test('only the original same-day recovered limit pool can support the research sector threshold',async()=>{
 const clock=at('15:21:00');
 const pair=['600000','600001'].map(code=>raw({code,sector:'银行',poolEvidence:{
  source:'em',scope:'eastmoney-limit-up-pool',tradeDate:date,requestedDay:date,
  receivedAt:at('15:20:00'),reportedCount:2,returnedCount:2,uniqueCount:2}}));
 const read=pool=>gate.retainedSectors(pool,date,date,now);
 assert.equal(read(pair),null);
 gate.retainSectorBatch(pair,clock);
 const {receipt,groups}=read(pair);
 const {sectorArchiveText}=await import('../public/nova/fourteen-receipt.mjs');
 assert.match(sectorArchiveText(receipt,date,now,String),/非实时/);
 assert.equal(sectorArchiveText({...receipt,canNotify:true},date,now,String),null);
 assert.equal(gate.projectSector('银行',[],groups,date,null,date,now,2).ztCount,2);
 assert.equal(read(pair.slice()),null);
 assert.equal(gate.retainedSectors(pair,date,date,clock-1),null);
 assert.equal(gate.retainedSectors(pair,'2026-11-25',date,now),null);
 for(const patch of [{code:'600000'},{tradeDate:'2026-11-25'},{withdrawn:true},{mock:true},{sourceConflict:true},
  {poolEvidence:{...pair[1].poolEvidence,uniqueCount:1}},{poolEvidence:{...pair[1].poolEvidence,receivedAt:clock}}]){
  const changed=[pair[0],{...pair[1],...patch}];
  gate.retainSectorBatch(changed,clock);
  assert.equal(read(changed),null);
 }
 pair[0].sector='其他';
 assert.equal(read(pair),null);
});

test('bound historical marks never borrow newer market, daily supplements or pool fields',async()=>{
 const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
 const source=server.slice(server.indexOf('  function chartFocus('),server.indexOf('  async function analyzeStock('));
 const live=new Proxy({},{get(){throw Error('read from live generation');}});
 const late=now+86400000;
 const read=require('node:vm').runInNewContext(source+'\nchartFocus',{
  require:require('node:module').createRequire(require.resolve('../server.js')),
  S:live,em:live,measureSession:()=>true,Date:{now:()=>late}
 });
 const {history,row}=settledPair(),snapshot='a'.repeat(24);
 const h={...history,receivedAt:late},quote={...row,receivedAt:late-1,canTrade:false,canNotify:false};
 const archive={snapshotId:snapshot,quote};
 const focus=read(h,date,code,archive);
 assert.equal(focus.closeMeasures.closeSnapshotId,snapshot);
 assert.equal(focus.closeMeasures.availableAt,late);
 assert.equal(read(h,'2026-11-25',code,archive).closeMeasures,undefined);
 assert.equal(read(h,date,code,{...archive,quote:{...quote,price:1}}).closeMeasures,undefined);
 assert.equal(read(history,date,code,{...archive,quote:row}).closeMeasures,undefined);
 const {checkStockMarks}=await import('../public/nova/stock-close-binding.mjs');
 const accept=patch=>checkStockMarks({ok:true,code,asOf:date,closeSnapshotId:snapshot,canSeePaper:false,
   historicalOnly:true,canTrade:false,canNotify:false,...focus,...patch},code,date,{code,day:date,snapshot},false);
 assert.equal(accept({}).closeMeasures.price,10);
 const ths={...focus.closeMeasures,historySource:'ths',volumeComparison:'rounded-lots',
  historyVolumeShares:focus.focusBar.volumeShares+40};
 const thsPage={historySource:'ths',closeMeasures:ths,focusBar:{...focus.focusBar,volumeShares:ths.historyVolumeShares}};
 assert.equal(accept(thsPage).closeMeasures.historyVolumeShares,ths.historyVolumeShares);
 assert.throws(()=>accept({...thsPage,focusBar:focus.focusBar}),/补充数据/);
 assert.throws(()=>accept({...thsPage,closeMeasures:{...ths,volumeShares:ths.volumeShares+100}}),/补充数据/);
 const half={...ths,historyVolumeShares:ths.volumeShares+50,historyAmountYuan:ths.amountYuan+100};
 const halfPage={...thsPage,focusBar:{...focus.focusBar,volumeShares:half.historyVolumeShares},closeMeasures:half};
 assert.equal(accept(halfPage).closeMeasures.historyVolumeShares,half.historyVolumeShares);
 assert.throws(()=>accept({...halfPage,closeMeasures:{...half,historyAmountYuan:null}}),/补充数据/);
 assert.throws(()=>accept({...thsPage,closeMeasures:{...ths,volumeComparison:'exact'}}),/补充数据/);
 for(const field of ['flow','flowObservation','currentQuote','dailyReview','poolMeasures'])
  assert.throws(()=>accept({[field]:{}}),/补充数据/);
 for(const patch of [{closeSnapshotId:'b'.repeat(24)},{price:9},{historyReceivedAt:late+1},{canTrain:true},{code:'000586'}])
  assert.throws(()=>accept({closeMeasures:{...focus.closeMeasures,...patch}}),/补充数据/);
});

test('frozen chart binds algorithm marks to the selected stock, daily source and generation',async()=>{
 const {stockReceiptMatches,chartAlgorithmMarks}=await import('../public/nova/stock-close-binding.mjs');
 const bar={date,open:10,high:11,low:9,close:10};
 const chart={ok:true,code,rows:[bar],dataQuality:{securityIdentity:'matched',source:'ths',priceBasis:'qfq',receivedAt:now}};
 const day=date.replaceAll('-','');
 const marks={ok:true,code,historySource:'ths',historyReceivedAt:now,priceBasis:'qfq',asOf:date,focusBar:bar,
  algo:{buy:[{date:day,label:'突破'},{date:day,type:'histzt',label:'事后'}],t:[{date:day,high:11,low:9,amp:20}],
   lock:[{date:day,note:'趋势未破'}]},paper:{trades:[{date:day,label:'私密'}]}};
 const check=patch=>chartAlgorithmMarks(chart,{...marks,...patch},code);
 assert.equal(check({}).get(date).label,'突破、做T区间 9–11 元 · 振幅 20%、趋势未破');
 for(const patch of [{code:undefined},{ok:false},{symbol:'600001'},{currentQuote:{code:'600001'}}]){
  assert.equal(stockReceiptMatches({...marks,...patch},code),false);
  assert.equal(check(patch),null);
 }
 for(const patch of [{priceBasis:'hfq'},{historySource:'tx'},{historyReceivedAt:now-1},
  {closeSnapshotId:'other'},{focusBar:{...bar,close:9}}])assert.equal(check(patch),null);
 assert.equal(check({algo:{buy:[],lock:[],t:[{date:day,high:11,low:9,amp:21}]}}).size,0);
});
