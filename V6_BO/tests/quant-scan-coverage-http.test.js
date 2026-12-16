'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createOpenFixture}=require('./helpers/v6-studio-fixture');
const {createV6MatchesSnapshotStore}=require('../src/core/v6-matches-snapshot');
const source=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
async function fixture(t,setup,count=10){
 assert.ok(source.includes(anchor));
 const serverSource=source.replace(anchor,anchor+`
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
  S.stocks[1].turnover=0;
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
 assert.equal(zero.turnover,0);assert.equal(zero.volRatio,0);
 assert.deepEqual(zero.hitIds,[2]);
 const coverage=reply.scanCoverage;
 assert.equal(reply.totalScanned,5);
 assert.equal(coverage.receivedRows,11);
 assert.equal(coverage.duplicateRows,1);
 assert.equal(coverage.ambiguousSymbols,1);
 assert.equal(coverage.missingHistory,1);
 assert.equal(coverage.invalidQuote,2);
 assert.equal(coverage.excludedByPolicy,1);
 assert.equal(coverage.missingPct,1);
 assert.equal(coverage.missingTurnover,1);
 assert.equal(coverage.evaluated,reply.totalScanned);
 assert.equal(coverage.fullMarketCertified,false);
 assert.equal(coverage.zeroHitsVerified,false);
 assert.equal(reply.completeForScope,false);
 const matches=(await f.request('/api/v6/matches?limit=1')).body;
 assert.equal(matches.totalScanned,5);assert.equal(matches.totalStocks,3);
 assert.equal(matches.completeForScope,false);
 assert.deepEqual(matches.scanCoverage,coverage);
 const file=path.join(f.tmp,'data','v6-matches-display-snapshot.json');
 const restored=createV6MatchesSnapshotStore({file}).page({limit:50});
 assert.deepEqual(restored.scanCoverage,coverage);
 assert.equal(restored.completeForScope,false);
 assert.equal(restored.items.find(x=>x.code===zero.code).volRatio,0);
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
 assert.equal(b.items.find(x=>x.code==='600002').volRatio,0);
 assert.equal((await f.request('/api/v6/matches')).body.snapshotId,first.snapshotId);
 assert.equal(fs.existsSync(path.join(f.tmp,'data','v6-matches-display-snapshot.json')),false);
 assert.equal((await f.request('/api/quant-picks?max=invalid')).body.ok,false);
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
