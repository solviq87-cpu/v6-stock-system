'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const root=process.env.V6_COHERENT_PAPER_TEST_ROOT||path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'server.js'),'utf8'),serverRequire=require('node:module').createRequire(path.join(root,'server.js'));
const {createPaperApplicationService}=serverRequire('./src/core/paper-application-service');
const now=Date.parse('2026-11-06T10:00:00+08:00'),old=now-86400000;
class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
const wire=(patch={})=>({code:'600000',name:'公开源样本',price:10,preClose:10,volume:100000,quoteSource:'tencent',quoteAt:now-1000,receivedAt:now-500,quoteMode:'public-live-unverified',canTrade:true,...patch});
function section(begin,end){const a=source.indexOf(begin),b=source.indexOf(end,a);assert.ok(a>=0&&b>a);return source.slice(a,b);}
function harness(t,{stocks=[wire({quoteAt:old,receivedAt:old+500,volume:1,preClose:20,suspended:true,tradable:false})],holdings=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paper-same-row-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'pool.json'),app=createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:d=>d==='2026-11-06'}});
 app.adoptLegacy({initial:holdings?11000:10000,cash:10000,realized:0,enabled:true,positions:holdings?{'600000':{code:'600000',name:'持仓样本',shares:100,buyTs:old,buyPrice:10,basis:1000}}:{},trades:[]});
 const notices=[],skips=[],failures=[];
 const context={S:{lastPx:new Map(),stocks,stocksAt:now,candidatePool:[],trendPool:[],ztCodes:new Set()},PAPER:{pool:app.legacy()},PAPER_CFG:{pool:{name:'fixture',initial:10000,maxPos:1}},_paperAuthority:{pool:app},_paperAuthorityRevision:{pool:app.read().revision},_paperAuthorityFingerprint:{pool:app.read().fingerprint},PAPER_FILE:path.join(dir,'paper.json'),Date:Clock,Map,require:serverRequire,console:{error(){}},
  isReplica:()=>false,isContinuousTrading:()=>true,limitPctOfCode:()=>.1,paperFeeAmount:(_key,side,amount)=>side==='sell'?Math.round((5+amount*.0005)*100)/100:5,paperT1Locked:()=>false,paperLotOf:()=>100,paperEquity:()=>10000,A:{isLimitUp:()=>false},skipAdd:k=>skips.push(k),numNeutral:()=>0,dataCapOf:()=>100,pushPaperDigest:m=>notices.push(m),atomicWrite:(p,s)=>{fs.writeFileSync(p,s);return true;},_diskFail:m=>{failures.push(m);return false;}};
 context.refreshPaperAuthority=force=>{if(force){context.PAPER.pool=app.legacy();context._paperAuthorityRevision.pool=app.read().revision;context._paperAuthorityFingerprint.pool=app.read().fingerprint;}};
 vm.createContext(context);
 vm.runInContext([section('function paperAuthorityQuotes(){','refreshPaperAuthority();'),section("function savePaper(action=",'// ---------------- 模拟盘对账'),section('function ingestPx(rows)','function paperEquity(key, pm)'),section('function paperBuy(key, cands, pm, reasonOf)','// ---------------- A股 T+1'),section('function paperSell(key, code, price, reason)','// 收益联动')].join('\n'),context);
 const buy=()=>context.paperBuy('pool',[wire({price:99})],new Map([['600000',99]]),()=> 'same row');
 return {c:context,app,file,notices,skips,failures,buy};
}
test('ingest preserves a bounded independent raw execution row without fabricating field clocks',t=>{
 const x=harness(t),row=wire({unrelated:{payload:'x'.repeat(10000)}});x.c.ingestPx([row]);
 const cached=x.c.S.lastPx.get(row.code);assert.ok(cached.wireQuote);assert.ok(JSON.stringify(cached.wireQuote).length<2000);
 assert.equal(cached.wireQuote.unrelated,undefined);assert.equal(cached.wireQuote.canTrade,true);assert.equal(cached.wireQuote.canNotify,undefined);
 row.volume=1;row.preClose=30;row.suspended=true;assert.equal(cached.wireQuote.volume,100000);assert.equal(cached.wireQuote.preClose,10);assert.equal(cached.wireQuote.suspended,undefined);
 const q=x.c.paperAuthorityQuotes()[row.code];for(const input of [q.inputProvenance.volume,q.inputProvenance.limits.preClose,q.inputProvenance.status.suspended]){
  assert.equal(input.origin,'S.lastPx.wireQuote');assert.equal(input.quoteAt,null);assert.equal(input.receivedAt,null);assert.equal(input.rowQuoteAt,now-1000);
 }
 assert.equal(q.inputProvenance.status.suspended.defaulted,true);assert.equal(q.suspended,false);assert.equal(q.tradable,true);
 x.c.ingestPx([wire({name:'x'.repeat(241)})]);assert.equal(x.c.S.lastPx.get(row.code).wireQuote,null,'oversized selected fields cannot be retained as an execution row');
});
test('full cached row capacity and limit/status inputs are independent of stale stock-list changes through actual buy and save',t=>{
 for(const volume of [1,100000000]){
  const x=harness(t);x.c.S.stocks[0].volume=volume;x.c.ingestPx([wire()]);x.buy();const book=x.app.read(),proof=book.account.events[0]?.fillEvidence;
  assert.equal(book.account.events.length,1);assert.equal(book.account.cash,995);assert.equal(book.account.positions['600000'].quantity,900);
  assert.equal(proof.volume,10000000);assert.equal(proof.upperLimit,11);assert.equal(proof.suspended,false);assert.equal(proof.tradable,true);
  assert.equal(proof.inputProvenance.price.origin,'S.lastPx.wireQuote');assert.equal(proof.inputProvenance.volume.source,'tencent');assert.equal(x.notices.length,1);
  assert.equal(x.c.PAPER.pool.cash,book.account.cash);assert.equal(x.failures.length,0);
 }
});
test('price-only legacy cache marks holdings but cannot authorize automatic buy from stale stock execution fields',t=>{
 const x=harness(t),before=fs.readFileSync(x.file);x.c.S.lastPx.set('600000',{p:10,t:now,quoteAt:now-1000,quoteSource:'tencent'});
 assert.equal(x.c.paperPrices().get('600000'),10);assert.equal(x.c.paperPxFresh('600000'),0);assert.equal(x.c.paperAuthorityQuotes()['600000'],undefined);
 x.buy();assert.deepEqual(fs.readFileSync(x.file),before);assert.equal(x.c.PAPER.pool.cash,10000);assert.deepEqual(Object.keys(x.c.PAPER.pool.positions),[]);assert.equal(x.c.PAPER.pool.trades.length,0);assert.equal(x.notices.length,0);assert.deepEqual(x.skips,['buyStalePrice']);
});
test('invalid reception clocks cannot displace a complete fresh stock row',t=>{
 for(const patch of [{receivedAt:now+1},{receivedAt:now-2000},{receivedAt:0}]){
  const stock=wire({price:9.8,volume:100000,quoteSource:'eastmoney',quoteAt:now-2000,receivedAt:now-1000}),x=harness(t,{stocks:[stock]});x.c.ingestPx([wire(patch)]);
  const q=x.c.paperAuthorityQuotes()['600000'];assert.equal(q.price,9.8);assert.equal(q.quoteSource,'eastmoney');assert.equal(q.quoteAt,stock.quoteAt);assert.equal(q.inputProvenance.volume.origin,'S.stocks');
  x.buy();assert.equal(x.app.read().account.events[0].price,9.8);assert.equal(x.app.read().account.events[0].fillEvidence.volume,10000000);
 }
});
test('missing execution fields reject automatic buy while complete cached holdings outside the stock list remain executable',t=>{
 for(const patch of [{volume:undefined},{preClose:undefined},{volume:0},{preClose:0}]){
  const x=harness(t),before=fs.readFileSync(x.file);x.c.ingestPx([wire(patch)]);x.buy();assert.deepEqual(fs.readFileSync(x.file),before);assert.equal(x.c.PAPER.pool.cash,10000);assert.equal(x.notices.length,0);
 }
 const x=harness(t,{stocks:[]});x.c.ingestPx([wire()]);x.buy();assert.equal(x.app.read().account.events.length,1);assert.equal(x.app.read().account.cash,995);
});
test('saveLegacy rejects missing execution quote atomically and savePaper restores pre-mutated legacy financial state',t=>{
 const x=harness(t),before=fs.readFileSync(x.file),legacy=x.app.legacy(),trade={t:now,side:'买入',code:'600000',price:10,shares:100,amount:1000,fee:5};
 const proposed={...legacy,cash:8995,positions:{'600000':{code:'600000',shares:100,buyTs:now,buyPrice:10,basis:1005}},trades:[trade]};
 assert.throws(()=>x.app.saveLegacy(proposed,x.app.read().revision,{quotes:{}}),/自动成交行情缺失/);assert.deepEqual(fs.readFileSync(x.file),before);
 x.c.PAPER.pool=proposed;assert.equal(x.c.savePaper('sync','pool'),false);assert.deepEqual(fs.readFileSync(x.file),before);assert.equal(x.c.PAPER.pool.cash,10000);assert.equal(x.c.PAPER.pool.trades.length,0);assert.deepEqual(Object.keys(x.c.PAPER.pool.positions),[]);assert.equal(x.notices.length,0);
});
test('authority write failure rolls real paperBuy mutations back and does not send a notice',t=>{
 const x=harness(t),before=fs.readFileSync(x.file);x.c.ingestPx([wire({volume:100})]);x.buy();
 assert.deepEqual(fs.readFileSync(x.file),before);assert.equal(x.c.PAPER.pool.cash,10000);assert.equal(x.c.PAPER.pool.trades.length,0);assert.deepEqual(Object.keys(x.c.PAPER.pool.positions),[]);assert.equal(x.notices.length,0);assert.equal(x.failures.length,1);
});

