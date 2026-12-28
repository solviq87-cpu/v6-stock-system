'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createOpenFixture}=require('./helpers/v6-studio-fixture');
const {createV6MatchesSnapshotStore}=require('../src/core/v6-matches-snapshot');
const source=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
// The unadorned studio rows have no units or price basis. Preserve the
// original zero-turnover cases with explicit same-day shrink evidence.
function shrinkEvidence(i){
 return `{
   const q=S.stocks[${i}], k=S.klines.get(q.code);
   Object.assign(q,{preClose:10,priceBasis:'unadjusted',volume:100000,volumeUnit:'lots'});
   klineSet(q.code,{...k,adjust:'qfq',frequency:'1d',volumeUnit:'lots',sharesPerLot:100,src:'tx'});
 }`;
}
const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
async function fixture(t,setup,count=10,base=source){
 assert.ok(source.includes(anchor));
 const serverSource=base.replace(anchor,anchor+`
  S.stocksAt=Date.now()-500;
  S.stocksVersion='a'.repeat(64);
  for(const row of S.stocks)Object.assign(row,{quoteAt:Date.now()-1000,receivedAt:S.stocksAt,quoteSource:'tencent'});
  ${setup}
 `);
 const f=await createOpenFixture({serverSource,count,barEndAtLatestSession:true});
 t.after(()=>f.close());
 return f;
}
test('quant HTTP keeps live zero and missing distinct from prior K bars and reconciles the actual scan',async t=>{
 const f=await fixture(t,`
  S.stocks[0].pct=0;
  S.stocks[0].receivedAt=S.stocksAt+1; // non-winner received after the batch
  S.stocks[1].turnover=0;
  ${shrinkEvidence(1)}
  S.klines.delete('600002');
  S.stocks.push({...S.stocks[3],price:88});
  delete S.stocks[5].pct; delete S.stocks[5].turnover;
  S.stocks[6].sourceConflict=true;
  S.stocks[7].quoteAt=Date.now()+1000;
  S.stocks[9].floatCap=1000000;
 `);
 const reply=(await f.request('/api/quant-picks?board=all&max=50','POST',{})).body,items=reply.items;
 assert.ok(!items.some(x=>x.code==='600000'),'unchanged stock must not inherit a 4% gain from its K bar');
 assert.deepEqual(items.map(x=>x.code).sort(),['600001','600004','600008']);
 const zero=items.find(x=>x.code==='600001');
 assert.equal(zero.turnover,0);assert.equal(zero.turnoverRatio,0);assert.equal(zero.volRatio,null);
 assert.deepEqual(zero.hitIds,[2]);
 const coverage=reply.scanCoverage;
 assert.equal(reply.totalScanned,4);
 assert.equal(coverage.receivedRows,11);
 assert.equal(coverage.duplicateRows,1);
 assert.equal(coverage.ambiguousSymbols,1);
 assert.equal(coverage.missingHistory,1);
 assert.equal(coverage.invalidQuote,3);
 assert.equal(coverage.invalidBatchClock,2);
 assert.equal(coverage.excludedByPolicy,1);
 assert.equal(coverage.missingReceiptTime,0); // late wire rows never enter evaluated
 assert.equal(coverage.missingPct,1);
 assert.equal(coverage.missingTurnover,1);
 assert.equal(coverage.evaluated,reply.totalScanned);
 assert.equal(coverage.fullMarketCertified,false);
 assert.equal(coverage.zeroHitsVerified,false);
 assert.equal(reply.completeForScope,false);
 const matches=(await f.request('/api/v6/matches?limit=1')).body;
 assert.equal(matches.totalScanned,4);assert.equal(matches.totalStocks,3);
 assert.equal(matches.completeForScope,false);
 assert.deepEqual(matches.scanCoverage,coverage);
 const file=path.join(f.tmp,'data','v6-matches-display-snapshot.json');
 const restored=createV6MatchesSnapshotStore({file}).page({limit:50});
 assert.deepEqual(restored.scanCoverage,coverage);
 assert.equal(restored.completeForScope,false);
 assert.equal(restored.items.find(x=>x.code===zero.code).turnoverRatio,0);
 assert.equal(restored.items.find(x=>x.code===zero.code).turnover,0);
});
test('no usable K bars never certify a zero-hit scan or a completed matches snapshot',async t=>{
 const f=await fixture(t,'S.klines.clear();',3);
 const r=(await f.scan()).body;
 assert.equal(r.totalScanned,0);assert.equal(r.count,null);
 assert.equal(r.scanCoverage.missingHistory,3);
 assert.equal(r.status,'unavailable');
 assert.equal(r.completeForScope,false);
 assert.equal(r.scanCoverage.zeroHitsVerified,false);
 assert.equal((await f.request('/api/v6/matches')).body.status,'not-ready');
});
test('passive reads share the same pass, preserve zero, and never persist a simulated trend or a public snapshot',async t=>{
 const f=await fixture(t,`
   S.ztDay='20261116'; S.ztDayProbed=true;
   S.mainline={sourceDay:'20261113',items:[{sector:'旧主线'}]};
   S.stocks[1].pct=0; S.stocks[2].turnover=0;
   ${shrinkEvidence(2)}
   const smooth=scoreSmoothOf;
   scoreSmoothOf=(code,raw,dry)=>{
     if(!dry)throw Error('GET must not change score history');
     return smooth(code,raw,dry);
   };
 `,4);
 const a=(await f.request('/api/quant-picks?max=1')).body;
 assert.equal(a.items.length,1);
 assert.equal(a.scanCoverage.rule5,'not-evaluated');
 const first=(await f.request('/api/v6/matches')).body;
 const b=(await f.request('/api/quant-picks?max=50')).body;
 assert.equal(b.items.length,3);
 assert.equal(b.items.find(x=>x.code==='600002').turnoverRatio,0);
 assert.equal((await f.request('/api/v6/matches')).body.snapshotId,first.snapshotId);
 assert.equal(fs.existsSync(path.join(f.tmp,'data','v6-matches-display-snapshot.json')),false);
 const invalid=await f.request('/api/quant-picks?max=invalid');
 assert.equal(invalid.body.ok,false);assert.equal(invalid.status,400);
});
test('the existing server timer captures the batch without a browser and avoids duplicate work',async t=>{
 const f=await fixture(t,`
   setImmediate(async()=>{
     const first=await warmQuantPublication(marketDisplaySession());
     const again=await warmQuantPublication(marketDisplaySession());
     fs.writeFileSync(path.join(__dirname,'warm-test.json'),JSON.stringify({scanned:first?.totalScanned,skipped:again===undefined}));
   });
 `,4);
 const warmFile=path.join(f.tmp,'warm-test.json');
 for(let i=0;i<60&&!fs.existsSync(warmFile);i++)await new Promise(r=>setTimeout(r,50));
 assert.deepEqual(JSON.parse(fs.readFileSync(warmFile)),{scanned:4,skipped:true});
 const snapshot=(await f.request('/api/v6/matches')).body;
 assert.equal(snapshot.totalScanned,4);
 assert.equal(snapshot.scanCoverage.stockSnapshotVersion,'a'.repeat(64));
 assert.equal(snapshot.scanCoverage.expectedListed,null);
 assert.ok(fs.existsSync(path.join(f.tmp,'data','v6-matches-display-snapshot.json')));
});
test('future and corrupt daily bars cannot enter ranking or turn the whole batch into a failure',async t=>{
 const f=await fixture(t,`
   klineSet('600000',{rows:[{date:'2026-11-17',close:10,turnover:99}]});
   klineSet('600001',{rows:[null,{date:'2026-11-16',close:10,turnover:99}]});
   S.stocks[3].quoteAt=Date.parse('2026-11-13T15:00:00+08:00');
   S.stocks[4].simulated=true;
 `,5);
 const r=(await f.scan()).body;
 assert.equal(r.totalScanned,1);
 assert.equal(r.scanCoverage.invalidQuote,2);
 assert.equal(r.scanCoverage.invalidHistory,2);
 assert.deepEqual(r.items.map(x=>x.code),['600002']);
});
test('an original roster must reconcile before its denominator survives archiving',()=>{
 const {quantUniverse,quantCoverage}=require('../src/core/candidate-scan-coverage');
 const now=Date.parse('2026-11-16T14:00:00+08:00');
 const {counts}=quantUniverse([{code:'000001',name:'样本',price:10,quoteAt:now,quoteSource:'tencent'}],now);
 Object.assign(counts,{evaluated:1,expectedListed:2,listedWithoutSource:1,outsideListing:0,
  rosterHash:'a'.repeat(64),stockSnapshotAt:now,stockSnapshotVersion:'b'.repeat(64)});
 const coverage=quantCoverage(counts,1,true);
 assert.equal(coverage.expectedListed,2);
 assert.equal(coverage.fullMarketCertified,false);
 const store=createV6MatchesSnapshotStore();
 const publish=scanCoverage=>store.publish({items:[],asOf:now,totalScanned:1,board:'all',evidence:{scanCoverage}});
 assert.equal(publish({...coverage,privateInfo:'must not project'}).ok,true);
 const before=store.page();
 assert.equal(before.scanCoverage.privateInfo,undefined);
 for(const patch of [{listedWithoutSource:0},{stockSnapshotAt:now+1},{missingHistory:3},{missingPct:2}]){
  assert.equal(publish({...coverage,...patch}).ok,false);
  assert.equal(store.page().snapshotId,before.snapshotId);
 }
});

