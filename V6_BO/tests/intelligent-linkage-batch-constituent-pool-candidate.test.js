'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {evaluateLinkage}=require('../src/strategy/market-sector-pattern-linkage');
const {prepareSectorRotationResearch,bindSectorRotationResearch}=require('../src/strategy/sector-rotation-history');
const {summarizePromotion,createCloseReviewReader}=require('../src/core/close-review-evidence');
const {candidatePlanFromRow}=require('../src/core/participation-candidate-bridge');
const day='2026-11-27',prev='2026-11-26',at=Date.parse(day+'T15:15:00+08:00'),code='600001',ids=[code,'600002','600003','600004','600005'],source='eastmoney-clist-unverified-live';
const hash=crypto.createHash('sha256').update(JSON.stringify([...ids].sort())).digest('hex');
function link(extra={}){return evaluateLinkage({symbol:code,quality:{usable:true},bars:[{date:day,code}],patterns:{positiveCount:1,riskCount:0},asOf:at,linkage:{market:{tradeDate:day,observedAt:at-1000,source,breadthScore:80,coverage:.95},sectors:{[code]:{tradeDate:day,observedAt:at-1000,source,name:'原行业',relativeStrengthScore:85,...extra}}}})}
test('L07 sparse or inconsistent declared constituent aliases cannot support individual research',()=>{
 for(const extra of [{memberCodes:[code,, '600002']},{memberCodes:[code,'600002'],securities:[code,'600003']}]){const r=link(extra);assert.equal(r.sectorStatus,'stale-or-invalid');assert.equal(r.multipleDomainSupport,false);}
 assert.equal(link({memberCodes:ids,securities:[...ids].reverse()}).multipleDomainSupport,true);
 assert.equal(link().multipleDomainSupport,true);
});
function rotation(leaders){const tradeDates=['2026-11-25',prev,day];return {tradeDates,records:tradeDates.map((d,i)=>{const observedAt=Date.parse(d+'T15:10:00+08:00'),common={tradeDate:d,observedAt,status:'imported-unverified',returnMethod:'equal-weight-constituents-proxy',benchmarkMethod:'equal-weight-valid-constituents-universe'},sector={category:'concept',code:'GN1',name:'概念',status:'imported-unverified',score:50+i*10,upPct:50+i*10,changePct:1,state:'broad-strength',memberCount:5,observedStocks:5,coveragePct:100,memberSetHash:hash,rank:1,rankDenominator:1,limitUpCount:1,leaders};return {schemaVersion:1,mode:'dated-sector-research-only',tradeDate:d,observedAt,knownAt:observedAt+1000,status:'imported-unverified',canTrade:false,verifiedLive:false,data:{...common,canTrade:false,verifiedLive:false,weightsChanged:false,rankingModified:false,quoteProvider:source,membershipProvider:'declared-members',classificationVersion:'v1',membershipFrozenAt:observedAt-1000,marketQuoteCoveragePct:100,study:{...common,sectors:[sector]}}}})}}
function bind(leaders,members=ids){return bindSectorRotationResearch(prepareSectorRotationResearch(rotation(leaders),at),{symbol:code,asOf:at,sector:{symbol:code,tradeDate:day,source:'declared-members',observedAt:at-1000,category:'concept',code:'GN1',name:'概念',membershipProvider:'declared-members',classificationVersion:'v1',memberSetHash:hash,members}})}
test('L09 disputed, withdrawn and future leader records retain an unknown stock role',()=>{
 for(const patch of [{code:'000001'},{withdrawn:true},{sourceConflict:'false'},{knownAt:at+1},{status:'revoked'}]){
  const r=bind([{symbol:code,changePct:5,...patch}]);assert.equal(r.stockRole,'unknown');assert.equal(r.uniqueLeader,null);
 }
 assert.equal(bind([{symbol:code,changePct:5}]).uniqueLeader,code);
 assert.equal(bind([{symbol:code,changePct:5},{symbol:ids[1],changePct:5}]).uniqueLeader,null);
});
const pool=(d,rows)=>({tradeDate:d,complete:true,totalCount:rows.length,records:rows,source:'eastmoney',scope:'A-share'});
const row=(symbol,consecutiveLimits=1)=>({symbol,consecutiveLimits});
test('L20 invalidated root or row receipts cannot form a promotion comparison',()=>{
 const before=pool(prev,[row(code)]),good=()=>pool(day,[row(code,2)]);
 for(const patch of [{revoked:true},{invalidatedAt:at},{evidenceStatus:'WITHDRAWN'},{quality:{sourceConflict:true}},{feed:{status:'superseded'}}]){
  assert.equal(summarizePromotion({...good(),...patch},before),null);
  const p=good();Object.assign(p.records[0],patch);assert.equal(summarizePromotion(p,before),null);
 }
 assert.equal(summarizePromotion(good(),before).stages[0].promoted,1);
});
test('L21 invalidated pool never supplies seal rate and invalid member never triggers reason fallback',async()=>{
 const calls=[];const market={fetchZtReason:async()=>new Map(),fetchDTCount:async()=>({qdate:day.replaceAll('-',''),tc:0}),fetchIdxRt:async()=>[],get:async()=>null};
 const read=createCloseReviewReader({market,clock:()=>at,fetchPool:async(_d,kind)=>kind==='sealed'?pool(day,[{...row(code),feed:{status:'withdrawn'}},row(ids[1])]):pool(day,[row(ids[2])]),fetchReason:async(symbol)=>{calls.push(symbol);return null}});
 const result=await read(day,null,{seatsReady:false});assert.equal(result.sealRate,null);assert.equal(result.poolPair.compatible,false);assert.deepEqual(calls,[ids[1]]);
});
test('L29 alternate candidate signal containers cannot hide conflicting original security or strategy identity',()=>{
 const first={code,signalId:'s1',strategyId:'one',strategyVersion:'v1',signalVersion:1};
 for(const patch of [{signal:{...first,code:'000001'}},{signal:{...first,signalId:'s2'}},{researchContext:{...first,strategyVersion:'v2'}},{signal:{...first,researchContext:{symbol:'000001'}}}]){
  assert.throws(()=>candidatePlanFromRow({code,researchSignal:first,...patch},{now:at}),/身份冲突|版本冲突/);
 }
 assert.equal(candidatePlanFromRow({code,researchSignal:first,signal:{...first},researchContext:{code}},{now:at}).signalId,'s1');
});

