import test from 'node:test';
import assert from 'node:assert/strict';
import {originalRules,originalMovement} from '../public/nova/pool-evidence.mjs';
import rules from '../myrules.js';
const date='2026-12-21',at=Date.parse(date+'T10:30:00+08:00');
test('bounded original observations preserve unknowns and check the raw verdict, lists and publication',()=>{
 const r=rules.evaluateOne({stock:{name:'样本',code:'600000',price:10},rows:[]});
 Object.assign(r,{minHits:rules.DEFAULTS.minHits,tradeDate:date,historyThrough:date,historyReceivedAt:at-2,
  inputSource:'em',historySource:'tx',receivedAt:at-1,evaluatedAt:at});
 const data={date,evaluatedAt:at,canTrade:false,canNotify:false,scanned:1,evaluated:1,candidates:2,
  withoutInputs:1,count:0,undecided:1,items:[],all:[r]};
 assert.equal(originalRules(data,at)?.size,1);
 for(const change of [{all:[r,r]},{all:[{...r,quoteAt:at}]},{all:[{...r,unknownList:[]}]},
     {all:[{...r,verdict:'pass',pass:true}]},{count:1},{items:[r]},{withoutInputs:0},{canNotify:true}]){
  assert.equal(originalRules({...data,...change},at),null);
 }
});
test('the historical movement panel never certifies stale, inconsistent or synthetic evidence',()=>{
 const row={code:'600001',name:'样本',days:3,gain:21,status:'top',threshold:20,nearThr:16,sourceConflict:true,
   evidenceDay:date,historyEvidence:{startDay:'2026-12-16',endDay:date,startClose:10,endClose:12.1,
     endBasis:'daily-bar',source:'tx',receivedAt:at-1}};
 const p={asOf:at,stockSnapshotAt:at-3,stockSnapshotVersion:'a'.repeat(64),totalScanned:1,items:[row],total:1,
   scanCoverage:{receivedRows:4,eligible:3,excludedRows:1,evaluated:1,missingHistory:2,unprocessed:0,
     reportedHits:1,fullMarketCertified:false,zeroHitsVerified:false}};
 assert.equal(originalMovement(p,at).items[0].sourceConflict,true);
 for(const patch of [{stockSnapshotAt:at+1},{total:0},{items:[row,row]},{items:[{...row,synthetic:true}]},
   {items:[{...row,historyEvidence:null}]},{scanCoverage:{...p.scanCoverage,missingHistory:0}}]){
  assert.equal(originalMovement({...p,...patch},at),null);
 }
});

test('missing movement baselines preserve coverage without implying zero hits',()=>{
 const p={asOf:at,stockSnapshotAt:at-3,stockSnapshotVersion:'a'.repeat(64),totalScanned:0,items:[],
  status:'unavailable',count:null,total:null,scanCoverage:{receivedRows:1,eligible:1,excludedRows:0,evaluated:0,
  missingHistory:1,unprocessed:0,reportedHits:null,completeForEligible:false,fullMarketCertified:false,zeroHitsVerified:false}};
 assert.equal(originalMovement(p,at),p);
 for(const patch of [{count:0},{total:0},{status:'ok'},{scanCoverage:{...p.scanCoverage,reportedHits:0}},
  {scanCoverage:{...p.scanCoverage,completeForEligible:true}}])assert.equal(originalMovement({...p,...patch},at),null);
});