test('cold and evicted daily bars are read from the existing cache once without replacing hot data or trusting unrelated histories',async t=>{
 const f=await fixture(t,`
   const dayBars=S.klines.get('600000');
   const save=(code,extra={})=>fs.writeFileSync(path.join(KLINE_CACHE,code+'.json'),JSON.stringify({
     ...dayBars,code,src:'tx',adjust:'qfq',frequency:'1d',...extra
   }));
   S.klines.clear();
   save('600000',{rows:[...dayBars.rows.slice(0,-1),{...dayBars.rows.at(-1),ma5:'10'}]});
   save('600001',{code:'600007'});
   save('600002',{frequency:'1m'});
   save('600003',{receivedAt:Date.now()+10000});
   save('600004',{adjust:'hfq'});
   save('600005',{receivedAt:Date.now()-21*60000});
   save('600006',{rows:[...dayBars.rows.slice(0,-1),{...dayBars.rows.at(-1),symbol:'600001'}]});
   save('600007',{rows:[...dayBars.rows.slice(0,-1),{...dayBars.rows.at(-1),volume:null}]});
   save('600012',{rows:[...dayBars.rows.slice(0,-1),{...dayBars.rows.at(-1),turnover:'6'}]});
   save('600008',{code:'600004'});
   klineSet('600008',{...dayBars,code:'600008'});
   fs.writeFileSync(path.join(KLINE_CACHE,'600009.json'),'{');
   fs.symlinkSync('600000.json',path.join(KLINE_CACHE,'600010.json'));
   const oldGet=marketDisplaySession;
   marketDisplaySession=(...args)=>{if(S.klines.size>1)throw Error('read enlarged the hot cache');return oldGet(...args);};
 `,13);
 const r=(await f.scan()).body;
 assert.equal(r.totalScanned,2);
 assert.equal(r.scanCoverage.diskHistory,1);
 assert.equal(r.scanCoverage.invalidHistory,10);
 assert.equal(r.scanCoverage.missingHistory,1);
 assert.deepEqual(r.items.map(x=>x.code),['600000','600008']);
 assert.equal(r.items[0].historyStorage,'disk');
 assert.equal(r.items[1].historyStorage,'memory');
 const page=(await f.request('/api/v6/matches')).body;
 assert.equal(page.items[0].historyStorage,'disk');
 assert.equal(page.scanCoverage.diskHistory,1);
 assert.equal(page.items[0].historyReceivedAt,r.items[0].historyReceivedAt);
 // Even after the file disappears, the same publication is served from the original scan cache.
 fs.unlinkSync(path.join(f.tmp,'.kline_cache','600000.json'));
 const read=(await f.request('/api/quant-picks?max=20')).body;
 assert.deepEqual(read.scanCoverage,r.scanCoverage);
 assert.equal((await f.request('/api/v6/matches')).body.snapshotId,page.snapshotId);
});
test('a cold server can capture valid daily files on its own timer with no browser or network',async t=>{
 const f=await fixture(t,`
  const k=S.klines.get('600000');
  fs.writeFileSync(path.join(KLINE_CACHE,'600000.json'),JSON.stringify({...k,src:'tx',adjust:'qfq'}));
  S.klines.clear();
  setImmediate(async()=>{
    const result=await warmQuantPublication(marketDisplaySession());
    fs.writeFileSync(path.join(__dirname,'warm-test.json'),JSON.stringify({scanned:result?.totalScanned,hot:S.klines.size}));
  });
 `,3);
 const file=path.join(f.tmp,'warm-test.json');
 for(let i=0;i<60&&!fs.existsSync(file);i++)await new Promise(r=>setTimeout(r,50));
 assert.deepEqual(JSON.parse(fs.readFileSync(file)),{scanned:1,hot:0});
 const restored=createV6MatchesSnapshotStore({file:path.join(f.tmp,'data','v6-matches-display-snapshot.json')}).page();
 assert.equal(restored.scanCoverage.diskHistory,1);
 assert.equal(restored.items[0].historyStorage,'disk');
 assert.equal(restored.scanCoverage.zeroHitsVerified,false);
});
test('rank across disk and memory excludes corrupt leaders before taking the top 100',async t=>{
 const f=await fixture(t,`
   const hot=S.klines.get('600000');
   hot.rows.at(-5).pct=10;hot.rows.at(-6).pct=10;
   S.stocks[0].turnover=5;
   S.stocks[100].turnover=8;
   S.stocks[101].turnover=20;
   for(const i of [100,101]){
    const {code}=S.stocks[i];
    fs.writeFileSync(path.join(KLINE_CACHE,code+'.json'),JSON.stringify({...hot,code:i===101?'600000':code,adjust:'qfq',src:'tx'}));
    S.klines.delete(code);
   }
 `,102);
 const r=(await f.scan()).body;
 assert.equal(r.totalScanned,101);
 assert.equal(r.scanCoverage.invalidHistory,1);
 const page=(await f.request('/api/v6/matches?limit=100')).body;
 assert.equal(page.totalStocks,101);
 assert.equal(page.snapshotDay,new Date(page.scanCoverage.stockSnapshotAt+28800000).toISOString().slice(0,10));
 assert.equal(page.items.filter(x=>x.hitIds.includes('1')).length,100);
 assert.ok(page.items.find(x=>x.code==='600100').hitIds.includes('1'));
 const next=(await f.request('/api/v6/matches?limit=100&cursor='+page.nextCursor)).body;
 assert.deepEqual(next.items.map(x=>x.code),['600000']);
 assert.equal(next.snapshotDay,page.snapshotDay);
 assert.equal(next.items[0].hitIds.includes('1'),false);
});
test('a concurrent stock generation change during disk recovery cannot publish a mixed scan',async t=>{
 const f=await fixture(t,`
   S.klines.delete('600000');
   const list=fs.promises.readdir;
   fs.promises.readdir=async(...args)=>{
     const files=await list(...args);
     if(args[0]===KLINE_CACHE)S.stocksVersion='b'.repeat(64);
     return files;
   };
 `,16);
 const r=(await f.request('/api/quant-picks?board=all','POST',{})).body;
 assert.equal(r.status,'computing');assert.deepEqual(r.items,[]);assert.equal(r.count,null);assert.equal(r.completeForScope,false);
 assert.equal((await f.request('/api/v6/matches')).body.status,'not-ready');
 assert.equal(fs.existsSync(path.join(f.tmp,'data','v6-matches-display-snapshot.json')),false);
});

