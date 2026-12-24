'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const os=require('node:os'),fs=require('node:fs'),path=require('node:path');

test('only default public sampling joins across breadth, candidate and decision readers',async t=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'market-read-'));
 const original=process.env.V6_MARKET_REQUEST_STATE_DIR;
 process.env.V6_MARKET_REQUEST_STATE_DIR=tmp;
 t.after(()=>{
  if(original===undefined)delete process.env.V6_MARKET_REQUEST_STATE_DIR;
  else process.env.V6_MARKET_REQUEST_STATE_DIR=original;
  fs.rmSync(tmp,{recursive:true,force:true});
 });
 const {fetchEastmoneySnapshot,createDefaultBreadthReader}=require('../src/core/eastmoney-market-snapshot');
 const {researchLiveMarket}=require('../src/core/live-market-research');
 const {buildDecisionResearch}=require('../src/core/decision-research-pipeline');
 const read=createDefaultBreadthReader();
 let calls=0,external=0;
 const packet=()=>Response.json({data:{total:1,diff:[{f12:'600000',f13:1,f14:'样本',f3:1,f2:10,f6:100}]}});
 t.mock.method(globalThis,'fetch',async()=>{
  if(++calls===1)return new Response(null,{status:502});
  return packet();
 });
 const failed=await Promise.allSettled([read(),researchLiveMarket(),buildDecisionResearch()]);
 assert.equal(calls,1);
 assert.ok(failed.every(x=>x.status==='rejected'));
 assert.match(failed[0].reason.message,/502/);
 for(const r of failed.slice(1))assert.equal(r.reason.upstreamStatus,502);
 const [breadth,live,decision,a,b,other]=await Promise.all([read(),researchLiveMarket(),buildDecisionResearch(),
  fetchEastmoneySnapshot(),fetchEastmoneySnapshot(),fetchEastmoneySnapshot({includeBeijing:true,
   fetchImpl:async url=>{external++;assert.match(new URL(url).searchParams.get('fs'),/2048/);return packet();}})]);
 assert.equal(calls,2);assert.equal(external,1);assert.equal(other.universeSize,1);
 for(const r of [breadth,live,decision.market]){
  assert.equal(r.snapshotMetadata.startedAt,a.startedAt);
  assert.equal(r.snapshotMetadata.retrievedAt,a.retrievedAt);
  assert.equal(r.verifiedLive??r.snapshotMetadata.verifiedLive,false);
 }
 assert.equal(decision.canTrade,false);
 a.stocks[0].code='changed';
 assert.equal(b.stocks[0].code,'600000');
 await read();
 assert.equal(calls,3);
});