test('sell uses the complete row price even when a distinct price-only mark falls inside legacy price tolerance',t=>{
 const x=harness(t,{stocks:[wire()],holdings:true});x.c.S.lastPx.set('600000',{p:10.005,t:now,quoteAt:now-500,quoteSource:'tencent'});
 assert.equal(x.c.paperPxFresh('600000'),10);x.c.paperSell('pool','600000',10.005,'test sell');
 const book=x.app.read(),proof=book.account.events[0].fillEvidence;assert.equal(book.account.events[0].price,10);assert.equal(proof.quotePrice,10);assert.equal(proof.inputProvenance.price.origin,'S.stocks');
 assert.equal(book.account.cash,10994.5);assert.equal(x.notices.length,1);
});
test('sell with only a price mark leaves holdings intact and old pre-mutated sell state is rolled back on missing quote',t=>{
 const x=harness(t,{holdings:true}),before=fs.readFileSync(x.file);x.c.S.lastPx.set('600000',{p:10,t:now,quoteAt:now-1000,quoteSource:'tencent'});
 x.c.paperSell('pool','600000',10,'price only');assert.deepEqual(fs.readFileSync(x.file),before);assert.equal(x.c.PAPER.pool.cash,10000);assert.equal(x.c.PAPER.pool.positions['600000'].shares,100);assert.equal(x.notices.length,0);
 const oldStyle={...x.app.legacy(),cash:10994.5,realized:-5.5,positions:{},trades:[{t:now,side:'卖出',code:'600000',price:10,shares:100,amount:1000,fee:5.5,basis:1000,pnl:-5.5}]};
 x.c.PAPER.pool=oldStyle;assert.equal(x.c.savePaper('sync','pool'),false);assert.deepEqual(fs.readFileSync(x.file),before);assert.equal(x.c.PAPER.pool.cash,10000);assert.equal(x.c.PAPER.pool.realized,0);assert.equal(x.c.PAPER.pool.positions['600000'].shares,100);assert.equal(x.c.PAPER.pool.trades.length,0);assert.equal(x.notices.length,0);
});