test('abnormal movement GET cannot start daily collection or publish a false complete denominator',async t=>{
 const f=await fixture(t,`
  const k=S.klines.get('600000');
  const rows=k.rows.slice(-4).map((r,i)=>({...r,close:i===3?13:10,high:i===3?13:10.6}));
  S.klines.clear();
  klineSet('600000',{...k,rows});
  fs.writeFileSync(path.join(KLINE_CACHE,'600001.json'),JSON.stringify({...k,rows,code:'600001'}));
  const original=klineRows;
  klineRows=async(...args)=>{
    if(!args[2]?.cacheOnly){fs.appendFileSync(path.join(__dirname,'ab-source.txt'),args[0]+'\\n');return [];}
    return original(...args);
  };
 `,4);
 const view=(await f.request('/api/abnormal-move','GET',null,f.viewerToken)).body;
 assert.equal(view.locked,true);
 const r=(await f.request('/api/abnormal-move?max=1&force=1')).body;
 assert.equal(fs.existsSync(path.join(f.tmp,'ab-source.txt')),false);
 assert.equal(r.count,1);assert.equal(r.total,2);
 assert.equal(r.totalScanned,2);assert.equal(r.scanCoverage.eligible,4);
 assert.equal(r.scanCoverage.missingHistory,2);assert.equal(r.scanCoverage.unprocessed,0);
 assert.equal(r.scanCoverage.zeroHitsVerified,false);
 const more=(await f.request('/api/abnormal-move?max=100')).body;
 assert.deepEqual(more.items.map(x=>x.code),['600000','600001']);
 assert.equal(more.count,2);
 assert.equal((await f.request('/api/abnormal-move?max=nan')).status,400);
 const explicit=(await f.request('/api/abnormal-move?max=1','POST',{})).body;
 assert.equal(explicit.items.length,1);assert.ok(fs.existsSync(path.join(f.tmp,'ab-source.txt')));
});
test('abnormal movement read with no usable cached history reports unknown, never zero',async t=>{
 const f=await fixture(t,'S.klines.clear();',3);
 const r=(await f.request('/api/abnormal-move')).body;
 assert.equal(r.totalScanned,0);assert.equal(r.total,null);assert.equal(r.count,null);
 assert.equal(r.status,'unavailable');assert.equal(r.scanCoverage.missingHistory,3);
});
test('abnormal movement reconciles failed history inside missing, including stale receipt, basis and identity',async t=>{
 const f=await fixture(t,`
   const daily=S.klines.get('600000');
   S.klines.delete('600001');
   klineSet('600002',{...daily,code:'600002',receivedAt:Date.now()-6*60000});
   klineSet('600003',{...daily,code:'600003',rows:daily.rows.slice(-3)});
   klineSet('600004',{...daily,code:'600004',rows:daily.rows.slice(0,-1)});
   klineSet('600005',{...daily,code:'600005',priceBasis:'unadjusted'});
   klineSet('600006',{...daily,code:'600000'});
   fs.writeFileSync(path.join(KLINE_CACHE,'600007.json'),'{');
   S.klines.delete('600007');
   S.stocks[8].tradeDate='2000-01-01';
   S.klines.delete('600009');
   klineSet('600010',{...daily,code:'600010',receivedAt:null});
   klineSet('600011',{...daily,code:'600011',rows:daily.rows.map((row,i)=>i?row:{...row,mock:true})});
 `,12);
 const r=(await f.request('/api/abnormal-move')).body,c=r.scanCoverage;
 assert.equal(c.eligible,12);assert.equal(c.evaluated,1);
 assert.equal(c.evaluated+c.missingHistory+c.unprocessed,c.eligible);
 assert.equal(c.failedWithinMissing,4);
 assert.deepEqual(c.missingByReason,{cacheMiss:2,expired:1,shortHistory:1,wrongSession:1,
   invalidHistory:3,cacheReadFailed:1,quoteMismatch:1,unknownReceipt:1});
 assert.equal(c.missingSamples.length,c.missingHistory);
 assert.equal(c.evaluatedByLayer.memory,1);
 assert.equal(c.reportedHits,null);
 assert.equal(c.fullMarketCertified,false);
});

