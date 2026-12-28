'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const server=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
const match=/async function auctionResonanceScan\(opts = \{\}\) \{[\s\S]*?\n\}\n/.exec(server);
const learningExtra=/function learningSignalExtra\(row,extra=\{\}\) \{[\s\S]*?\n\}/.exec(server);
const now=Date.parse('2026-11-09T09:25:45+08:00');
function engine(){
 assert.ok(match,'missing real scan function');
 assert.ok(learningExtra,'missing real signal provenance adapter');
 const events={pushed:0,logged:0,computed:0,klineFetches:0,smoothPreviews:0,smoothWrites:0,archiveWrites:0,errors:[]};
 const S={
  stocks:[
   {code:'000001',name:'A1',price:10.2,pct:2.2,quoteAt:now-1000,receivedAt:now,quoteSource:'vendor-original',mode:'public-live-unverified',canNotify:true,amount:1e8},
   {code:'000002',name:'A2',price:10.3,pct:2.3,quoteAt:now-1000,receivedAt:now,quoteSource:'vendor-original',mode:'public-live-unverified',canNotify:true,amount:1e8}
  ],stocksAt:now-20000,stocksVersion:'a'.repeat(64),klines:new Map(),
  sectors:[{name:'半导体',mainInflow:100000000,pct:2.5}],
  auction:{date:'20261109',phase:3,time:'09:25:07',
   strong:[
    {code:'000001',auctionPct:2.2,score:75,auctionAmount:4500000},
    {code:'000002',auctionPct:2.3,score:70,auctionAmount:4000000}
   ]}
 };
 class Clock extends Date{static now(){return now+(events.elapsed||0);}}
 const context={
  Date:Clock,Math,Number,Map,Set,String,Buffer,SignalEvidence:require('../src/core/signal-evidence-chain'),
  S,AUCTION_RESONANCE_CACHE_MS:30000,_auctionResonanceCache:new Map(),
  require:name=>{
   if(name==='./src/core/quote-observation-view')return require('../src/core/quote-observation-view');
   if(name==='./src/core/market-snapshot-quote-time')return require('../src/core/market-snapshot-quote-time');
   if(name==='./src/core/candidate-scan-coverage')return require('../src/core/candidate-scan-coverage');
   if(name==='./src/core/auction-resonance-basis')
    return require('../src/core/auction-resonance-basis');
   if(name==='./src/core/news-china-clock')
    return require('../src/core/news-china-clock');
   if(name==='./src/core/recommendation-evidence-review')return require('../src/core/recommendation-evidence-review');
   if(name==='./src/core/recommendation-board-risk')return require('../src/core/recommendation-board-risk');
   throw Error('unexpected import '+name);
  },
  A:{isMainBoard:()=>true,isGEM:()=>false,isMainOrGEM:()=>true,
   isJunkName:()=>false,limitPctOf:()=>10},
  rememberMarketScan:()=>{events.archiveWrites++;},
  capTooSmall:()=>false,
  sectorOfStock:()=> '半导体',
  loadSectorHistory:()=>{events.computed++;return {};},
  quoteDayOf:()=> '20261109',
  todayStr:()=> '20261109', // legacy sector-history day label; not market quote provenance
  buildZTRoleMap:()=>new Map(),
  maxDrawdown:()=>null,
  _scoreHist:new class extends Map{set(k,v){events.smoothWrites++;return super.set(k,v);}}(),
  empNdProb:()=>null,
  isTradeDay:()=>true,
  isTradingTime:()=>true,
  klineRows:async()=>{events.klineFetches++;if(events.onRead)events.onRead();if(events.advanceBatchOnKline){events.advanceBatchOnKline=false;S.stocks=S.stocks.map(row=>({...row}));S.stocksAt=now-500;S.stocksVersion='c'.repeat(64);}return [];},
  pushAuctionResonanceTop3:()=>{events.pushed++;},
  logSignal:()=>{events.logged++;},
  productionSignalVersion:()=> 'fixture-v1',
  console:{error:(...args)=>events.errors.push(args.map(String).join(' '))}
 };
 const helper=name=>{const start=server.indexOf('function '+name+'('),end=server.indexOf('\n}\n',start)+2;assert.ok(start>=0&&end>start);return server.slice(start,end);};
 const scan=vm.runInNewContext(['commitScanScores','reviewRecommendation','reviewedRows','reviewSnapshotFields','signalCondition','annotateSignalConditions','learningSignalExtra'].map(helper).join('\n')+'\n'+match[0]+'\nauctionResonanceScan;',context);
 const smooth=vm.runInNewContext(helper('scoreSmoothOf')+'\nscoreSmoothOf;',context);
 context.scoreSmoothOf=(...args)=>{if(args[2])events.smoothPreviews++;return smooth(...args);};
 return {scan,S,events};
}
function attachOpeningReceipts(S){
 for(const entry of S.auction.strong){
  const stock=S.stocks.find(row=>row.code===entry.code);
  Object.assign(entry,{auctionEvidenceKind:'provider-opening-field-before-continuous',price:stock.price,
   quoteAt:now-1000,receivedAt:now,quoteSource:'tencent',
   fourteenAuctionEvidence:{code:entry.code,price:stock.price,amount:entry.auctionAmount,pct:entry.auctionPct,quoteAt:now-1000,receivedAt:now,quoteSource:'tencent'}});
 }
}
test('viewer GET recomputes market research without push, learning writes or trading commands',async()=>{
 const {scan,events}=engine();
 const r=await scan({board:'all',max:2,force:false});
 assert.equal(r.items.length,2,JSON.stringify({result:r,events}));
 assert.equal(r.auctionEvidence.status,'same-day-capture-unverified');
 assert.equal(r.items[0].auctionInputStatus,'auction-snapshot-unverified');
 assert.equal(r.items[0].auctionQuoteAt,null);
 assert.equal(r.auctionEvidence.providerQuoteAt,null);
 assert.equal(events.pushed,0);
 assert.equal(events.logged,0);
 assert.equal(events.klineFetches,0,'viewer must not trigger a historical Kline fetch');
 assert.equal(events.smoothWrites,0,'viewer must not update EMA state');
 assert.equal(events.smoothPreviews,2);
 assert.ok(events.computed>=1);
});
test('continuous-session auction research accepts a ten-minute original quote without issuing a recommendation',async()=>{
 const {scan,S,events}=engine();
 events.elapsed=Date.parse('2026-11-09T10:00:00+08:00')-now;
 const scanAt=now+events.elapsed;
 S.stocksAt=scanAt-100;
 Object.assign(S.stocks[0],{quoteAt:scanAt-600000,receivedAt:scanAt-500});
 Object.assign(S.stocks[1],{quoteAt:scanAt-600001,receivedAt:scanAt-500});
 const view=await scan({board:'all',max:2});
 assert.equal(view.items.length,1);
 assert.deepEqual([view.items[0].code,view.items[0].quoteUse,view.items[0].canTrade,view.items[0].canNotify],
  ['000001','base-research-only',false,false]);
 assert.equal(events.smoothWrites,0);
 assert.equal(events.archiveWrites,0);
 assert.equal(events.pushed,0);
 assert.equal(events.logged,0);
 events.elapsed++;
 assert.equal((await scan({board:'all',max:2})).status,'unavailable');
});
test('different page max counts do not poison 30 second board cache',async()=>{
 const {scan,S,events}=engine();
 const first=await scan({board:'all',max:1});
 assert.equal(first.items.length,1,JSON.stringify({result:first,events}));
 const computed=events.computed;
 const larger=await scan({board:'all',max:2});
 assert.equal(larger.items.length,2,'max=2 must not be truncated by prior max=1 reader');
 assert.equal(events.computed,computed+1,'new max needs one new projection');
 const smallAgain=await scan({board:'all',max:1});
 assert.equal(smallAgain.items.length,1);
 assert.equal(events.computed,computed+1,'smaller max reuses larger cached result');
 const oldPrices=new Map(larger.items.map(row=>[row.code,row.price]));
 S.stocks=S.stocks.map(row=>({...row,price:row.price+1}));S.stocksAt=now-500;S.stocksVersion='b'.repeat(64);
 const updated=await scan({board:'all',max:2});
 assert.equal(events.computed,computed+2,'new stock publication cannot reuse the old board cache');
 assert.equal(updated.items.length,2);assert.equal(updated.stockSnapshotAt,S.stocksAt);assert.equal(updated.stockSnapshotVersion,S.stocksVersion);
 for(const row of updated.items)assert.equal(row.price,oldPrices.get(row.code)+1);
 assert.equal(events.pushed,0);assert.equal(events.logged,0);
});
test('only internal scheduled scan may emit existing legacy learning/Feishu event',async()=>{
 const {scan,S,events}=engine();
 attachOpeningReceipts(S);
 await scan({board:'all',max:2,force:true});
 assert.equal(events.logged,0);assert.equal(events.pushed,0,'editor force is not authorization for broadcast');
 await scan({board:'all',max:2,force:true,internal:true});
 assert.equal(events.logged,2,JSON.stringify(events));
 assert.equal(events.pushed,1);
 assert.ok(events.klineFetches>=2,'server scheduled scan retains normal internal Kline ability');
 assert.ok(events.smoothWrites>=2,'server owned scan may record actual smoothing observations');
 events.advanceBatchOnKline=true;
 const obsolete=await scan({board:'all',max:2,force:true,internal:true});
 assert.equal(obsolete.status,'computing');assert.equal(obsolete.items.length,0);
 assert.equal(events.logged,2,'obsolete publication must not log a current signal');assert.equal(events.pushed,1);
});
test('L01 quant cache cannot return a different stock publication as the current result',async()=>{
 const original=/async function quantPicksScan\(opts = \{\}\) \{[\s\S]*?\n\}\n/.exec(server);assert.ok(original);
 const previous=[{code:'000001',price:10}],S={stocks:previous,stocksAt:now-1000,stocksVersion:'a'.repeat(64)};
 class Clock extends Date{static now(){return now;}}
 const roster={sha256:'c'.repeat(64)};
 const cache={rosterVersion:roster.sha256,day:'20261109',live:true,baseResearch:false,validUntil:now+1000,ts:now,max:1,busy:false,batch:previous,batchAt:S.stocksAt,batchVersion:S.stocksVersion,data:{board:'all',items:previous,count:1}};
 const scan=vm.runInNewContext(original[0]+'\nquantPicksScan;',{Date:Clock,S,require:require('node:module').createRequire(path.resolve(__dirname,'../server.js')),
  marketDisplaySession:()=>({trading:true,day:'20261109'}),_quantPicksCache:cache,exchangeRoster:{forDay(day){assert.equal(day,'2026-11-09');return roster;}}});
 // A generation without a captured input witness is not a reusable
 // publication. Install the actual producer's witness, never a true stub.
 const unbound=await scan({max:1,cacheOnly:true});
 assert.equal(unbound.status,'computing');assert.equal(unbound.items.length,0);
 cache.inputsCurrent=require('../src/core/quote-batch-watch').watchQuoteBatch(previous);
 assert.equal((await scan({max:1})).items[0].price,10);
 cache.busy=true;roster.sha256='d'.repeat(64);
 const replaced=await scan({max:1});assert.equal(replaced.status,'computing');assert.equal(replaced.items.length,0);
 roster.sha256=cache.rosterVersion;
 assert.equal((await scan({max:1})).items[0].price,10);
 previous[0].quality={revoked:true};
 const mutated=await scan({max:1});assert.equal(mutated.status,'computing');assert.equal(mutated.items.length,0);
 delete previous[0].quality;
 assert.equal((await scan({max:1})).items[0].price,10);
 S.stocks=[{code:'000001',price:11}];S.stocksAt=now-500;S.stocksVersion='b'.repeat(64);cache.busy=true;
 const stale=await scan({max:1});assert.equal(stale.status,'computing');assert.equal(stale.items.length,0);
});
test('Friday recovered auction and Monday stock quotes never mix; internal tick refuses stale send',async()=>{
 const {scan,S,events}=engine();
 S.auction.date='20261106';
 const r=await scan({board:'all',max:2,internal:true,force:true});
 assert.ok(r.auctionEvidence,JSON.stringify({result:r,events}));
 assert.equal(r.auctionEvidence.status,'stale-auction-snapshot');assert.equal(events.smoothWrites,0);
 assert.equal(r.auctionEvidence.eligibleForAuctionEvidence,false);
 assert.equal(r.items.length,2,'sector-only read-only observations can remain visible');
 assert.ok(r.items.every(x=>x.auctionPct===null&&x.auctionInputStatus==='sector-only'));
 assert.equal(events.pushed,0);
 assert.equal(events.logged,0);
 S.auction.date='20261109';S.auction.phase=0;S.auction.time='11:15:00';
 const r2=await scan({board:'all',max:2,internal:true,force:true});
 assert.equal(r2.auctionEvidence.status,'unverifiable-auction-phase');
 assert.ok(r2.items.every(x=>x.auctionPct===null));
 assert.equal(events.pushed,0);
 assert.equal(events.logged,0);
});
test('an internal scan cannot notify or log recommendations with missing candidate evidence even when auction basis is current',async()=>{
 const {scan,S,events}=engine();
 attachOpeningReceipts(S);
 S.stocks[0].quoteAt=null;S.stocks[1].canNotify=false;
 const result=await scan({board:'all',max:2,internal:true,force:true});
 assert.equal(result.items.length,2,'unverified candidates remain visible for observation');
 assert.equal(events.smoothWrites,0);
 assert.equal(events.logged,0);assert.equal(events.pushed,0);
});
test('dated cache alone cannot authorize a matched shortlist and missing flows cannot masquerade as zero',async()=>{
 const {scan,S,events}=engine();
 S.sectors[0].mainInflow=null;
 const observed=await scan({board:'all',internal:true,force:true});
 assert.equal(events.pushed,0);assert.equal(events.logged,0);
 assert.equal(observed.items[0].inflow5d,null);assert.equal(observed.items[0].drawdown3d,null);
 assert.match(observed.items[0].reasons.join(' '),/净流入 待核验/);
 assert.equal(observed.sectorView[0].avgGain,2.25);assert.equal(observed.sectorView[0].secScore,47);
 attachOpeningReceipts(S);
 S.auction.strong[0].fourteenAuctionEvidence.amount=1;
 const final=await scan({board:'all',internal:true,force:true});
 assert.equal(events.pushed,1);assert.equal(events.logged,1);
 assert.equal(final.items.find(row=>row.code==='000001').openingEvidence,null);
 assert.equal(final.items.find(row=>row.code==='000002').openingEvidence.price,10.3);
 S.auction.strong=[];const noMatch=await scan({board:'all',force:true});
 assert.equal(noMatch.sectorView.length,0);
});
test('Monday 09:00 with Friday old snapshot cannot be treated as current auction even when quoteBasis is Friday',async()=>{
 const {scan,S,events}=engine();
 const origDate=S.auction.date,origAt=S.stocksAt;
 S.auction.date='20261106';
 S.stocksAt=Date.parse('2026-11-06T15:00:00+08:00');
 // Even in a preopen integration the pure guard must reject old-Friday evidence.
 const basis=require('../src/core/auction-resonance-basis').auditAuctionResonanceBasis({
  auction:S.auction,stockSnapshotAt:S.stocksAt,
  now:Date.parse('2026-11-09T09:00:00+08:00'),
  calendarDay:'20261109',expectedDay:'20261106',stockSnapshotDay:'20261106'
 });
 assert.equal(basis.eligibleForAuctionEvidence,false);
 assert.equal(basis.status,'stale-auction-snapshot');
 S.auction.date=origDate;S.stocksAt=origAt;
 assert.equal(events.logged,0);assert.equal(events.pushed,0);
});
test('pure EMA preview leaves global trend map unchanged, internal observation still advances',()=>{
 const match=/function scoreSmoothOf\(code, raw, dryRun = false\) \{[\s\S]*?\n\}/.exec(server);
 assert.ok(match);
 const hist=new Map();
 class Clock extends Date{static now(){return now;}}
 const fn=vm.runInNewContext(match[0]+'\nscoreSmoothOf;',{Date:Clock,Math,Array,Map,
  _scoreHist:hist});
 const initial=fn('000001',80,true);
 assert.equal(initial.rawScore,80);
 assert.equal(hist.size,0,'preview without prior observation cannot create EMA state');
 fn('000001',50);
 const old=JSON.stringify([...hist.entries()]);
 fn('000001',95,true);
 assert.equal(JSON.stringify([...hist.entries()]),old,'preview must not mutate nested history arrays');
 fn('000001',95);
 assert.notEqual(JSON.stringify([...hist.entries()]),old,'internal event updates EMA');
});
test('public browser route does not pass hidden internal flag; server scheduler is guarded',()=>{
 assert.match(server,/await auctionResonanceScan\(\{ force, max, board, requestCurrent \}\)/);
 const route=server.slice(server.indexOf("if (p === '/api/auction-resonance')"),
  server.indexOf('// jz 轮',server.indexOf("if (p === '/api/auction-resonance')")));
 assert.doesNotMatch(route,/internal\s*:/);
 const scheduler=server.slice(server.indexOf("setInterval(guard('auction-resonance-internal'"),
  server.indexOf("  // ── 竞价「早班车」预览："));
 assert.match(scheduler,/isReplica\(\)/);
 assert.match(scheduler,/isTradeDay\(clock\)/);
 assert.match(scheduler,/minute >= 9 \* 60 \+ 30/);
 assert.match(scheduler,/Date\.now\(\)-S\.stocksAt > 120000/);
 assert.match(scheduler,/await auctionResonanceScan\(\{force:true,max:40,board:'all',internal:true\}\)/);
});

