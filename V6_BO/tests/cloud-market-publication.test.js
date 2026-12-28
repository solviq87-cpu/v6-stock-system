'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {createRequire}=require('node:module');
const serverFile=require.resolve('../server.js');
const serverSource=fs.readFileSync(serverFile,'utf8');
const {createMarketSnapshotRuntime}=require('../src/server/market-snapshot-runtime');
const {buildSystemReadiness}=require('../src/core/system-readiness');
const now=Date.parse('2026-11-30T10:00:00+08:00');
const rows=(price=10)=>Array.from({length:100},(_,i)=>({code:String(600000+i),price,
  quoteAt:now-60000,receivedAt:now-1000,quoteSource:'fixture',canTrade:false}));
function harness(t,{writeFailure=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-market-publication-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const original=rows(9),S={stocks:original,stocksAt:now-3600000},ingested=[],errors=[];
 const file=path.join(dir,'stocks_snapshot.json'),oldText=JSON.stringify({at:S.stocksAt,rows:original});
 fs.writeFileSync(file,oldText);
 const nativeRequire=createRequire(serverFile);
 const c={S,STOCKS_SNAP_FILE:file,_stocksSnapshotRuntime:null,Map,Date:class extends Date{static now(){return now;}},
  exchangeRoster:require('../src/server/exchange-roster').createExchangeRoster(dir),
  supplementMarketListings:require('../src/server/exchange-roster').createListingSupplement(),
  em:{fetchAllStocks:async()=>rows()},ingestPx:value=>ingested.push(value),_diskFail:()=>errors.push('write-failed'),
  atomicWrite:(target,text)=>{if(writeFailure)return false;fs.writeFileSync(target,text);return true;},
  require:id=>{
   if(id==='./src/server/market-snapshot-runtime'&&writeFailure){
    const module=nativeRequire(id);
    return {...module,createMarketSnapshotRuntime:options=>module.createMarketSnapshotRuntime({...options,
     write:()=>{const e=Error('private path must not escape');e.code='ENOSPC';throw e;}})};
   }
   return nativeRequire(id);
  }};
 const start=serverSource.indexOf('function setAllStocks('),end=serverSource.indexOf('// 涨跌幅符号',start);
 assert.ok(start>=0&&end>start);vm.runInNewContext(serverSource.slice(start,end),c);
 return {c,S,original,ingested,errors,file,oldText};
}
test('actual setAllStocks reports failed saving and retains the last committed consumer rows',t=>{
 const h=harness(t,{writeFailure:true});
 assert.equal(h.c.setAllStocks(rows()),false);
 assert.equal(h.S.stocks,h.original);assert.equal(h.S.stocksAt,now-3600000);
 assert.equal(h.ingested.length,0);assert.equal(fs.readFileSync(h.file,'utf8'),h.oldText);
 assert.equal(h.errors.length,1);
});
test('actual setAllStocks commits before ingesting and preserves stale original quote times',t=>{
 const h=harness(t);let seen;
 h.c.ingestPx=value=>{seen=JSON.parse(fs.readFileSync(h.file,'utf8'));h.ingested.push(value);};
 const input=rows();assert.equal(h.c.setAllStocks(input),true);
 assert.deepEqual(seen.rows,input);assert.equal(h.S.stocks,input);
 assert.equal(h.S.stocksAt,now);assert.equal(input[0].quoteAt,now-60000);
 assert.equal(h.ingested.length,1);
});
test('actual server refresh merges concurrent callers and retries after their shared failure',async t=>{
 const h=harness(t);let release,calls=0;
 h.c.em.fetchAllStocks=()=>{calls++;return new Promise(resolve=>{release=resolve;});};
 const a=h.c.refreshAllStocks(),b=h.c.refreshAllStocks(),c=h.c.refreshAllStocks();
 assert.equal(a,b);assert.equal(b,c);await Promise.resolve();assert.equal(calls,1);
 release(rows());await Promise.all([a,b,c]);assert.equal(h.ingested.length,1);
 assert.equal(h.c.marketSnapshotRuntime().status().coalescedRequests,2);
 h.c.em.fetchAllStocks=async()=>{calls++;throw Error('private supplier credential');};
 const d=h.c.refreshAllStocks(),e=h.c.refreshAllStocks();
 const failures=await Promise.allSettled([d,e]);
 assert.ok(failures.every(x=>x.status==='rejected'&&x.reason.message==='MARKET_SOURCE_UNAVAILABLE'));
 const failed=h.c.marketSnapshotRuntime().status();assert.equal(failed.consecutiveFailures,1);
 assert.equal(failed.pendingFetches,0);assert.equal(failed.queuedFetches,0);assert.equal(h.ingested.length,1);
 h.c.em.fetchAllStocks=async()=>{calls++;return rows(11);};await h.c.refreshAllStocks();
 assert.equal(calls,3);assert.equal(h.ingested.length,2);
 const recovered=h.c.marketSnapshotRuntime().status();assert.equal(recovered.consecutiveFailures,0);
 assert.equal(recovered.recoveredAt,now);assert.equal(recovered.consumerVersion,recovered.persistedVersion);
});
test('real post-rename directory sync failure restores the original snapshot before reporting failure',t=>{
 const h=harness(t),sync=fs.fsyncSync,rename=fs.renameSync;let failed=false,replaced=false;
 fs.renameSync=(from,to)=>{const result=rename(from,to);if(to===h.file)replaced=true;return result;};
 fs.fsyncSync=fd=>{if(replaced&&!failed&&fs.fstatSync(fd).isDirectory()){failed=true;throw Error('injected directory sync failure');}return sync(fd);};
 try{assert.equal(h.c.setAllStocks(rows()),false);}finally{fs.fsyncSync=sync;fs.renameSync=rename;}
 assert.equal(failed,true);assert.equal(fs.readFileSync(h.file,'utf8'),h.oldText);
 assert.equal(h.S.stocks,h.original);assert.equal(h.ingested.length,0);
 const receipt=h.c.marketSnapshotRuntime().status();assert.equal(receipt.reasonCode,'MARKET_SNAPSHOT_SAVE_FAILED');
 assert.equal(receipt.lastSaveSuccessAt,null);assert.equal(receipt.consumerVersion,null);
 assert.equal(h.c.setAllStocks(rows()),true);assert.equal(receipt.consecutiveFailures,1);
 assert.equal(h.c.marketSnapshotRuntime().status().recoveredAt,now);
});
test('staged readback corruption cannot publish rows or replace the prior snapshot',t=>{
 const h=harness(t),read=fs.readFileSync;
 fs.readFileSync=(target,...args)=>String(target).endsWith('.tmp')?Buffer.from('corrupt'):read(target,...args);
 try{assert.equal(h.c.setAllStocks(rows()),false);}finally{fs.readFileSync=read;}
 assert.equal(fs.readFileSync(h.file,'utf8'),h.oldText);assert.equal(h.ingested.length,0);
});
test('invalid filesystem destination produces an explicit save failure and remains recoverable',async t=>{
 const h=harness(t),file=path.join(h.file,'unwritable.json');let published=0;
 const runtime=createMarketSnapshotRuntime({file,fetchRows:async()=>rows(),publish:()=>published++,now:()=>now});
 await assert.rejects(runtime.refresh(),/MARKET_SNAPSHOT_SAVE_FAILED/);
 assert.equal(published,0);assert.equal(runtime.status().pendingFetches,0);
 assert.equal(fs.readFileSync(h.file,'utf8'),h.oldText);
});
test('a failed consumer retains its committed file without falsely acknowledging a consumed version',t=>{
 const h=harness(t),runtime=createMarketSnapshotRuntime({file:h.file,fetchRows:async()=>rows(),
  publish:()=>{throw Error('private consumer path');},now:()=>now});
 assert.equal(runtime.save(rows()),false);
 const status=runtime.status();assert.equal(status.reasonCode,'MARKET_CONSUMER_PUBLICATION_FAILED');
 assert.equal(status.lastSaveSuccessAt,now);assert.match(status.persistedVersion,/^[a-f0-9]{64}$/);
 assert.equal(status.consumerVersion,null);assert.doesNotMatch(JSON.stringify(status),/private/);
 assert.equal(JSON.parse(fs.readFileSync(h.file,'utf8')).rows[0].price,10);
});
test('actual server consumer failure preserves both the stock publication and price cache',t=>{
 const h=harness(t),previousPx=new Map([['600000',{p:9}]]);h.S.lastPx=previousPx;
 h.c.ingestPx=()=>{h.S.lastPx.set('600000',{p:10});throw Error('injected consumer failure');};
 assert.equal(h.c.setAllStocks(rows()),false);
 assert.equal(h.S.stocks,h.original);assert.equal(h.S.stocksAt,now-3600000);
 assert.equal(h.S.lastPx,previousPx);assert.equal(h.S.lastPx.get('600000').p,9);
 const state=h.c.marketSnapshotRuntime().status();assert.equal(state.consumerVersion,null);
 assert.match(state.persistedVersion,/^[a-f0-9]{64}$/);assert.equal(state.reasonCode,'MARKET_CONSUMER_PUBLICATION_FAILED');
});
test('restart receipts preserve source time, detect changed bytes and never invent a current save',t=>{
 const h=harness(t);h.c.setAllStocks(rows());
 const snapshot=JSON.parse(fs.readFileSync(h.file,'utf8'));
 const runtime=createMarketSnapshotRuntime({file:h.file,publish:()=>assert.fail('recovery is not live ingestion'),now:()=>now+1000});
 runtime.observeRecovery(snapshot);const status=runtime.status();
 assert.equal(status.status,'historical-snapshot');assert.equal(status.lastSaveSuccessAt,null);
 assert.equal(status.lastAttemptAt,null);assert.equal(status.latestOriginalQuoteAt,now-60000);
 assert.equal(status.persistedVersion,status.consumerVersion);assert.equal(status.consumerKind,'historical-recovery');
 snapshot.rows[0].price=999;assert.throws(()=>runtime.observeRecovery(snapshot),/VERSION_MISMATCH/);
 assert.deepEqual(runtime.status(),status);
});
test('management readiness projects actual persistence failure and recovery without exposing internals',async t=>{
 const h=harness(t);await h.c.refreshAllStocks();
 const runtime=h.c.marketSnapshotRuntime();h.c.em.fetchAllStocks=async()=>{throw Error('private-token');};
 await assert.rejects(h.c.refreshAllStocks());
 const input=runtime.status(),read=()=>buildSystemReadiness({now,marketPersistence:input,quoteRows:rows(),session:{trading:true}});
 const a=read(),b=read(),stored=a.components.find(x=>x.id==='market-storage');
 assert.equal(stored.status,'failed');assert.equal(stored.lastSaveSuccessAt,now);
 assert.equal(stored.latestOriginalQuoteAt,now-60000);assert.equal(stored.consecutiveFailures,1);
 assert.equal(stored.consumerVersion,stored.persistedVersion);
 assert.equal(a.selfCheck.modules.find(x=>x.id==='market').status,'fault');
 assert.equal(stored.productionDurabilityCertified,false);assert.equal(stored.tradePermissionCertified,false);
 assert.deepEqual(a,b);assert.deepEqual(input,runtime.status());assert.doesNotMatch(JSON.stringify(a),/private-token|stocks_snapshot\.json/);
});
test('a partial universe cannot advance the prior collection or saved generation',async t=>{
 const h=harness(t);await h.c.refreshAllStocks();const before=h.c.marketSnapshotRuntime().status();
 h.c.em.fetchAllStocks=async()=>rows().slice(0,99);await assert.rejects(h.c.refreshAllStocks(),/MARKET_UNIVERSE_INCOMPLETE/);
 const after=h.c.marketSnapshotRuntime().status();assert.equal(after.persistedVersion,before.persistedVersion);
 assert.equal(after.consumerVersion,before.consumerVersion);assert.equal(h.ingested.length,1);
 assert.equal(after.status,'missing-data');assert.equal(after.consecutiveFailures,1);
});
test('listing supplement honors the current Tencent denial without blocking later clean rounds',async t=>{
 const h=harness(t);let supplements=0,source='tencent';
 h.c.supplementMarketListings=async(_roster,input)=>{supplements++;return input;};
 h.c.em.fetchAllStocks=async options=>{
  if(source)await options.onBatch([],{provider:source,outcome:'restricted',attemptEndedAt:now});
  return rows();
 };
 await h.c.refreshAllStocks();
 assert.equal(supplements,0);
 source='eastmoney';await h.c.refreshAllStocks();
 assert.equal(supplements,1);
 source=null;await h.c.refreshAllStocks();
 assert.equal(supplements,2);
});

test('panel and scheduled reads share one completed continuous market slot without acquiring or renewing an old observation',async t=>{
 const h=harness(t);let n=0,current=now;
 h.c.abMoveCandidate=()=>false;
 h.c.marketDisplaySession=()=>({day:'20261130',openDay:true,minute:600});
 h.c.Date=class extends Date{static now(){return current;}};
 h.c.em.fetchAllStocks=async()=>{n++;return rows(10+n)};
 const first=await h.c.refreshAllStocks();
 const version=h.S.stocksVersion;
 current+=590000;
 const next=await h.c.refreshAllStocks();
 assert.equal(n,1);assert.equal(next,first);assert.equal(h.S.stocksVersion,version);assert.equal(h.S.stocksAt,now);
 assert.equal(h.c.marketSnapshotRuntime().status().lastAttemptAt,now);
 current+=10000;
 await h.c.refreshAllStocks();assert.equal(n,2);
 current=Date.parse('2026-11-30T11:30:08+08:00');
 h.c.marketDisplaySession=()=>({openDay:true,minute:690});
 await assert.rejects(h.c.refreshAllStocks(),/MARKET_BASE_LUNCH/);assert.equal(n,2);
 current=Date.parse('2026-11-30T13:00:00+08:00');
 h.c.marketDisplaySession=()=>({openDay:true,minute:780});
 await h.c.refreshAllStocks();assert.equal(n,3);
});

test('sweep priority only inherits covered identities from the same committed exchange roster',async t=>{
 const h=harness(t);
 const roster={identity:{verifiedMembership:true},codes:new Set([...h.original.map(r=>r.code),'600101']),
  receivedAt:now-5000000,sha256:'a'.repeat(64)};
 h.c.exchangeRoster={forDay:()=>roster};
 h.c.supplementMarketListings=async(_,r)=>r;
 const prior={snapshotVersion:'b'.repeat(64),stockSnapshotAt:h.S.stocksAt,rosterSha256:roster.sha256,
  listings:{day:'2026-11-30',receivedAt:roster.receivedAt,expected:101,covered:100,missing:1}};
 let requested;
 h.c.em.fetchAllStocks=async o=>{requested=o.priorCovered;return rows();};
 for(const patch of [{},{rosterSha256:'x'},{stockSnapshotAt:now},{snapshotVersion:'x'},
  {listings:{...prior.listings,day:'2026-11-29'}}]){
  Object.assign(h.S,{marketAcquisition:{...prior,...patch},stocks:h.original,stocksAt:prior.stockSnapshotAt,stocksVersion:prior.snapshotVersion});
  await h.c.refreshAllStocks();
  if(Object.keys(patch).length)assert.equal(requested,undefined);
  else assert.deepEqual([...requested],h.original.map(r=>r.code));
 }
});

test('sweep uses codes only from current public C03 caches and skips partial or cross-window batches',async t=>{
 const {c,S}=harness(t),day='2026-11-30';
 const roster={identity:{verifiedMembership:true},sha256:'b'.repeat(64),codes:new Set(S.stocks.map(r=>r.code))};
 S.stocksVersion='a'.repeat(64);
 S.stocksAt=now-600000;
 const window=require('../src/core/market-snapshot-quote-time').chinaMarketWindowHint(now).window;
 S.marketAcquisition={listings:{day,missing:0,covered:100},rosterSha256:roster.sha256,
  captureSession:{status:'continuous',endWindow:window},snapshotVersion:S.stocksVersion,stockSnapshotAt:S.stocksAt};
 S.candidatePool=[S.stocks[1]];
 const cache=i=>({batch:S.stocks,batchAt:S.stocksAt,batchVersion:S.stocksVersion,
  data:{stockSnapshotAt:S.stocksAt,stockSnapshotVersion:S.stocksVersion,board:'all',items:[S.stocks[i],S.stocks[1],{code:'999999'}]}});
 c.isContinuousTrading=()=>true;c.isReplica=()=>false;
 c._quantPicksCache=cache(2);
 c._auctionResonanceCache=new Map([['all',cache(3)]]);
 c._intradayStrongCache=new Map([['all:50',cache(4)]]);
 const read=()=>Array.from(c.marketSweepFocus(day,roster,now).poolFocus);
 const original=JSON.stringify(S.stocks);
 assert.deepEqual(read(),['600002','600003','600004']);
 S.marketAcquisition.captureSession.endWindow='other';
 assert.deepEqual(read(),[]);
 S.marketAcquisition.captureSession.endWindow=window;
 S.marketAcquisition.listings.missing=1;
 assert.deepEqual(read(),[]);
 S.marketAcquisition.listings.missing=0;
 c._quantPicksCache.batch=S.stocks.slice();
 c._auctionResonanceCache.get('all').data.stockSnapshotVersion='f'.repeat(64);
 c._intradayStrongCache.get('all:50').data.marketFrozen=true;
 assert.deepEqual(read(),[]);
 assert.equal(JSON.stringify(S.stocks),original);
 c._quantPicksCache=cache(2);
 c.exchangeRoster={forDay:()=>roster};
 let sent;
 c.em.fetchAllStocks=async opts=>{sent=opts;return rows();};
 await c.refreshAllStocks();
 assert.deepEqual(Array.from(sent.focus),['600001']);
 assert.deepEqual(Array.from(sent.poolFocus),['600002']);
});