test('intraday move uses a fresh original tick and three preceding sessions without renewing expired daily bars',async t=>{
 const f=await fixture(t,`
   const dates=['2026-11-11','2026-11-12','2026-11-13','2026-11-16'];
   const bars=dates.map((date,i)=>({date,open:10,high:11,low:9,close:i===3?9:10,volume:500}));
   for(const [i,q] of S.stocks.entries()){
     Object.assign(q,{price:12.5,priceBasis:'unadjusted',preClose:i===2?11:10,tradeDate:dates[3],
       volume:200,volumeUnit:'lots',canNotify:true,canTrade:true,quoteAt:Date.now()-(i===3?16001:1000)});
     klineSet(q.code,{code:q.code,rows:i===1?bars:bars.slice(0,3),src:'tx',frequency:'1d',adjust:'qfq',receivedAt:Date.now()-360000});
   }
 `,4);
 const r=(await f.request('/api/abnormal-move')).body,c=r.scanCoverage;
 assert.deepEqual(c.intradayEndpoints,{wrongSession:1,expired:1});
 assert.deepEqual(c.endpointExcluded,{previousCloseMismatch:1,unusableQuote:1});
 assert.equal(c.evaluated,2);
 assert.equal(c.missingHistory,2);
 assert.equal(c.reportedHits,2);assert.equal(c.fullMarketCertified,false);
 assert.equal(r.items.length,2);
 for(const {historyEvidence:e} of r.items){
   assert.equal(e.endBasis,'intraday-quote');
   assert.equal(e.endClose,null);
   assert.equal(e.endPrice,12.5);
   assert.equal(e.historyThrough,'2026-11-13');
   assert.equal(e.expiresAt-e.endQuoteAt,15000);
 }
});

test('pool 08 and mobile project the same bounded move cache without advancing the scheduled producer',async t=>{
 const f=await fixture(t,`
   const dates=['2026-11-11','2026-11-12','2026-11-13'];
   const rows=dates.map(date=>({date,open:10,high:11,low:9,close:10,volume:500}));
   for(const q of S.stocks){
     Object.assign(q,{price:12.5,priceBasis:'unadjusted',preClose:10,tradeDate:'2026-11-16',
       volume:200,volumeUnit:'lots',canNotify:true,canTrade:true});
     klineSet(q.code,{code:q.code,rows,src:'tx',frequency:'1d',adjust:'qfq',receivedAt:Date.now()-360000});
   }
 `,3);
 const first=(await f.request('/api/abnormal-move?max=1')).body;
 assert.equal(first.items.length,1);
 assert.equal(first.total,3);
 const all=(await f.request('/api/abnormal-move?max=100')).body;
 const state=(await f.request('/api/state')).body.abMove;
 assert.deepEqual(state.items,all.items);
 assert.equal(state.stockSnapshotVersion,first.stockSnapshotVersion);
 assert.equal(state.validThrough,first.asOf+14000);
 assert.equal((await f.request('/api/mobile-digest','GET',null,f.viewerToken)).status,403);
 const mobile=(await f.request('/api/mobile-digest')).body.abMove;
 assert.equal(mobile.count,3);
 assert.equal(mobile.validThrough,first.validThrough);
 assert.ok(first.barsVersion>0);
 assert.equal(state.barsVersion,first.barsVersion);
 assert.equal(mobile.barsVersion,first.barsVersion);
 assert.deepEqual(mobile.top.map(row=>row.code),all.items.map(row=>row.code));
});

test('daily eviction invalidates live movement projections without mutating historical snapshots',()=>{
 const vm=require('node:vm');
 const S={klines:new Map(),stocks:[],stocksAt:10,stocksVersion:'v1'};
 const cache={};
 const methods=source.slice(source.indexOf('const KLINE_MEM_TTL ='),source.indexOf('let _sweepDay ='))+
   source.slice(source.indexOf('function mobileAbnormalMove('),source.indexOf('// jz 轮：盘中强势票扫描'));
 const {klineSet,sweepKlineMemory,abnormalMoveView:project,mobileAbnormalMove:mobile}=vm.runInNewContext(
   methods+'\n({klineSet,sweepKlineMemory,abnormalMoveView,mobileAbnormalMove})',
   {S,Date:{now:()=>10},_abMoveCache:cache,ABMOVE_CACHE_MS:60000});
 klineSet('600001',{});
 const row={asOf:11,barsVersion:S.klineRevision,stockSnapshotVersion:'v1',items:[{code:'600001'}],total:1,count:1};
 Object.assign(cache,{ts:11,data:row,batch:S.stocks,batchAt:10,batchVersion:'v1',barsVersion:S.klineRevision});
 sweepKlineMemory(10+1800000);
 assert.equal(project(row,'state',true,12).count,1);
 sweepKlineMemory(11+1800000);
 assert.equal(S.klines.size,0);
 for(const kind of ['state','mobile']){
   const original=kind==='state'?row:mobile(row);
   const view=project(original,kind,true,13);
   assert.equal(view.status,'stale');
   assert.equal(view.count,null);
   assert.equal(view.previousObservation,original);
   assert.equal(project(original,kind,false,13),original);
 }
 for(let i=0;i<1501;i++)klineSet(String(i),{});
 const revision=S.klineRevision;
 sweepKlineMemory(11);
 assert.equal(S.klines.size,1000);
 assert.ok(S.klineRevision>revision);
 const after=S.klineRevision;
 sweepKlineMemory(11);
 assert.equal(S.klineRevision,after);
});

test('an expired or superseded movement record stays historical for both projections',()=>{
 const vm=require('node:vm');
 const fn=source.slice(source.indexOf('function mobileAbnormalMove('),source.indexOf('// jz 轮：盘中强势票扫描'));
 const S={stocks:[],stocksAt:10,stocksVersion:'v1',klineRevision:1};
 const data={asOf:11,validThrough:15,hasIntradayEndpoints:true,stockSnapshotVersion:'v1',items:[{code:'600001'}],total:1};
 const cache={ts:11,data,batch:S.stocks,batchAt:10,batchVersion:'v1',barsVersion:1};
 const {project,summary}=vm.runInNewContext(fn+'\n({project:abnormalMoveView,summary:mobileAbnormalMove})',
   {S,_abMoveCache:cache,ABMOVE_CACHE_MS:60000,isContinuousTrading:()=>true});
 assert.equal(project(null,'state',true,15).count,1);
 assert.equal(project(null,'state',false,15),null);
 for(const kind of ['state','mobile']){
   const row=kind==='state'?data:summary(data);
   const stale=project(row,kind,true,16);
   assert.equal(stale.count,null);assert.equal(stale.status,'stale');
   assert.equal(stale.previousObservation,row);
   assert.equal(project(row,kind,false,16).count,null);
 }
 S.stocksVersion='v2';
 assert.equal(project(data,'state',true,14).count,null);
 assert.equal(data.items.length,1);
});

