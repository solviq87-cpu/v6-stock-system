'use strict';
// Original archived PUBLIC response only, no live request and no credentials.
// The archived receipt is a local observation, not a provider certificate.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const {spawnSync}=require('node:child_process');
const {fetchPublicStockHistory}=require('../src/core/public-stock-history');
const dir=path.resolve(__dirname,'../../docs/validation/fayo-intelligence-quality-20261130/live-intake');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function read(name){return fs.readFileSync(path.join(dir,name));}
const json=name=>JSON.parse(read(name).toString('utf8'));
function fixture(){return {raw:read('history-response.json'),receipt:json('receipt.json'),consumer:json('consumer-receipt.json'),index:json('ARCHIVE_INDEX.json')};}
const replay=(raw,at,symbol='600000')=>fetchPublicStockHistory({symbol,historyDays:120,provider:'tencent'},
 {now:()=>at,requestJson:async()=>({raw,status:200})});
test('archived public response and both archived research events retain original bytes and index hashes',()=>{
 const {raw,receipt,consumer,index}=fixture();
 assert.deepEqual(index.items.map(x=>x.path),['archive/000001.json.gz','archive/000002.json.gz','history-response.json']);
 for(const item of index.items){
  const bytes=read(item.path);
  if(item.compressedSha256)assert.equal(sha(bytes),item.compressedSha256);
  const original=item.path.endsWith('.gz')?zlib.gunzipSync(bytes):bytes;
  assert.equal(original.length,item.originalBytes);assert.equal(sha(original),item.sha256);
 }
 assert.equal(raw.length,9018);
 assert.equal(sha(raw),receipt.history.rawHash);
 assert.equal(sha(raw),consumer.sourceRefs.find(r=>r.source==='tencent').hash);
 assert.equal(receipt.history.sourceTimestamp,null);
 assert.equal(receipt.history.attempts[0].supplierFinalityConfirmed,false);
 assert.equal(consumer.sourceStatus,'observed-unverified');
 assert.equal(consumer.evaluation.attemptTotal,16);
 assert.equal(consumer.evaluation.groups.reduce((sum,g)=>sum+g.modeledCount,0),0);
 assert.equal(consumer.evaluation.evaluation.effectVerified,false);
 assert.equal(consumer.canTrade,false);assert.equal(consumer.canNotify,false);
});
test('original history adapter replays exact real response at archived receipt clock without implying current market data',async()=>{
 const {raw,receipt,consumer}=fixture(),at=receipt.history.retrievedAt;
 const result=await replay(raw,at);
 assert.equal(result.status,'observed-unverified');assert.equal(result.rawHash,receipt.history.rawHash);
 assert.deepEqual(Buffer.from(result.rawEvidence.data,'base64'),raw);
 assert.equal(result.stock.symbol,receipt.symbol);assert.equal(result.stock.bars.length,consumer.barCount);
 assert.equal(result.stock.bars.at(-1).date,receipt.history.tradeDate);
 const original=JSON.parse(raw).data.sh600000.day;
 for(const [i,b] of result.stock.bars.entries()){
  const [date,open,close,high,low,volume]=original[i];
  assert.deepEqual(b,{date,open:Number(open),high:Number(high),low:Number(low),close:Number(close),volume:Number(volume)*100,knownAt:at});
 }
 assert.equal(result.sourceTimestamp,null);assert.equal(result.provenance.supplierFinalityConfirmed,false);
 assert.equal(result.verifiedLive,false);assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
});
test('counterfactual clock and wrong symbol reject future/unclosed/foreign archived rows without a live request',async()=>{
 const {raw,receipt}=fixture();
 // These earlier clocks are deliberately hypothetical negative controls,
 // not a claim that these response bytes were actually known at those times.
 const beforeClose=await replay(raw,Date.parse('2026-11-30T14:59:00+08:00'));
 assert.equal(beforeClose.stock.bars.length,119);
 assert.equal(beforeClose.unclosedObservations.length,1);
 assert.equal(beforeClose.unclosedObservations[0].date,'2026-11-30');
 const earlier=await replay(raw,Date.parse('2026-11-27T16:00:00+08:00'));
 assert.equal(earlier.futureCount,1);assert.equal(earlier.stock.bars.length,119);
 const wrong=await replay(raw,receipt.history.retrievedAt,'600001');
 assert.equal(wrong.status,'unknown');assert.deepEqual(wrong.stock.bars,[]);
 assert.equal(wrong.rawHash,receipt.history.rawHash);assert.equal(wrong.errors[0].code,'source-identity');
});
test('original archived workspace consumer runs at its original cutoff and retains zero independent mature outcomes',()=>{
 const script=path.join(dir,'replay.cjs'),root=path.resolve(__dirname,'../..');
 const r=spawnSync(process.execPath,[script],{cwd:root,env:{...process.env,FAYO_REPO_ROOT:root},encoding:'utf8',timeout:30000,maxBuffer:1024*1024});
 assert.ifError(r.error);assert.equal(r.status,0,r.stderr);
 const out=JSON.parse(r.stdout);
 assert.equal(out.archiveIntegrity,true);assert.equal(out.bars,120);assert.equal(out.attempts,16);
 assert.equal(out.modeledOutcomes,0);assert.equal(out.matureIndependentEffectSamples,0);
 assert.equal(out.networkCalls,0);assert.equal(out.messagesSent,0);assert.equal(out.effectVerified,false);
 assert.equal(out.canTrade,false);assert.equal(out.canNotify,false);
});


test('original Sina history preserves actual receipt clocks and cannot certify retrospective pattern outcomes',()=>{
 const {studyPatternOutcomes}=require('../src/strategy/pattern-outcome-study');
 const root=path.resolve(__dirname,'../..'),sourceDir=path.join(root,'docs/validation/fayo-strategy-comparison-20261128');
 const history=JSON.parse(fs.readFileSync(path.join(sourceDir,'history.json'),'utf8'));
 const receipt=JSON.parse(fs.readFileSync(path.join(sourceDir,'source-receipt.json'),'utf8'));
 const calendar=JSON.parse(fs.readFileSync(path.join(root,'V6_BO/config/research-calendar-2026.json'),'utf8'));
 const raw=Buffer.from(receipt.rawEvidence.data,'base64');
 assert.equal(raw.length,12250);assert.equal(sha(raw),receipt.rawHash);
 assert.equal(history.rawHash,receipt.rawHash);assert.deepEqual(history.stocks[0],receipt.stock);
 const stock=history.stocks[0],before=JSON.stringify(stock),tradeDates=calendar.sessions.filter(d=>d.open===true).map(d=>d.date);
 assert.equal(calendar.verifiedExternal,false);assert.equal(stock.bars.length,120);
 assert.ok(stock.bars.every(b=>b.knownAt===history.retrievedAt&&tradeDates.includes(b.date)));
 assert.ok(stock.bars.every(b=>!['statusKnownAt','corporateActionKnownAt','suspended','tradable','isST','corporateAction','limitKnownAt'].some(k=>Object.hasOwn(b,k))));
 const result=studyPatternOutcomes(stock,{asOf:history.retrievedAt,tradeDates});
 assert.equal(result.coverage.closedKnown,120);assert.equal(result.coverage.usableFormations,0);
 assert.equal(result.status,'insufficient-evidence');assert.deepEqual(result.patterns,[]);
 assert.equal(result.currentFormation.status,'price-only-unverified');
 assert.equal(result.currentFormation.historicalEligible,false);
 assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
 assert.equal(JSON.stringify(stock),before);
});
