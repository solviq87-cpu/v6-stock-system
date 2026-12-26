'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {page,summary,display}=require('../src/server/close-scan-runtime');
const {projectPair,shenzhenRows}=require('../src/core/dated-margin-pair');
const {pairedClosePrices}=require('../src/core/close-review-evidence');
const day='2025-03-03',at=Date.parse(day+'T15:15:00+08:00');
const prior='2025-02-28';
const sz={DIM_DATE:prior+' 00:00:00',XOB_MARKET_0001:'融资融券_深证',SCDM:'001',
 RZYE:1000000000000,RQYE:1000000000,RZRQYE:1001000000000};
const receipt={day,date:prior,sseAt:at,szAt:at,sz:{success:true,code:0,result:{data:[sz]}},
 sse:{pageHelp:{data:[{opDate:'20250228',rzye:sz.RZYE,rqylje:sz.RQYE,rzrqjyzl:sz.RZRQYE}]}}};
test('dated exchange summaries retain the original date, not the latest single exchange',()=>{
 const pair=projectPair(receipt,day,at+900000000);
 assert.equal(pair.totalBalance,2*sz.RZRQYE);
 assert.equal(pair.date,prior);
 assert.equal(pair.sourceQuoteAt,null);
 assert.equal(pair.canTrade,false);
 assert.equal(projectPair({...receipt,szAt:at+2},day,at),null);
 assert.equal(projectPair({...receipt,date:day},day,at),null);
 for(const change of [{RZYE:0},{RZRQYE:sz.RZRQYE+1},{SCDM:'002'},{synthetic:true},{DIM_DATE:'2025-03-04 00:00:00'}])
  assert.deepEqual(shenzhenRows({...receipt.sz,result:{data:[{...sz,...change}]}},day),[]);
 assert.deepEqual(shenzhenRows({...receipt.sz,result:{data:[sz,sz]}},day),[]);
});
test('paired close pools require independent agreement for every stock',()=>{
 const q={tradeDate:day,price:9.87,pct:3.1,quoteAt:at,receivedAt:at,quoteSource:'tencent',canTrade:false,canNotify:false,name:'甲',code:'600000'};
 const ctx={breadth:{day,knownAt:at},observations:()=>[q]};
 const sealed={source:'eastmoney',status:'observed-unverified',unit:'CNY',tradeDate:day,requestedDate:day,
  dateMatched:true,complete:true,partial:false,totalCount:1,records:[{symbol:q.code,name:q.name,price:q.price,changePct:q.pct}]};
 const r={day,source:'东方财富',sealed,broken:{...sealed,totalCount:0,records:[]},sealRate:1,
  poolPair:{compatible:true,originalPairReceivedAt:at,basis:'same-read-batch',canTrade:false}};
 assert.equal(pairedClosePrices(r,ctx,day).sealed,1);
 for(const change of [{broken:sealed},{sealed:{...sealed,partial:true}},{sealRate:0},{poolRejections:{sealed:true}}])
  assert.equal(pairedClosePrices({...r,...change},ctx,day),null);
 assert.equal(pairedClosePrices(r,{...ctx,observations:()=>[{...q,price:10}]},day),null);
});
test('score and match cursors cannot cross scopes or generations',async()=>{
 const {checkedPage,closeUrl}=await import('../public/nova/close-scan-panel.mjs');
 const items=Array.from({length:51},(_,i)=>({code:String(600000+i),rawScore:20,score:50,unknown:[5],hit:[{id:2,text:'缩量上涨'}],
  indicators:[],basis:{avail:84},receivedAt:at,historyReceivedAt:at,historyThrough:day,
  historicalOnly:true,canTrade:false,canNotify:false,liveCertified:false,decisionUsable:false}));
 const scan={items,candidates:items,day,knownAt:at,snapshotId:'a'.repeat(24),totalSignals:51,ruleCoverage:Array.from({length:6},(_,i)=>({
  id:i+1,hits:i===1?51:0,unknown:i===4?51:0,misses:i===1||i===4?0:51})), counts:{observed:51,roster:51,unobserved:0,
  evaluated:51,scored:51,prescreened:51,matched:51,outsideBoard:0,excludedByPolicy:0,invalidHistory:0,missingHistory:0,missingCapital:0}};
 const meta=summary(scan),path='/api/v6/matches',first=page(scan,'matches');
 assert.equal(checkedPage(path,meta,first).items[0].score,20);
 for(const key of ['completeForScope','fullMarketVerified'])for(const value of [true,0,null,undefined,'false']){
  assert.throws(()=>checkedPage(path,{...meta,[key]:value},first));
  assert.throws(()=>checkedPage(path,meta,{...first,scan:{...first.scan,[key]:value}}));
  assert.throws(()=>checkedPage(path,meta,{...first,[key]:value}));
 }
 assert.throws(()=>checkedPage(path,meta,{...first,scan:{...first.scan,knownAt:at-1}}));
 assert.equal(page(scan,'scores').items[0].score,50);
 assert.equal(page(scan,'scores',50,first.nextCursor).ok,false);
 assert.equal(page({...scan,snapshotId:'b'.repeat(24)},'matches',50,first.nextCursor).ok,false);
 assert.equal(checkedPage(path,meta,page(scan,'matches',50,first.nextCursor),50).items.length,1);
 for(const change of [{liveCertified:true},{asOf:at+1},{nextCursor:null},{items:items.slice(0,3)}])
  assert.throws(()=>checkedPage(path,meta,{...first,...change}));
 const state={closeScan:meta,marketClock:{trading:true},localCloseBreadth:{day}};
 assert.equal(closeUrl(path,state,day),null);
 assert.deepEqual(display(state,{day},scan),{});
});