test('dated but partial closing candles stay out of pool 08 on both read and retry',async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture');
 const serverSource=source.replace(anchor,anchor+`
   S.stocksAt=Date.now()-500;
   S.stocksVersion='e'.repeat(64);
   const closeBars=new Map();
   for(const [i,q] of S.stocks.entries()){
     Object.assign(q,{quoteSource:'tencent',price:12.5,priceBasis:'unadjusted',preClose:10,
       tradeDate:'2026-11-16',quoteAt:Date.parse('2026-11-16T15:01:00+08:00'),
       receivedAt:Date.now()-60000,quoteFreshness:'stale',volume:20000,volumeUnit:'shares',canTrade:false,canNotify:false});
     const rows=['2026-11-11','2026-11-12','2026-11-13','2026-11-16'].map((date,j)=>({
       date,open:10,high:13,low:9,close:j!==3?10:i===1?12.51:12.5,volume:i===2?80:200}));
     const k={code:q.code,rows,src:'ths',volumeUnit:'lots',frequency:'1d',adjust:'qfq',receivedAt:Date.now()-1000};
     klineSet(q.code,k);
     closeBars.set(q.code,k);
   }
   em.fetchKline=async code=>closeBars.get(code);
 `);
 const f=await createFixture({count:3,serverSource,clockOffsetMs:Date.parse('2026-11-16T15:30:00+08:00')-Date.now()});
 t.after(()=>f.close());
 for(const method of ['GET','POST']){
   const r=(await f.request('/api/abnormal-move?max=100',method,method==='POST'?{}:null)).body;
   assert.deepEqual(r.scanCoverage.missingByReason,{closingPriceConflict:1,closingVolumeConflict:1});
   assert.equal(r.scanCoverage.failedWithinMissing,2);
   assert.equal(r.scanCoverage.retried,method==='POST'?2:0);
   assert.equal(r.scanCoverage.evaluated,1);
   assert.equal(r.scanCoverage.zeroHitsVerified,false);
   assert.deepEqual(r.items.map(x=>x.code),['600000']);
 }
});

test('archive-only GET after reopening never starts a new scan and preserves viewer boundaries',async t=>{
 const f=await fixture(t,'');
 for(const path of ['quant-picks','intraday-strong','auction-resonance','shortline','preseal','wash-trend']){
  const url='/api/'+path+'?archiveOnly=1';
  const editor=await f.request(url);
  assert.equal(editor.body.freezeUnavailable,true,path);
  assert.equal(editor.body.marketFrozen,true,path);
  assert.match(editor.headers['cache-control'],/no-store/);
  const viewer=await f.request(url,'GET',null,f.viewerToken);
  assert.equal(viewer.status,403,path);assert.equal(viewer.body.items,undefined);
 }
 assert.equal((await f.request('/api/v6/matches')).body.status,'not-ready');
});

test('pool failures are neither a zero-hit archive nor a wider board fallback',async t=>{
 const f=await fixture(t,`
  const failScan=async()=>{throw Error('internal scan context');};
  auctionResonanceScan=intradayStrongScan=washTrendScan=quantPicksScan=failScan;
 `);
 for(const path of ['quant-picks','auction-resonance','intraday-strong','wash-trend']){
  const r=(await f.request('/api/'+path+'?board=main','POST',{})).body;
  assert.equal(r.ok,false,path);assert.equal(r.status,'error',path);
  assert.equal(r.count,undefined);assert.equal(r.total,undefined);
  assert.notEqual(r.boardFallback,true);assert.doesNotMatch(JSON.stringify(r),/internal scan context/);
  assert.equal((await f.request('/api/'+path+'?board=main&archiveOnly=1')).body.freezeUnavailable,true);
 }
});

// The handler rechecks the actual published batch and dated coverage before
// returning a cached scan, including a board fallback. Preserve object identity.
const washPublicationFixture=`
 function publishFixtureWash(data,version=S.stocksVersion){
  const now=Date.now(),stockSnapshotAt=S.stocksAt;
  Object.assign(data,{asOf:now,day:'20261116',stockSnapshotAt,stockSnapshotVersion:version,
    washCoverage:{stockSnapshotAt,stockSnapshotVersion:version,publishedAt:now}});
  _washTrendCache[data.board]={ts:now,batch:S.stocks,batchAt:S.stocksAt,batchVersion:S.stocksVersion,data};
  return data;
 }
`;
test('undated wash rows and an empty board without a batch cannot be used for a read or a fallback',async t=>{
 const f=await fixture(t,`
  const retainedWash={board:'all',count:2,items:[{code:'600000'},{code:'600001'}]};
  washTrendScan=async({board})=>board==='main'?{board,count:0,items:[]}:retainedWash;
  setTimeout(()=>{
   const now=Date.now();
   _washTrendCache.main={ts:now,batch:S.stocks,batchAt:S.stocksAt,batchVersion:S.stocksVersion,
    data:{board:'main',day:'20261116',asOf:now,stockSnapshotAt:S.stocksAt,stockSnapshotVersion:S.stocksVersion,
     items:[{code:'600000',price:10}],count:1}};
  },0);
 `);
 for(const board of ['main','all']){
  const {body}=await f.request('/api/wash-trend?board='+board+'&max=1','POST',{});
  assert.equal(body.status,'computing');assert.equal(body.count,null);assert.deepEqual(body.items,[]);
  assert.equal(body.canNotify,false);assert.equal(body.canTrade,false);assert.notEqual(body.boardFallback,true);
 }
 const {body}=await f.request('/api/wash-trend?board=main');
 assert.equal(body.status,'not-ready');assert.equal(body.count,undefined);assert.deepEqual(body.items,[]);
});
test('wash POST limits reused busy and fallback rows without truncating the original report',async t=>{
 const f=await fixture(t,`
  ${washPublicationFixture}
  const retainedWash={board:'all',count:2,items:[{code:'600000'},{code:'600001'}]};
  washTrendScan=async({board})=>publishFixtureWash(board==='main'?{board,count:0,items:[]}:retainedWash);
 `);
 for(const board of ['all','main']){
  const {body,status}=await f.request('/api/wash-trend?board='+board+'&max=1','POST',{});
  assert.equal(status,200);
  assert.equal(body.count,2);
  assert.deepEqual(body.items.map(r=>r.code),['600000']);
  if(board==='main')assert.equal(body.boardFallback,true);
 }
 const full=(await f.request('/api/wash-trend?max=2','POST',{})).body;
 assert.deepEqual(full.items.map(r=>r.code),['600000','600001']);
 assert.notEqual(full.boardFallback,true);
});