test('L07 declared member aliases and effective interval cannot authorize a mismatched stock',()=>{
 const effective={members:ids,memberCodes:ids.slice().reverse(),memberSetHash:hash,memberCount:ids.length,effectiveFrom:at-2000,effectiveTo:at+1000};
 const good=link(effective);assert.equal(good.multipleDomainSupport,true);assert.equal(good.sectorMembership.status,'declared-member-effective-unverified');
 assert.equal(good.sectorMembership.providerVerified,false);assert.equal(good.sectorMembership.memberSetHash,hash);
 for(const patch of [{members:['000001']},{securities:[code,'000001']},{memberCount:99},{memberSetHash:'f'.repeat(64)},
  {effectiveFrom:at-500},{effectiveTo:at},{effectiveTo:'bad'},{effectiveFrom:'2026-11-31T10:00:00+08:00'}]){
  const bad=link({...effective,...patch});assert.equal(bad.sectorStatus,'stale-or-invalid',JSON.stringify(patch));
  assert.equal(bad.multipleDomainSupport,false);assert.equal(bad.sectorMembership.status,'invalid');assert.equal(bad.marketStatus,'observed-unverified');
 }
 const legacy=link();assert.equal(legacy.multipleDomainSupport,true);assert.equal(legacy.sectorMembership.status,'membership-unknown');
 assert.equal(link({members:ids,effectiveTo:at+1000}).sectorMembership.status,'declared-member-time-unknown');
});

test('L09 rotation checks all constituent aliases and effective interval at the archived market frame',()=>{
 const prepared=prepareSectorRotationResearch(rotation([{symbol:code,changePct:5}]),at);
 const evidence={symbol:code,tradeDate:day,source:'declared-members',observedAt:at-1000,category:'concept',code:'GN1',name:'概念',
  membershipProvider:'declared-members',classificationVersion:'v1',memberSetHash:hash,members:ids,effectiveFrom:at-600000,effectiveTo:at+1000};
 const read=extra=>bindSectorRotationResearch(prepared,{symbol:code,asOf:at,sector:{...evidence,...extra}});
 const good=read({memberCodes:ids.slice().reverse()});assert.equal(good.uniqueLeader,code);assert.equal(good.roleVerified,false);
 assert.equal(good.membershipTimeStatus,'declared-member-effective-unverified');
 for(const patch of [{memberCodes:[code,'000001']},{memberCount:99},{effectiveTo:at},{effectiveFrom:at-1000},{effectiveFrom:'bad'}]){
  const bad=read(patch);assert.equal(bad.status,'unknown',JSON.stringify(patch));assert.notEqual(bad.uniqueLeader,code);
 }
});

// A later frozen frame cannot move an older original constituent receipt forward.
test('L09 an effective window must also cover the actual member observation before the frame',()=>{
 const prepared=prepareSectorRotationResearch(rotation([{symbol:code,changePct:5}]),at),frame=prepared.observedAt;
 const sector={symbol:code,tradeDate:day,source:'declared-members',observedAt:frame-1000,category:'concept',code:'GN1',name:'概念',
  membershipProvider:'declared-members',classificationVersion:'v1',memberSetHash:hash,members:ids,effectiveFrom:frame-500,effectiveTo:at+1};
 const read=extra=>bindSectorRotationResearch(prepared,{symbol:code,asOf:at,sector:{...sector,...extra}});
 assert.equal(read({}).status,'unknown');
 assert.equal(read({effectiveFrom:frame-2000}).uniqueLeader,code);
 assert.equal(read({effectiveFrom:frame-2000,sourceTimestamp:frame-3000}).status,'unknown');
 assert.equal(read({observedAt:frame+1000,effectiveFrom:frame-2000,sourceTimestamp:frame+1}).status,'unknown');
 assert.equal(read({observedAt:frame+1000,effectiveFrom:frame-2000,sourceTimestamp:frame-1}).uniqueLeader,code);
});