test('the close chain rejects a same-day market sample with changed breadth',async()=>{
 const {checkedPage,closeUrl,matchedCloseMarket}=await import('../public/nova/close-scan-panel.mjs');
 const market={day,source:'腾讯收盘行情 · 新浪名册',quoteAt:at,knownAt:at,observed:2,total:3,adv:1,dec:0,flat:1};
 const breadth={...market,kind:'local-close-breadth',canTrade:false,canNotify:false};
 const q={code:'600000',tradeDate:day,price:10,priceBasis:'unadjusted',quoteSource:'tencent',quoteAt:at,receivedAt:at};
 const row={...q,quoteRecordId:require('../src/core/quote-observation-view').quoteRecordId(q),
  rawScore:20,unknown:[5],hit:[{id:2,text:'缩量上涨'}],indicators:[],historyReceivedAt:at,historyThrough:day,
  historicalOnly:true,canTrade:false,canNotify:false,liveCertified:false,decisionUsable:false};
 const scan={items:[row],candidates:[],day,market,knownAt:at,snapshotId:'a'.repeat(24),totalSignals:1,ruleCoverage:Array.from({length:6},(_,i)=>({
  id:i+1,hits:i===1?1:0,unknown:i===4?1:0,misses:i===1||i===4?0:1})), counts:{
  observed:2,roster:3,unobserved:1,evaluated:1,scored:0,prescreened:0,matched:1,
  outsideBoard:0,excludedByPolicy:0,invalidHistory:0,missingHistory:1,missingCapital:0}};
 const state={closeScan:summary(scan),marketClock:{trading:false},closeSession:{archiveOnlyRead:true,day},
  localCloseBreadth:breadth};
 const path='/api/v6/matches';
 assert.equal(display(state,breadth,scan).closeScan.snapshotId,scan.snapshotId);
 // /api/state retains the producer's YYYYMMDD. Close scans are ISO dates.
 const recovered={...state,snapshotDay:day.replaceAll('-','')};
 const fromRecovery=display(recovered,breadth,scan);
 assert.equal(fromRecovery.closeScan?.snapshotId,scan.snapshotId);
 assert.equal(fromRecovery.closeScan.canTrade,false);
 assert.equal(fromRecovery.closeScan.canNotify,false);
 assert.equal(fromRecovery.closeScan.historicalOnly,true);
 assert.equal(recovered.snapshotDay,'20250303');
 for(const snapshotDay of [prior,'20250228',20250303,'2025/03/03','2025-0303','20250303Z',false,0])
   assert.deepEqual(display({...state,snapshotDay},breadth,scan),{});
 assert.deepEqual(display({...recovered,marketClock:{trading:true}},breadth,scan),{});
 assert.deepEqual(display(recovered,{...breadth,quoteAt:at+1},scan),{});
 assert.equal(matchedCloseMarket(state).market,market);
 for(const patch of [{quoteAt:at-86400000},{quoteAt:at-3600000},{quoteAt:at+1},{knownAt:at-1},{quoteAt:String(at)}]){
  assert.equal(matchedCloseMarket({...state,closeScan:{...state.closeScan,market:{...market,...patch}},
   localCloseBreadth:{...breadth,...patch}}),null);
 }
 assert.equal(matchedCloseMarket({...state,closeScan:{...state.closeScan,knownAt:Date.now()+86400000}}),null);
 assert.equal(closeUrl(path,state,day),path+'?scope=close&day='+day+'&limit=50');
 const changed={...breadth,adv:2,flat:0};
 assert.equal(closeUrl(path,{...state,localCloseBreadth:changed},day),null);
 assert.deepEqual(display(state,changed,scan),{});
 const first=page(scan,'matches');
 assert.equal(checkedPage(path,state.closeScan,first).items[0].quoteRecordId,row.quoteRecordId);
 assert.throws(()=>checkedPage(path,state.closeScan,{...first,items:[{...first.items[0],quoteRecordId:null}]}));
});