test('published wash read never starts the producer, even on a miss, forced request or stale publication',async t=>{
 const f=await fixture(t,`
  ${washPublicationFixture}
  washTrendScan=async()=>{throw Error('unexpected producer');};
  setTimeout(()=>{
   for(const board of ['main','gem']){
    publishFixtureWash({board,items:[{code:'600000',price:10}],count:1},board==='main'?S.stocksVersion:'b'.repeat(64));
   }
  },0);
 `);
 const url='/api/wash-trend/published?force=1';
 for(const path of ['/api/wash-trend','/api/wash-trend?force=1','/api/wash-trend?publishedOnly=1']){
  const miss=await f.request(path);
  assert.equal(miss.body.status,'not-ready');assert.equal(miss.body.canNotify,false);
  assert.equal(miss.body.count,undefined);assert.match(miss.headers['cache-control'],/no-store/);
 }
 for(const path of [url,'/api/wash-trend?publishedOnly=1']){
  assert.equal((await f.request(path,'POST',{})).status,405);
 }
 const main=await f.request('/api/wash-trend?board=main');
 assert.equal(main.body.publishedOnly,true);assert.equal(main.body.items[0].code,'600000');
 for(const board of ['all','gem']){
  const r=await f.request(url+'&board='+board);
  assert.equal(r.body.status,'not-ready');assert.equal(r.body.count,undefined);
  assert.match(r.headers['cache-control'],/no-store/);
 }
 const r=(await f.request(url+'&board=main')).body;
 assert.equal(r.snapshotDay,'20261116');assert.equal(r.items[0].code,'600000');
 assert.equal(r.canNotify,false);assert.equal(r.canTrade,false);assert.equal(r.liveCertified,false);
 assert.equal((await f.request('/api/wash-trend?archiveOnly=1')).body.freezeUnavailable,true);
 const viewer=await f.request(url+'&board=main','GET',null,f.viewerToken);
 assert.ok(viewer.status===403||viewer.body.locked);
});

test('live pool evidence date follows the original quote publication, never the request or an index',async t=>{
 const f=await fixture(t,'');
 const r=(await f.request('/api/quant-picks?max=50')).body;
 assert.equal(r.snapshotDay,'20261116');
 assert.equal(r.stockSnapshotVersion,'a'.repeat(64));
 for(const key of ['marketFrozen','freezeUnavailable','snapshotRetained','boardFallback'])
  assert.equal(r[key],false,key);
 const old=await fixture(t,`
  for(const row of S.stocks)row.quoteAt-=3*86400000;
  S.candidatePool=[{code:'600002',quoteAt:Date.now()-100,price:11,quoteSource:'tencent'}];
 `);
 const legacy=(await old.request('/api/quant-picks?max=50')).body;
 assert.notEqual(legacy.snapshotDay,'20261116');
});

test('quant research ranking rejects unclocked, expired and source-disabled observations and expires the full cached ranking',async t=>{
 const f=await fixture(t,`
  S.stocks[0].quoteAt=Date.now()-600001;
  S.stocks[1].quoteAt=Date.now()-600000;
  delete S.stocks[2].quoteAt;
  delete S.stocks[3].receivedAt;
  S.stocks[4].canTrade=false;
  const originalNow=Date.now;
  Date.now=()=>originalNow()+(globalThis.advanceQuoteClock||0);
  const previousQuantScan=quantPicksScan;
  quantPicksScan=async o=>{const x=await previousQuantScan(o);globalThis.advanceQuoteClock=1;return x;};
 `);
 const first=(await f.request('/api/quant-picks?max=50')).body;
 assert.equal(first.scanCoverage.invalidQuote,4);
 assert.ok(first.items.some(x=>x.code==='600001'));
 const hit=first.items.find(x=>x.code==='600001');
 assert.deepEqual([hit.quoteUse,hit.canTrade,hit.canNotify],['base-research-only',false,false]);
 const matches=(await f.request('/api/v6/matches')).body;
 assert.ok(matches.items.some(x=>x.code==='600001'));
 assert.equal(matches.scanCoverage.baseResearchUntil,first.asOf);
 assert.equal(matches.scanCoverage.canTrade,false);
 const next=(await f.request('/api/quant-picks?max=50')).body;
 assert.equal(next.scanCoverage.invalidQuote,5);
 assert.ok(!next.items.some(x=>x.code==='600001'));
});

test('older quotes extend the public research pass without entering the original archival input',async t=>{
 const f=await fixture(t,`
  for(const row of S.stocks)row.quoteAt=Date.now()-16000;
  const scan=quantPicksScan;
  quantPicksScan=async opts=>{
   const display=await scan(opts);
   const internal=await scan({...opts,internal:true,force:true});
   return {...display,internalStatus:internal.status,internalInvalidQuote:internal.scanCoverage.invalidQuote};
  };
 `,3);
 const view=(await f.request('/api/quant-picks?board=all&max=50','POST',{})).body;
 assert.equal(view.scanCoverage.invalidQuote,0);
 assert.ok(view.items.length);
 assert.ok(view.items.every(row=>row.canTrade===false&&row.canNotify===false));
 assert.equal(view.internalStatus,'unavailable');
 assert.equal(view.internalInvalidQuote,3);
 assert.equal(fs.existsSync(path.join(f.tmp,'data','v6-matches-display-snapshot.json')),false);
});

test('intraday HTTP: an expired feed is unknown, never empty, and invalid limits cannot poison the cache',async t=>{
 const f=await fixture(t,`
  for(const row of S.stocks)row.quoteAt=Date.now()-600001;
 `,3);
 const r=(await f.request('/api/intraday-strong')).body;
 assert.equal(r.status,'unavailable');
 assert.equal(r.count,null);
 assert.equal(r.invalidQuote,3);
 for(const max of ['x','2.3','0','-1']){
  assert.equal((await f.request('/api/intraday-strong?max='+max)).status,400);
 }
});

test('intraday momentum admits same-session basic quote inputs for research only',async t=>{
 const f=await fixture(t,`
  for(const row of S.stocks)Object.assign(row,{quoteAt:Date.now()-16000,quoteSource:'eastmoney',priceBasis:'unadjusted',speed:1,amount:3e8,turnover:5});
  S.stocks[2].quoteSource='tencent';
  const reads=[],read=klineRows,scan=intradayStrongScan;
  klineRows=async(...args)=>{
   const rows=await read(...args);
   reads.push({cacheOnly:args[2]?.cacheOnly===true,count:rows.length});
   return rows;
  };
  intradayStrongScan=async opts=>({...await scan(opts),observedCacheOnlyReads:reads});
 `,3);
 const r=(await f.request('/api/intraday-strong')).body;
 assert.equal(r.status,'ready');
 assert.equal(r.momentumScope.eligibleQuotes,3);
 assert.equal(r.momentumScope.missingInputs,1);
 assert.equal(r.items.length,2);
 assert.equal(r.observedCacheOnlyReads.length,2);
 assert.ok(r.observedCacheOnlyReads.every(read=>read.cacheOnly&&read.count>=15));
 assert.equal(r.momentumScope.fullMarketCertified,false);
 assert.ok(r.items.every(row=>row.quoteUse==='base-research-only'&&row.canTrade===false&&row.canNotify===false));
});

