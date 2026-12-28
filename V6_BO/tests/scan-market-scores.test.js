'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scanMarketScores}=require('../src/core/scan-market-scores');
const {buildScanEvidence}=require('../src/core/candidate-scan-coverage');
test('independent scores bind to a single observed candidate scan and expire with its quotes',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scan-score-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'scores.json'),day='2026-12-18',now=Date.parse(day+'T10:00:00+08:00');
 const at=now-2000,version='a'.repeat(64);
 const stocks=['600001','600002'].map((code,i)=>({code,price:10,pct:i?2:-1,tradeDate:day,quoteSource:'tencent',quoteAt:at-100,receivedAt:at}));
 const roster={codes:new Set(stocks.map(s=>s.code))};
 const exclusions=Object.fromEntries(['ambiguous-source-security','price-unavailable','not-prescreened','not-scored','outside-dated-listing','listed-without-source-row'].map(k=>[k,0]));
 const coverage={expectedListed:2,uniqueReceived:2,positivePrices:2,funnel:{exclusions,scored:2,stageTotal:2}};
 const scanEvidence=buildScanEvidence({coverage,day,prescreened:2,published:1});
 const receipt={day,snapshotVersion:version,receivedAt:at,finishedAt:now-500,published:1,scanEvidence};
 const state={stocks,stocksVersion:version,stocksAt:at,candidatePool:[stocks[0]],candidateScanReceipt:receipt};
 const scores={asOf:at,receivedAt:now-100,indexTrendScore:0,marketVolumeScore:70,sentimentScore:41,volatilityScore:30,riskScore:5};
 const input={ok:true,scoreDate:day,scoreSource:'independent',scores,snapshotVersion:version,canTrade:false,canNotify:false};
 const read=(patch={},s=state,time=now)=>{
  fs.writeFileSync(file,JSON.stringify({...input,...patch}),{mode:0o600});
  return scanMarketScores(s,file,roster,time);
 };
 assert.equal(read()?.market.breadthScore,50);
 assert.equal(read().market.indexTrendScore,0);
 for(const patch of [{scoreSource:'tencent'},{scoreDate:'2026-12-17'},{simulated:true},{snapshotVersion:'b'.repeat(64)},
   {scores:{...scores,riskScore:null}},{scores:{...scores,asOf:at+1}},{scores:{...scores,receivedAt:now+1}}])assert.equal(read(patch),null);
 assert.equal(read({},state,now+20000),null);
 assert.equal(read({},{...state,candidatePool:[]}),null);
 assert.equal(read({},{...state,stocks:[stocks[0],stocks[0]]}),null);
 assert.equal(read({},{...state,candidatePool:[{...stocks[0],price:9}]}),null);
 fs.chmodSync(file,0o644);assert.equal(read(),null);
});