test('label rollup only pairs real subsequent bars, never counts a terminal close',async()=>{
 const {closeLabels}=require('../src/core/close-labels');
 const {labelFacts}=await import('../public/nova/close-labels.mjs');
 const labels=closeLabels();
 labels.add({code:'600000',name:'甲'},[null,1,3,2,6].map((pct,i)=>({pct,
  date:['2025-02-25','2025-02-26','2025-02-27','2025-02-28',day][i],volume:100})));
 const r={...labels.report(),source:'dated-close-labels',snapshotId:'s',knownAt:at,day,ok:true,historicalOnly:true,canTrade:false,canNotify:false};
 assert.equal(r.hits,2);
 assert.equal(r.n,3);
 const meta={...r,counts:{evaluated:1}};
 assert.match(labelFacts(r,meta)[0],/2\/3/);
 assert.throws(()=>labelFacts({...r,hits:3},meta));
 assert.throws(()=>labelFacts({...r,snapshotId:'another'},meta));
});

test('unclassified boards and missing streaks cannot enter historical industry rank',()=>{
 const {datedMainline}=require('../src/core/close-review-evidence');
 const q={tradeDate:day,price:10,pct:10,quoteAt:at,receivedAt:at,quoteSource:'tencent',canTrade:false,canNotify:false,name:'甲',code:'600000'};
 const context={breadth:{day,knownAt:at},observations:()=>[q]};
 const row={symbol:q.code,name:q.name,price:q.price,changePct:q.pct,consecutiveLimits:2,industry:'电力'};
 const sealed={source:'eastmoney',status:'observed-unverified',unit:'CNY',tradeDate:day,requestedDate:day,
  dateMatched:true,complete:true,partial:false,totalCount:1,records:[row]};
 const r={day,source:'东方财富',sealed,broken:{...sealed,totalCount:0,records:[]},sealRate:1,
  poolPair:{compatible:true,originalPairReceivedAt:at,basis:'same-read-batch',canTrade:false}};
 const compute=({ztPool:[x]})=>({items:[{sector:x.sector,count:1,maxLb:x.limitUpCount,lbSum:x.limitUpCount}]});
 assert.equal(datedMainline(r,context,day,compute).top[0].points,4);
 row.industry='未知';assert.equal(datedMainline(r,context,day,compute),null);
 row.industry='电力';row.consecutiveLimits=null;assert.equal(datedMainline(r,context,day,compute),null);
});
test('dated six-rule rows verify distinct stock and signal counts, preserving incomplete scope',async()=>{
 const {checkCandidateField}=await import('../public/nova/muse-p2a-complex52.mjs');
 const flags={historicalOnly:true,canTrade:false,canNotify:false,liveCertified:false,decisionUsable:false};
 const item={code:'600000',name:'浦发银行',price:10,rawScore:40,unknown:[5],hit:[{id:2,text:'缩量上涨'},{id:4,text:'放量突破'}],
  indicators:[],receivedAt:at,historyReceivedAt:at,historyThrough:day,...flags};
 const ruleCoverage=Array.from({length:6},(_,i)=>{
  const hits=Number(i===1||i===3),unknown=Number(i===4);return {id:i+1,hits,unknown,misses:3-hits-unknown};
 });
 const scan={items:[item],day,knownAt:at,totalSignals:2,ruleCoverage,snapshotId:'b'.repeat(24),counts:{observed:3,roster:3,unobserved:0,
  evaluated:3,scored:1,prescreened:1,matched:1,outsideBoard:0,excludedByPolicy:0,invalidHistory:0,missingHistory:0,missingCapital:0}};
 const data=page(scan,'matches');
 const status=patch=>checkCandidateField('/api/v6/matches','items[]',{...data,...patch},{tradeDay:day,now:at+1}).state;
 assert.equal(status({}),'consumed');
 for(const patch of [{totalSignals:1},{totalStocks:2},{totalScanned:1},{kind:'scores'},{completeForScope:true},
  {items:[{...data.items[0],hit:[data.items[0].hit[0],data.items[0].hit[0]]}]},
  {scan:{...data.scan,ruleCoverage:[]}}])assert.notEqual(status(patch),'consumed');
});
test('dated score rows are distinct from the current market clock and must bind the historical receipt',async()=>{
 const {checkCandidateField}=await import('../public/nova/muse-p2a-complex52.mjs');
 const flags={historicalOnly:true,canTrade:false,canNotify:false,liveCertified:false,decisionUsable:false};
 const quoteAt=at+3600000,now=quoteAt+86400000;
 const meta={...flags,snapshotId:'c'.repeat(24),day,knownAt:now,counts:{scored:1}};
 const row={code:'600000',name:'浦发银行',price:10,score:44,tradeDate:day,quoteAt,receivedAt:now,...flags};
 const state=(patch={},trading=false)=>{
  const dashboard={...flags,snapshotId:meta.snapshotId,snapshotDay:day,observedAt:quoteAt,knownAt:now,rows:[{...row,...patch}]};
  return checkCandidateField('/api/state','dashboard.rows[]',{dashboard,reviewDashboard:dashboard,closeScan:meta,
   marketClock:{day:'2025-03-04',trading},localCloseBreadth:{day,quoteAt},snapshotDay:day},{tradeDay:day,now}).state;
 };
 assert.equal(state(),'consumed');
 assert.equal(state({},true),'invalid');
 for(const patch of [{canTrade:true},{quoteAt:now},{receivedAt:now+1},{tradeDate:'2025-03-04'}])
  assert.notEqual(state(patch),'consumed');
});