test('withdrawn auction score pass cannot write EMA, publish or log after a dependency changes',async()=>{
 for(const cause of ['version','auction','sectors','roles','pool','day','clock']){
  const {scan,S,events}=engine();attachOpeningReceipts(S);
  events.onRead=()=>{
   if(cause==='version')S.stocksVersion='d'.repeat(64);
   if(cause==='auction')S.auction={...S.auction};
   if(cause==='sectors')S.sectors=S.sectors.slice();
   if(cause==='roles')S.ztBySector={};
   if(cause==='pool')S.ztPool=[];
   if(cause==='day')S.ztDay='20261109';
   if(cause==='clock')events.elapsed=14001;
  };
  const r=await scan({force:true,internal:true});
  assert.equal(events.smoothWrites,0,cause);assert.equal(r.status,'computing',cause);
  assert.equal(events.logged,0);assert.equal(events.pushed,0);
 }
});

test('auction cache cannot outlive role groups or their date',async()=>{
 const {scan,S,events}=engine();
 await scan();S.ztBySector={};await scan();S.ztDay='20261109';await scan();await scan();
 assert.equal(events.computed,3);
});
test('revoked, simulated, adjusted or conflicting opening evidence cannot qualify messages or learning',async()=>{
 for(const invalid of [{withdrawn:true},{quoteRetractedAt:now},{priceBasis:'qfq'},{mock:true},{sourceConflict:true},
  {quoteMode:'replay'},{mode:'cached'},{quoteProvider:'eastmoney'},{tradeDate:'2001-01-01'},{suspended:true}]){
  const {scan,S,events}=engine();
  attachOpeningReceipts(S);
  Object.assign(S.auction.strong[0],invalid);
  Object.assign(S.auction.strong[1].fourteenAuctionEvidence,invalid);
  const r=await scan({board:'all',max:2,internal:true,force:true});
  assert.equal(r.items.length,2);
  assert.ok(r.items.every(row=>row.openingEvidence===null),JSON.stringify(invalid));
  assert.equal(events.logged,0);assert.equal(events.pushed,0);
 }
});