test('six-rule profit evidence retains precise units, zero and missing after restart',async t=>{
 const f=await fixture(t,`
  [0.694,0,1,75,105,true,'0.8',-1,0.5].forEach((v,i)=>S.stocks[i].profitRatio=v);
  S.stocks[2].profitRatioUnit='percent';
  S.stocks[8].profitRatioUnit='unverified-unit';
 `,9);
 const reply=(await f.request('/api/quant-picks?board=all&max=50','POST',{})).body;
 const stored=createV6MatchesSnapshotStore({file:path.join(f.tmp,'data','v6-matches-display-snapshot.json')}).page({limit:50});
 const matches=(await f.request('/api/v6/matches')).body;
 assert.equal(reply.archiveStatus,'saved');
 assert.match(reply.matchArchiveChecksum,/^[a-f0-9]{64}$/);
 assert.equal(reply.snapshotId,matches.snapshotId);
 assert.notEqual(reply.snapshotId,stored.snapshotId);
 for(const publication of [matches,stored]){
  assert.equal(publication.matchArchiveChecksum,reply.matchArchiveChecksum);
  assert.equal(publication.asOf,reply.asOf);
  assert.deepEqual(publication.scanCoverage,reply.scanCoverage);
  const decisions=data=>data.items.map(x=>[x.code,x.quoteAt,x.price,x.score,x.hit.map(h=>[String(h.id),h.text])]);
  assert.deepEqual(decisions(publication),decisions(reply));
 }
 for(const output of [reply,stored]){
  const rows=output.items.slice().sort((a,b)=>a.code.localeCompare(b.code));
  assert.equal(rows.length,9);
  assert.deepEqual(rows.map(x=>x.profitRatio),[0.694,0,0.01,0.75,null,null,null,null,null]);
  assert.equal(rows[0].profitRatioBasis,'snapshot-ratio');
  assert.equal(rows[2].profitRatioBasis,'snapshot-percent');
  for(const row of rows.slice(4))assert.equal(row.profitRatioBasis,null);
 }
});

test('four pool POST actions require edit and reject ambiguous limits before invoking any producer',async t=>{
 const f=await fixture(t,`
  auctionResonanceScan=intradayStrongScan=washTrendScan=quantPicksScan=async()=>{throw Error('unexpected scan');};
 `);
 for(const name of ['quant-picks','auction-resonance','intraday-strong','wash-trend']){
  const url='/api/'+name;
  const denied=await f.request(url,'POST',{},f.viewerToken);
  assert.equal(denied.body.locked,true,name);
  assert.equal(denied.status,403,name);
  assert.equal(denied.body.items,undefined);
  const archived=(await f.request(url+'?archiveOnly=1','GET',null,f.viewerToken)).body;
  assert.equal(archived.locked,true,name);assert.equal(archived.items,undefined);
  assert.equal((await f.request(url+'?archiveOnly=1')).body.freezeUnavailable,true,name);
  for(const query of ['max=x','max=1.5','max=0','max=-1','max=5&max=2','max=1e2','archiveOnly=1']){
   const r=await f.request(url+'?'+query,'POST',{});
   assert.equal(r.status,400,name+query);
   assert.equal(r.body.ok,false);
   assert.equal(r.body.items,undefined);
  }
 }
});

test('dated roster filters before ranking for all and main boards',async t=>{
 const f=await fixture(t,`
  const realScan=quantPicksScan;
  let rosterMode=0;
  quantPicksScan=opts=>{
   rosterMode=opts.max-48;
   return realScan(opts);
  };
  exchangeRoster.forDay=day=>{
   const codes=new Set(S.stocks.slice(1).map(s=>s.code));
   if(rosterMode===1)codes.add('600000');
   return {day,codes,sha256:String(rosterMode).repeat(64),receivedAt:S.stocksAt+(rosterMode===2?1:0)};
  };
 `);
 const read=async (board,max=48)=>(await f.request('/api/quant-picks?board='+board+'&max='+max)).body;
 const data=await read('all');
 assert.equal(data.scanCoverage.outsideListing,1);
 assert.equal(data.scanCoverage.excludedOutsideListing,1);
 assert.equal(data.totalScanned,9);
 assert.equal(data.items.some(r=>r.code==='600000'),false);
 const main=await read('main');
 assert.equal(main.totalScanned,9);
 assert.equal(main.scanCoverage.excludedOutsideListing,1);
 const next=await read('main',49);
 assert.equal(next.scanCoverage.rosterHash,'1'.repeat(64));
 assert.equal(next.totalScanned,10);
 const later=await read('main',50);
 assert.equal(later.scanCoverage.rosterHash,null);
 assert.equal(later.scanCoverage.outsideListing,null);
 assert.equal(later.scanCoverage.fullMarketCertified,false);
});

test('quant timer commits scores only after final ranking validation with an applicable roster',async t=>{
 const f=await fixture(t,`
  let mode;
  exchangeRoster.forDay=day=>mode===48?null:({day,codes:new Set(S.stocks.map(x=>x.code)),sha256:'b'.repeat(64),receivedAt:S.stocksAt});
  const real=quantPicksScan,smooth=scoreSmoothOf;
  scoreSmoothOf=(...args)=>{
   const x=smooth(...args);
   if(mode===49)S.stocksVersion='d'.repeat(64);
   return x;
  };
  quantPicksScan=async opts=>{
   mode=opts.max;
   const result=await real({...opts,internal:true,force:true});
   return {...result,observedWrites:_scoreHist.size};
  };
 `,4);
 const read=async max=>(await f.request('/api/quant-picks?max='+max)).body;
 const withdrawn=await read(49);
 assert.equal(withdrawn.status,'computing');assert.equal(withdrawn.observedWrites,0);
 const unknown=await read(48);
 assert.ok(unknown.items.length);assert.equal(unknown.observedWrites,0);
 const accepted=await read(50);
 assert.ok(accepted.items.length);assert.equal(accepted.observedWrites,accepted.items.length);
});