test('per-page receipts cannot reassign a signal from one condition to another across pages',async()=>{
 const {checkRuleWindow}=await import('../public/nova/close-scan-panel.mjs');
 const row=(code,id)=>({code,hit:[{id,text:'条件'+id}]});
 const p={source:'dated-close-scan',totalStocks:2,totalSignals:2,totalScanned:2,
  scan:{ruleCoverage:Array.from({length:6},(_,i)=>({id:i+1,hits:i<2?1:0,misses:i<2?1:2,unknown:0}))}};
 const a=row('000001','1'),b=row('000002','1');
 checkRuleWindow(p,[a]);checkRuleWindow(p,[b]);
 assert.throws(()=>checkRuleWindow(p,[a,b]));
 checkRuleWindow(p,[a,row('000002','2')]);
 assert.throws(()=>checkRuleWindow(p,[a,row('000001','2')]));
 assert.throws(()=>checkRuleWindow(p,[{...a,hit:[...a.hit,...a.hit]}]));
});

test('retained fourteen board receipts require positive paired members, real provenance and dated prices',()=>{
 const {retainedBoards}=require('../src/server/close-fourteen-page');
 const q={tradeDate:day,price:9.87,pct:3.1,quoteAt:at,receivedAt:at,quoteSource:'tencent',priceBasis:'unadjusted',canTrade:false,canNotify:false,name:'甲',code:'600000'};
 const ctx={breadth:{day,knownAt:at},observations:()=>[q]};
 const member={symbol:q.code,name:q.name,price:q.price,changePct:q.pct,consecutiveLimits:1};
 const sealed={source:'eastmoney',status:'observed-unverified',unit:'CNY',tradeDate:day,requestedDate:day,
  dateMatched:true,complete:true,partial:false,totalCount:1,records:[member]};
 const r={day,source:'东方财富',sealed,broken:{...sealed,totalCount:0,records:[]},sealRate:1,
  poolPair:{compatible:true,originalPairReceivedAt:at,basis:'same-read-batch',canTrade:false}};
 const read=patch=>retainedBoards({day,snapshotId:'current',market:ctx.breadth},{...r,sealed:{...sealed,records:[{...member,...patch}]}},ctx,at);
 assert.equal(read({}).rows.get(q.code).limitUpCount,1);
 assert.equal(read({}).rows.get(q.code).breakCount,null);
 assert.equal(read({}).rows.has('600001'),false);
 for(const patch of [{imported:true},{mode:'replay'},{receivedAt:at+1},{factEvidence:{mode:'simulation'}},
   {price:9},{consecutiveLimits:0},{consecutiveLimits:null},{sourceConflict:true},{amountUnit:'万元'}])
   assert.equal(read(patch),null);
});