test('scheduled system picks commit once to A with the same three codes as the dashboard; display reads cannot buy',async t=>{
 const x=harness(t,{stocks:[]}),rules=await import('../public/nova/system-picks.mjs');
 const {selectResearchPicks}=await import('../public/nova/market.js');
 const date='2026-11-06',prices=Array.from({length:7},(_,i)=>wire({code:'60000'+i,score:90-i,
  name:i===0?'*ST排除':'测试股票'+i,paths:['温和连阳'],...(i===1?{buyHeld:true}:i===2?{riskBlocked:true}:{})}));
 x.c.PAPER_CFG.pool.maxPos=3;x.c.loadSystemPickRules=async()=>rules;
 x.c.reviewRecommendationNews=()=>({canRecommend:true,status:'available'});
 x.c.aShareCalendarDate=(at=now)=>serverRequire('./src/core/a-share-calendar').aShareCalendarDate(at);
 vm.runInContext(section('async function followSystemPicks','async function rebuildPool'),x.c);
 const expected=['600003','600004','600005'];
 const display=()=>selectResearchPicks({trading:true,pool:prices,poolDay:date},{now});
 assert.deepEqual(display().items.map(r=>r.code),expected);
 const scan=()=>x.c.followSystemPicks(prices,date);
 x.c.isContinuousTrading=()=>false;x.c.ingestPx(prices);await scan();assert.equal(x.app.read().account.events.length,0);
 x.c.isContinuousTrading=()=>true;x.c.isReplica=()=>true;await scan();assert.equal(x.app.read().account.events.length,0);
 x.c.isReplica=()=>false;x.c.S.lastPx.clear();await scan();assert.equal(x.app.read().account.events.length,0,'unusable quotes never consume the daily marker');
 x.c.ingestPx(prices);await Promise.all([scan(),scan()]);
 const book=x.app.read();assert.deepEqual(Object.keys(book.account.positions).sort(),expected);
 assert.equal(book.account.cash,985);assert.equal(book.account.events.length,3);
 assert.ok(book.account.events.every(e=>/^系统精选\(评分\d+\)$/.test(e.reason)));
 const freshService=createPaperApplicationService({file:x.file,clock:()=>now,calendar:{isOpen:d=>d===date}});
 x.c.PAPER.pool=freshService.legacy();
 await scan();display();assert.equal(x.app.read().revision,book.revision);
 const before=fs.readFileSync(x.file);
 x.c.PAPER.pool.positions={};x.c.PAPER.pool.cash=10000;
 await scan();assert.deepEqual(fs.readFileSync(x.file),before,'durable same-day fills independently prevent repurchase');
 assert.match(source,/trace\.sync\('candidate\.publish',span=>\{S\.candidatePool = picked;[^\n]*\}\);\s*freezePublishedPickRows\('candidate-pool',picked,tradeKey,\{sourceContext:scanReceipt\}\);\s*if \(follow\) \{\s*try \{ await followSystemPicks\(picked,tradeKey,scanIsCurrent\)/);
 assert.match(source,/mod === 'pool'\) tasks.push\(_g\('pool', async \(\) => \{\s*const result=await rebuildPool\(\);/);
 assert.doesNotMatch(source,/paperBuy\('pool',\s*fresh/);
});

test('realized curve uses dated ledger fills, including zero and an earlier opening balance',()=>{
 const {paperRealizedSeries}=serverRequire('./src/core/paper-realized-series');
 const a='2026-11-04',b='2026-11-05';
 assert.deepEqual(paperRealizedSeries({realized:50,trades:[{tradeDate:b,side:'卖出',pnl:-5},{tradeDate:a,side:'买入'},{tradeDate:b,side:'卖出',pnl:0}]},now),[{day:a,value:55},{day:b,value:50}]);
 assert.deepEqual(paperRealizedSeries({realized:4,trades:[{side:'卖出',tradeDate:a,pnl:null}]},now),[]);
});

test('MD07 a newer partial cache blocks an older complete fill while allowing a newer whole row',t=>{
 for(const patch of [{volume:undefined},{preClose:undefined},{volume:0},{preClose:Infinity}]){
  const stock=wire({price:9.8,quoteSource:'eastmoney',quoteAt:now-2000,receivedAt:now-1000});
  const x=harness(t,{stocks:[stock]}),before=fs.readFileSync(x.file);
  x.c.ingestPx([wire(patch)]);
  assert.equal(x.c.paperAuthorityQuotes()['600000'],undefined);
  x.buy();assert.deepEqual(fs.readFileSync(x.file),before);assert.equal(x.notices.length,0);
  x.c.S.stocks=[{...stock,quoteAt:now-200,receivedAt:now}];
  const q=x.c.paperAuthorityQuotes()['600000'];
  assert.equal(q.price,9.8);assert.equal(q.inputProvenance.volume.origin,'S.stocks');
  x.buy();assert.equal(x.app.read().account.events[0].price,9.8);
 }
});
test('MD12 conflicts withdraw execution, risk and valuation until strictly newer evidence',t=>{
 const a=wire(),b=wire({price:9.9,quoteSource:'eastmoney'});
 for(const [first,other] of [[a,b],[b,a]]){
  const x=harness(t,{stocks:[first]}),before=fs.readFileSync(x.file);
  vm.runInContext(section('function participationQuotes()','function participationCandidates()'),x.c);
  x.c.decisionCrossChecks=new Map();
  x.c.ingestPx([first,other,first]);
  x.c.ingestPx([other,{...a,quoteAt:now-2000}]);
  assert.equal(x.c.paperAuthorityQuotes()[a.code],undefined);
  assert.equal(x.c.participationQuotes()[a.code].sourceConflict,true);
  assert.equal(x.c.paperPxFresh(a.code),0);
  const prices=x.c.paperPrices();
  assert.equal(prices.has(a.code),false);
  assert.equal(prices.valuationRejections.get(a.code)[0].reason,'conflicting-quote-evidence');
  x.buy();assert.deepEqual(fs.readFileSync(x.file),before);assert.equal(x.notices.length,0);
  x.c.ingestPx([{...a,quoteAt:now-10,receivedAt:now}]);
  assert.equal(x.c.paperPxFresh(a.code),10);assert.equal(x.c.paperPrices().get(a.code),10);
  assert.equal(x.c.paperAuthorityQuotes()[a.code].price,10);
 }
});
test('MD21 preserve raw shares across cache, fills and ledger replay; reject conflicting declarations',t=>{
 for(const [volume,volumeUnit] of [[4677149,'shares'],[46771.49,'lots']]){
  const x=harness(t);
  x.c.ingestPx([wire({volume,volumeUnit})]);
  const q=x.c.paperAuthorityQuotes()['600000'];
  assert.equal(q.volume,4677149);
  assert.equal(q.inputProvenance.volume.rawUnit,volumeUnit);
  x.buy();
  const fill=x.app.read().account.events[0].fillEvidence;
  assert.equal(fill.volume,4677149);
  assert.equal(fill.inputProvenance.volume.rawValue,volume);
 }
 for(const patch of [{volumeUnit:'shares',volumeShares:12},{volumeUnit:'unknown'},{volumeUnit:'lots',sharesPerLot:1},{volumeUnitConflict:true}]){
  const x=harness(t);
  x.c.ingestPx([wire(patch)]);
  assert.equal(x.c.paperAuthorityQuotes()['600000'],undefined);
 }
});
test('MD12 equal price cannot hide conflicting limits or volume behind sparse repeats',t=>{
 const first=wire({volumeUnit:'lots'}),same=wire({volume:10000000,volumeUnit:'shares'});
 for(const change of [{preClose:10.01},{volume:9999999},{volume:0}]){
  const other={...same,...change},sparse=wire({preClose:null,volume:undefined});
  for(const cacheOnly of [true,false]){
   const x=harness(t,{stocks:cacheOnly?[]:[first,sparse,other]});
   x.c.ingestPx([first,same]);
   assert.equal(x.c.S.lastPx.get(first.code).p,10);
   if(cacheOnly)x.c.ingestPx([sparse,other,first]);
   assert.equal(x.c.paperPxFresh(first.code),0);
   assert.equal(x.c.paperAuthorityQuotes()[first.code],undefined);
   assert.equal(x.c.paperPrices().has(first.code),false);
   x.c.ingestPx([{...first,quoteAt:now-1,receivedAt:now}]);
   assert.equal(x.c.paperPxFresh(first.code),10);
   assert.equal(x.c.paperPrices().get(first.code),10);
  }
 }
});
test('MD12 sparse cache cannot mask a same-clock contradiction against the full market',t=>{
 const x=harness(t,{stocks:[wire({preClose:11})]});
 x.c.ingestPx([wire(),wire({preClose:null})]);
 assert.equal(x.c.paperPrices().has('600000'),false);
 assert.equal(x.c.paperPxFresh('600000'),0);
 assert.equal(x.c.paperAuthorityQuotes()['600000'],undefined);
});
test('MD12 numeric text cannot conceal a conflicting prior close from any price consumer',t=>{
 for(const [a,b] of [[10,'10.01'],['10.01',10],['10.00','10.01']]){
  for(const split of [true,false]){
   const other=wire({preClose:b,quoteSource:'eastmoney'});
   const x=harness(t,{stocks:split?[other]:[]});
   x.c.ingestPx([wire({preClose:a})]);
   if(!split)x.c.ingestPx([other]);
   assert.equal(x.c.paperPxFresh('600000'),0);
   assert.equal(x.c.paperPrices().has('600000'),false);
   assert.equal(x.c.paperAuthorityQuotes()['600000'],undefined);
   x.buy();assert.equal(x.app.read().account.events.length,0);
   assert.equal(x.notices.length,0);
  }
 }
});
test('MD07 equal-clock sparse retries preserve one complete original without restamping or joining fields',t=>{
 const x=harness(t,{stocks:[]});
 const full=wire({preClose:'10.00',volume:100000,volumeUnit:'shares'});
 const sparse=wire({quoteSource:'eastmoney',preClose:10,volume:undefined,receivedAt:now});
 x.c.ingestPx([full,sparse]);
 const q=x.c.paperAuthorityQuotes()['600000'];
 assert.equal(q.receivedAt,full.receivedAt);
 assert.equal(q.quoteSource,full.quoteSource);
 assert.equal(q.inputProvenance.limits.preClose.rawValue,'10.00');
 assert.equal(q.volume,100000);
 x.c.ingestPx([{...sparse,quoteAt:now-1}]);
 assert.equal(x.c.paperAuthorityQuotes()['600000'],undefined);
 x.c.ingestPx([{...full,quoteAt:now-1,receivedAt:now,preClose:null}]);
 assert.equal(x.c.paperAuthorityQuotes()['600000'],undefined);
});
test('MD12 malformed prior close is never coerced to a tradable number',t=>{
 for(const preClose of [true,[10],'0xA','1e1']){
  const x=harness(t,{stocks:[wire({preClose})]});
  assert.equal(x.c.paperAuthorityQuotes()['600000'],undefined);
 }
});
test('MD07 inadmissible packets stay isolated and a notification veto is never ignored',t=>{
 const x=harness(t,{stocks:[]});
 x.c.ingestPx([wire()]);
 const prior=x.c.S.lastPx.get('600000');
 for(const patch of [{volumeShares:1},{volumeUnitConflict:true}]){
  const invalid=wire({volume:undefined,...patch});
  assert.equal(serverRequire('./src/core/quote-observation-view').quoteUseEligibility(invalid,now).canTrade,false);
  assert.equal(serverRequire('./src/core/quote-publication-order').redundantRetry(prior.wireQuote,invalid),false);
  x.c.ingestPx([invalid]);
  assert.equal(x.c.S.lastPx.get('600000'),prior);
 }
 x.c.ingestPx([wire({volume:undefined,canNotify:false})]);
 assert.equal(x.c.S.lastPx.get('600000').canNotify,false);
 assert.equal(x.c.paperAuthorityQuotes()['600000'],undefined);
});

test('SYS41 C07 a same-source veto can precede the original in another callback',t=>{
 for(const patch of [{canTrade:false},{withdrawn:true},{partial:true},{feed:{revoked:true}},{quality:{code:'000001'}},
   {quality:{status:'conflict'}},{firstKnownAt:now+1},{validUntil:now-1}]){
  const x=harness(t,{stocks:[]}),row=wire();
  x.c.ingestPx([{...row,...patch}]);
  assert.equal(x.c.S.lastPx.size,0);
  x.c.ingestPx([row]);x.c.S.stocks=[row];
  assert.equal(x.c.paperAuthorityQuotes()[row.code],undefined,JSON.stringify(patch));
  assert.equal(x.c.paperPxFresh(row.code),0);
  assert.equal(x.c.paperPrices().has(row.code),false);
  x.c.ingestPx([wire({quoteAt:now,receivedAt:now})]);
  assert.equal(x.c.paperAuthorityQuotes()[row.code].price,10);
  assert.equal(x.c.paperPxFresh(row.code),10);
  const other=harness(t,{stocks:[]});
  other.c.ingestPx([row]);
  assert.equal(other.c.paperAuthorityQuotes()[row.code].price,10);
 }
});
test('SYS41 SYS23 notification vetoes survive both selection orders without losing a valid paper price',t=>{
 const {quoteUseEligibility,quoteSnapshotFields}=serverRequire('./src/core/quote-observation-view');
 for(const patch of [{canNotify:false},{canNotify:'false'},{quality:{canNotify:false}},{feed:{canNotify:false}}]){
  for(const order of [false,true]){
   const x=harness(t,{stocks:[]}),row=wire(),denied={...row,...patch};
   x.c.ingestPx([order?row:denied]);x.c.ingestPx([order?denied:row]);
   x.c.S.stocks=[row];
   const q=x.c.paperAuthorityQuotes()[row.code];
   assert.equal(q.canTrade,true);assert.equal(quoteUseEligibility(q,now).canNotify,false);
   assert.equal(quoteSnapshotFields(denied).canNotify,false);
   const {guardFocus}=serverRequire('./src/core/quote-publication-order');
   assert.equal(guardFocus(x.c.S.lastPx,[row],now,new Map(),[]).length,0);
   x.c.ingestPx([wire({quoteAt:now,receivedAt:now})]);
   assert.equal(quoteUseEligibility(x.c.paperAuthorityQuotes()[row.code],now).canNotify,true);
  }
 }
});
test('SYS23 the earliest explicit expiry remains inclusive at cutoff and expires on the next millisecond',t=>{
 const {quoteUseEligibility}=serverRequire('./src/core/quote-observation-view');
 const x=harness(t,{stocks:[]}),row=wire({validUntil:now+2,quality:{expiresAt:now}});
 x.c.ingestPx([row]);x.c.ingestPx([wire()]);
 const q=x.c.paperAuthorityQuotes()[row.code];
 assert.equal(q.validUntil,now);
 assert.equal(quoteUseEligibility(q,now).canTrade,true);
 assert.equal(quoteUseEligibility(q,now+1).canTrade,false);
 assert.equal(quoteUseEligibility(q,now+1).canNotify,false);
});