test('an unbound daily snapshot is a gap in both market scans even when its file or map key matches',async t=>{
 const f=await fixture(t,`
   const {code,symbol,...unbound}=S.klines.get('600000');
   klineSet('600000',unbound);
   S.klines.delete('600001');
   fs.writeFileSync(path.join(KLINE_CACHE,'600001.json'),JSON.stringify(unbound));
   klineSet('600002',{...unbound,symbol:'600002'});
 `,3);
 const quant=(await f.request('/api/quant-picks')).body;
 const moves=(await f.request('/api/abnormal-move')).body;
 assert.equal(quant.scanCoverage.invalidHistory,2);
 assert.equal(quant.scanCoverage.evaluated,1);
 assert.equal(moves.scanCoverage.missingByReason.invalidHistory,2);
 assert.equal(moves.scanCoverage.evaluated,1);
 assert.equal(moves.scanCoverage.fullMarketCertified,false);
});
test('C03 revocation at activation leaves no visible or durable matches and allows an authorized retry',async t=>{
 const activate='const activate=()=>{';
 assert.ok(source.includes(activate));
 const base=source.replace(activate,activate+`
   if(opts.requestCurrent&&!globalThis.revokedOnce){
     globalThis.revokedOnce=true;
     require('./src/research/shortline-notice-scheduler').revokeNoticeAuthority();
   }
 `);
 const f=await fixture(t,'',3,base);
 const scan=()=>f.request('/api/quant-picks?board=all&max=50','POST',{});
 const file=path.join(f.tmp,'data','v6-matches-display-snapshot.json');
 assert.equal((await scan()).status,401);
 assert.equal(fs.existsSync(file),false);
 assert.equal((await f.request('/api/v6/matches')).body.status,'not-ready');
 const retry=await scan();
 assert.equal(retry.status,200);
 assert.equal(retry.body.totalScanned,3);
 assert.equal((await f.request('/api/v6/matches')).body.totalScanned,3);
 assert.equal(createV6MatchesSnapshotStore({file}).page({limit:50}).totalScanned,3);
});

test('same batch concurrent quant readers join one scan and respect individual limits',async t=>{
 const f=await fixture(t,`
   const original=quantHistoryBatches;
   let scans=0;
   quantHistoryBatches=async function*(...args){
     if(++scans!==1)throw Error('duplicate scan');
     await new Promise(resolve=>setTimeout(resolve,250));
     yield* original(...args);
   };
 `,4);
 const replies=await Promise.all([1,50,2].map(max=>f.request('/api/quant-picks?max='+max)));
 assert.deepEqual(replies.map(r=>r.body.items.length),[1,4,2]);
 assert.equal(new Set(replies.map(r=>r.body.asOf)).size,1);
 assert.equal(fs.existsSync(path.join(f.tmp,'data','v6-matches-display-snapshot.json')),false);
});

test('live quant scan rejects a shortened turnover denominator and retains independent hits',async t=>{
 const f=await fixture(t,`
  ${shrinkEvidence(1)}
  const k=S.klines.get('600001');
  S.klines.set('600001',{...k,rows:k.rows.map((r,i)=>i===k.rows.length-3?{...r,turnover:null}:r)});
 `,3);
 const reply=(await f.request('/api/quant-picks?board=all&max=50','POST',{})).body;
 const pick=reply.items.find(x=>x.code==='600001');
 assert.equal(pick.turnoverRatio,null);
 assert.deepEqual(pick.hitIds,[2]);
 assert.equal(reply.scanCoverage.missingTurnoverRatio,1);
 assert.equal(reply.scanCoverage.completeForScope,false);
 assert.ok(reply.items.find(x=>x.code==='600000').hitIds.includes(3));
});

test('manual wash deadline covers board fallback, drops late publication and permits the next read',async t=>{
 const f=await fixture(t,`
  ${washPublicationFixture}
  let late='waiting',round=0;
  washTrendScan=async({board,requestCurrent})=>{
    if(board==='main')return publishFixtureWash({board,count:0,items:[]});
    if(round++===0){
      await new Promise(r=>setTimeout(r,350));
      late=requestCurrent()?'published':'discarded';
      return {board,count:1,items:[{code:'600001'}]};
    }
    return publishFixtureWash({board,count:1,items:[{code:'600002'}],late});
  };
 `,10,source.replace('const washReplyBudgetMs=45000;', 'const washReplyBudgetMs=50;'));
 const pending=(await f.request('/api/wash-trend?board=main','POST',{})).body;
 assert.equal(pending.status,'unavailable');
 assert.equal(pending.ok,false);
 assert.equal(pending.completeForScope,false);
 assert.equal(pending.count,null);
 assert.equal(pending.board,'main');
 assert.deepEqual(pending.items,[]);
 assert.equal(pending.canTrade,false);
 assert.equal(pending.canNotify,false);
 assert.match(pending.error,/未判定/);
 await new Promise(resolve=>setTimeout(resolve,400));
 const next=(await f.request('/api/wash-trend','POST',{})).body;
 assert.equal(next.late,'discarded');
 assert.equal(next.items[0].code,'600002');
});

test('watch uses the same closed stock identity as search, never a client name, price or unrelated batch',async t=>{
 const route=source.indexOf("  if (p === '/api/fast-stock-moves/watch')");
 assert.ok(route>0);
 const local=source.slice(0,route)+source.slice(route).replace('    const reply=(status,data)=>{',`
    const marketDisplaySession=()=>({trading:body.includes('600004')});
    const closeScanRuntime={read:()=>({day:'2026-12-22',candidates:[],reportedBars:new Map([
      ['600001',{quote:{code:'600001',tradeDate:'2026-12-22',name:'同批',price:72}}],
      ['600002',{quote:{code:'600002',tradeDate:'2026-12-21',name:'错日'}}],
      ['600003',{quote:{code:'600001',tradeDate:'2026-12-22',name:'错股'}}],
      ['600004',{quote:{code:'600004',tradeDate:'2026-12-22',name:'盘中禁用'}}]
    ])})};
    const reply=(status,data)=>{`);
 const f=await fixture(t,'S.stocks=[];S.candidatePool=[];',1,local);
 const path='/api/fast-stock-moves/watch';
 for(const code of ['600001','600002','600003','600004']){
  const result=await f.request(path,'POST',{code,enabled:true,name:'client'});
  assert.equal(result.body.ok,true);
  assert.deepEqual(result.body.items.find(x=>x.code===code),{code,name:code==='600001'?'同批':''});
 }
 assert.equal((await f.request(path)).body.items.length,4);
});

test('a zero-turnover row with no units and basis cannot inherit a shrink hit from an unbound daily series',async t=>{
 const f=await fixture(t,'S.stocks[0].turnover=0;',1);
 const r=(await f.request('/api/quant-picks?max=1')).body;
 assert.equal(r.totalScanned,1);
 assert.equal(r.scanCoverage.missingVolumeHistory,1);
 assert.equal(r.scanCoverage.zeroHitsVerified,false);
 assert.equal(r.items.length,0);
 assert.equal((await f.request('/api/v6/matches')).body.totalStocks,0);
});