test('six-rule reasons require the original security, batch, quote, verdict and adjustment',async()=>{
 const {checkedPage}=await import('../public/nova/close-scan-panel.mjs');
 const {sample}=require('../../docs/validation/fayo-1149-scan-reasons.json');
 const {ruleEvidence:e,...item}=sample;
 const scan={items:[item],candidates:[item],day:item.tradeDate,knownAt:Math.max(item.receivedAt,item.historyReceivedAt),
  explanations:new Map([[item.code,e]]),snapshotId:e.snapshotId,totalSignals:item.hit.length,
  ruleCoverage:e.reasons.map(({id,state})=>({id,hits:+(state==='hit'),misses:+(state==='miss'),unknown:+(state==='unknown')})),
  counts:{observed:265,roster:266,unobserved:1,marketTurnoverInputs:265,evaluated:1,scored:1,prescreened:1,matched:1,outsideBoard:0,
   excludedByPolicy:264,invalidHistory:0,missingHistory:0,missingCapital:0}};
 const meta=summary(scan),path='/api/v6/matches',receipt=page(scan,'matches');
 assert.equal(checkedPage(path,meta,receipt).items[0].ruleEvidence.code,item.code);
 const narrowed=structuredClone(receipt);
 narrowed.items[0].marketRankRange[1]--;
 assert.throws(()=>checkedPage(path,meta,narrowed),{code:'CLOSE_RULE_EVIDENCE'});
 const mixed=structuredClone(receipt);
 mixed.items[0].score++;
 assert.throws(()=>checkedPage(path,meta,mixed),{code:'CLOSE_RULE_EVIDENCE'});
 const independent=page(scan,'scores');
 independent.items[0].score++;
 assert.equal(checkedPage('/api/strategy/dashboard',meta,independent).items[0].score,independent.items[0].score);
 for(const change of [r=>{r.snapshotId='b'.repeat(24);},r=>{r.code='000000';},r=>{r.quoteRecordId='f'.repeat(64);},
  r=>r.reasons.pop(),r=>{r.reasons.find(x=>x.state==='unknown').state='miss';},
  r=>{r.reasons.find(x=>x.state==='hit').reason='changed';},r=>{r.risk='';},r=>r.adjustment++]){
  const bad=structuredClone(receipt);change(bad.items[0].ruleEvidence);
  assert.throws(()=>checkedPage(path,meta,bad),{code:'CLOSE_RULE_EVIDENCE'});
 }
});

test('shared board ordering preserves capitalization boundaries and stable ties',()=>{
 const {smallYangBoard,compareTrend}=require('../src/core/trend-pool-order');
 const rows=[50,300,301,800,801,2000,2001,null,49].map(capYi=>({capYi,runMax:2}));
 rows.push({name:'银行',jumpy:true},{jumpy:true},{capYi:300,runMax:4});
 const {rejected,items}=smallYangBoard(rows);
 assert.deepEqual(rejected,{bank:1,volatile:1,capital:1});
 assert.deepEqual(items.map(x=>x.capYi),[300,50,300,301,800,801,2000,null,2001]);
 assert.equal(compareTrend({trendScore:3},{trendScore:3}),0);
 assert.ok(compareTrend({trendScore:3,fund3dSum:1},{trendScore:3,fund3dSum:2})>0);
});

test('paired reviews retain exact provider levels, isolate missing levels and reject mismatched tiers',async()=>{
 const {pairedPoolReview,relayCloseReview}=require('../src/core/relay-close-review');
 const {verifyPairedPools,pairedAuditReceipt}=await import('../public/nova/review-pool-contract.mjs');
 const q={tradeDate:day,price:9.87,pct:3.1,quoteAt:at,receivedAt:at,quoteSource:'tencent',canTrade:false,canNotify:false,name:'甲',code:'600000'};
 const ctx={breadth:{day,knownAt:at},observations:()=>[q]};
 const row={symbol:q.code,name:q.name,price:q.price,changePct:q.pct,consecutiveLimits:2,firstSealTime:'100000',lastSealTime:'092500'};
 const sealed={source:'eastmoney',status:'observed-unverified',unit:'CNY',tradeDate:day,requestedDate:day,
  dateMatched:true,complete:true,partial:false,totalCount:1,records:[row]};
 const r={day,source:'东方财富',sealed,broken:{...sealed,totalCount:0,records:[]},sealRate:1,
  poolPair:{compatible:true,originalPairReceivedAt:at,basis:'same-read-batch',canTrade:false}};
 const reason={code:q.code,source:'同花顺涨停聚焦',text:'行业',day};
 r.receivedAt=at;
 for(const reasons of [[reason,reason],[{...reason,day:prior}],[{...reason,retracted:true}]]){
  assert.equal(pairedPoolReview({...r,reasons},ctx,day).items[0].reason,null);
 }
 r.reasons=[reason];
 const pair=pairedPoolReview(r,ctx,day);
 const missing={status:'missing'};
 const receipt={ok:true,result:{...pair,supplement:{down:missing,yesterday:missing}}};
 const {cardReadIssue}=await import('../public/nova/card-read-integrity.mjs');
 const check=x=>cardReadIssue('/api/close-review-evidence',pairedAuditReceipt(x,day));
 assert.equal(check(receipt),null);
 assert.deepEqual(receipt.result.supplement.down,{status:'missing'});
 const matched=structuredClone(receipt);
 const unadvanced={code:'000001',name:'乙',price:5,pct:-1,reportedPct:-1,day,quoteAt:at,receivedAt:at,
  limitUpPrice:5.56,previousLevel:2,currentLevel:null};
 const yesterday={source:'eastmoney',day,complete:true,count:2,total:2,status:'matched',packetHash:'b'.repeat(64),
  historicalOnly:true,canTrade:false,canNotify:false,knownAt:at,receivedAt:at,
  items:[unadvanced,{...unadvanced,code:q.code,name:q.name,price:q.price,pct:q.pct,reportedPct:q.pct,
    previousLevel:1,currentLevel:2,limitUpPrice:q.price}],
  promotion:{previousDay:prior,stages:[{level:2,total:1,promoted:0},{level:1,total:1,promoted:1}],
   failed:[{code:'000001',name:'乙',level:2}]}};
 matched.result.supplement.yesterday=yesterday;
 assert.equal(check(matched),null);
 assert.ok(Array.isArray(yesterday.promotion.failed));
 assert.ok(check({...matched,failed:true}));
 yesterday.promotion.failed[0].level=1;
 assert.throws(()=>check(matched),/未晋级/);
 yesterday.promotion.failed=true;
 assert.throws(()=>check(matched),/未晋级/);
 assert.ok(check({...receipt,denied:true}));
 for(const edit of [x=>x.day=prior,x=>x.canTrade=true,x=>x.items[0].quoteAt=at-86400000,
  x=>x.sealedTotal++,x=>x.supplement.down.denied=true,x=>x.supplement.down.status='unverified',
  x=>x.supplement.yesterday=null,x=>x.supplement.down.status='matched']){
  const bad=structuredClone(receipt);
  edit(bad.result);
  assert.throws(()=>pairedAuditReceipt(bad,day));
 }
 assert.equal(pair.items[0].reason.text,'行业');
 assert.equal(pair.items[0].firstSealTime,null);
 assert.deepEqual(verifyPairedPools(pair,day),[{boards:2,count:1,codes:['600000']}]);
 assert.deepEqual(relayCloseReview(r,ctx,day).counts,[{level:2,count:1}]);
 assert.throws(()=>verifyPairedPools({...pair,tiers:[{boards:1,count:1,codes:['600000']}]},day));
 assert.throws(()=>verifyPairedPools({...pair,sealedTotal:2},day));
 delete row.consecutiveLimits;
 assert.equal(verifyPairedPools(pairedPoolReview(r,ctx,day),day),null);
 assert.equal(relayCloseReview(r,ctx,day).unknownLevel,1);
});

test('FD142–148 an exact-day disclosure completes a delayed pair once without replacing its original or borrowing a clock',async t=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'margin-day-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const {savePair}=require('../scripts/prepare-margin-day');
 const {readPair,withMatchedMargin}=require('../src/core/dated-margin-pair');
 const file=path.join(dir,'pair-'+day+'.json');
 const exact={...receipt,date:day,sz:{...receipt.sz,result:{data:[{...sz,DIM_DATE:day+' 00:00:00'}]}},
  sse:{pageHelp:{data:[{...receipt.sse.pageHelp.data[0],opDate:day.replaceAll('-','')}]}}};
 assert.throws(()=>savePair(dir,day,exact,true));
 savePair(dir,day,receipt,false);
 const before=fs.readFileSync(file);
 assert.equal(readPair(dir,day).date,prior);
 assert.throws(()=>savePair(dir,day,receipt,true));
 assert.throws(()=>savePair(dir,day,{...exact,sseAt:at-1,szAt:at-1},true));
 savePair(dir,day,exact,true);
 assert.deepEqual(fs.readFileSync(file),before);
 assert.throws(()=>savePair(dir,day,exact,true));
 const pair=readPair(dir,day);
 assert.equal(pair.date,day);assert.equal(pair.sourceQuoteAt,null);
 const state={closeSession:{archiveOnlyRead:true,day},marketClock:{trading:false}};
 const single={items:{margin:{partial:true,date:day,exchanges:{sse:{rzBalance:1}}}}};
 assert.equal(withMatchedMargin(state,dir,single),single);
 assert.equal(withMatchedMargin({...state,marketClock:{trading:true}},dir,{}).items,undefined);
 assert.equal(withMatchedMargin(state,dir,{}).items.margin.date,day);
 fs.writeFileSync(file,'{}');
 assert.equal(readPair(dir,day),null);
});

test('same-close declines retain unknown observations and isolate inconsistent breakdowns',async()=>{
 const {declineLines}=await import('../public/nova/close-scan-panel.mjs');
 const meta={snapshotId:'a'.repeat(24),counts:{evaluated:3},market:{observed:4,dec:2},
  ruleCoverage:Array.from({length:6},(_,i)=>({id:i+1,hits:0,misses:2,unknown:1})),
  downside:{declines:1,rules:Array.from({length:6},()=>({hits:0,misses:0,unknown:1}))}};
 const page={snapshotId:meta.snapshotId,scan:structuredClone(meta)};
 const lines=declineLines(meta,page);
 assert.equal(lines.length,7);
 assert.match(lines[1],/命中 无样本 · 未命中 0\/2（0.0%） · 未判定 1\/1（100.0%）/);
 assert.equal(declineLines(meta,{...page,snapshotId:'b'.repeat(24)}),null);
 assert.equal(declineLines({...meta,market:{observed:4,dec:3}},page),null);
 meta.downside.rules[0].hits=1;
 assert.equal(declineLines(meta,page),null);
 assert.equal(declineLines(meta,{...page,scan:meta}),null);
});

test('same archived search row keeps its dated review after restart without replacing a live or ambiguous quote',()=>{
 const {recoveredSearchReview}=require('../src/server/close-scan-runtime');
 const row={code:'600884',tradeDate:day,price:9.69,quoteAt:at,receivedAt:at+1,canTrade:false,canNotify:false};
 const scan={day,snapshotId:'9'.repeat(24),reportedBars:new Map([[row.code,{quote:{...row}}]])};
 const version='a'.repeat(64),receipt={status:'historical-snapshot',consumerKind:'historical-recovery',
  consumerVersion:version,persistedVersion:version};
 const check=(q=row,source=[q],status=receipt)=>recoveredSearchReview(scan,q,source,version,status);
 assert.deepEqual(check(),{closeDay:day,closeSnapshotId:scan.snapshotId,historicalOnly:true,canTrade:false,canNotify:false});
 for(const change of [{price:9.7},{quoteAt:at-1},{receivedAt:at+2},{canTrade:true},{canNotify:true},{tradeDate:'2025-03-04'}])
  assert.equal(check({...row,...change}),null);
 assert.equal(check(row,[{...row}]),null);
 assert.equal(check(row,[row,{...row}]),null);
 for(const change of [{status:'normal'},{consumerKind:'live-collection'},{consumerVersion:'bad'},{persistedVersion:'bad'}])
  assert.equal(check(row,[row],{...receipt,...change}),null);
});
