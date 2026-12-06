'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const mod=import('../public/nova/strategy-comparison-view.mjs');
const good={
  "id": "fourteen",
  "status": "paper-estimate",
  "accountEvidenceFingerprint": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "buyFills": 1,
  "executionSummary": {
    "schemaVersion": 1,
    "basis": "recorded-rounded-ordinary-paper-fills-and-close-valuations",
    "status": "paper-receipts-observed",
    "ordinaryFillCount": 2,
    "buyFillCount": 1,
    "sellFillCount": 1,
    "settlementExitCount": 1,
    "grossRecordedNotionalCny": 20000,
    "recordedOrdinaryFeesCny": 12.3456,
    "grossNotionalToInitialCashPct": 2,
    "valuationSessions": 3,
    "investedCloseSessions": 1,
    "maxMarkedInvestedPct": 20,
    "verifiedLive": false,
    "rankingAuthorized": false,
    "canTrade": false
  }
};
const zero={
  "id": "fourteen",
  "status": "no-buy-fills",
  "accountEvidenceFingerprint": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "buyFills": 0,
  "executionSummary": {
    "schemaVersion": 1,
    "basis": "recorded-rounded-ordinary-paper-fills-and-close-valuations",
    "status": "no-ordinary-fills",
    "ordinaryFillCount": 0,
    "buyFillCount": 0,
    "sellFillCount": 0,
    "settlementExitCount": 0,
    "grossRecordedNotionalCny": 0,
    "recordedOrdinaryFeesCny": 0,
    "grossNotionalToInitialCashPct": 0,
    "valuationSessions": 3,
    "investedCloseSessions": 0,
    "maxMarkedInvestedPct": 0,
    "verifiedLive": false,
    "rankingAuthorized": false,
    "canTrade": false
  }
};
test("C08/D06 valid",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>projectExecutionSummary(good,true)?.recordedOrdinaryFeesCny===12.3456)(),true);});
test("C08/D06 zero",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>projectExecutionSummary(zero,true)?.grossRecordedNotionalCny===0)(),true);});
test("C08/D06 unknown old archive",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>projectExecutionSummary({...good,executionSummary:undefined},true)===null)(),true);});
test("C08/D06 unbound group",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>projectExecutionSummary(good,false)===null)(),true);});
test("C08/D06 unknown row status",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>projectExecutionSummary({...good,status:"not-evaluated"},true)===null)(),true);});
test("C08/D06 wrong fingerprint",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>projectExecutionSummary({...good,accountEvidenceFingerprint:"none"},true)===null)(),true);});
test("C08/D06 unauthorized",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>projectExecutionSummary({...good,executionSummary:{...good.executionSummary,rankingAuthorized:true}},true)===null)(),true);});
test("C08/D06 contradictory counts",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>projectExecutionSummary({...good,executionSummary:{...good.executionSummary,ordinaryFillCount:3}},true)===null)(),true);});
test("C08/D06 false zero",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>projectExecutionSummary({...zero,executionSummary:{...zero.executionSummary,grossRecordedNotionalCny:1}},true)===null)(),true);});
test("C08/D06 unknown financial amount",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>projectExecutionSummary({...good,executionSummary:{...good.executionSummary,recordedOrdinaryFeesCny:null}},true)?.recordedOrdinaryFeesCny===null)(),true);});
test("C08/D06 out-of-range exposure",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>projectExecutionSummary({...good,executionSummary:{...good.executionSummary,maxMarkedInvestedPct:101}},true)===null)(),true);});
test("C08/D06 unmodified source",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>{const original=JSON.stringify(good);projectExecutionSummary(good,true);return original===JSON.stringify(good)})(),true);});
test("C08/D06 invalid units",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>projectExecutionSummary({...good,executionSummary:{...good.executionSummary,grossRecordedNotionalCny:"20000"}},true)===null)(),true);});
test("C08/D06 unknown session count",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>projectExecutionSummary({...good,executionSummary:{...good.executionSummary,valuationSessions:null}},true)===null)(),true);});
test("C08/D06 count mismatch row",async()=>{const {projectExecutionSummary}=await mod;assert.equal((()=>projectExecutionSummary({...good,buyFills:2},true)===null)(),true);});


test('C08 account metric display binds original receipts and distinguishes a zero win rate from unknown',async()=>{
 const {projectAccountComparisonMetrics:project}=await mod;
 const row={...good,openPositions:0,blockedOrders:2,accountMetrics:{closedTrades:1,winRatePct:0,openPositions:0,blockedOrders:2,halted:false}};
 const before=JSON.stringify(row);
 assert.deepEqual(project(row,true),{closedTrades:1,winRatePct:0,openPositions:0,blockedOrders:2,halted:false});
 assert.equal(JSON.stringify(row),before);
 assert.equal(project(row,false),null);
 assert.equal(project({...row,status:'not-evaluated'},true),null);
 assert.equal(project({...row,executionSummary:undefined},true),null);
 assert.equal(project({...row,accountMetrics:{...row.accountMetrics,openPositions:1}},true),null);
 assert.equal(project({...row,accountMetrics:{...row.accountMetrics,winRatePct:101}},true).winRatePct,null);
 assert.equal(project({...row,accountMetrics:{...row.accountMetrics,closedTrades:0,winRatePct:null}},true).winRatePct,null);
 assert.equal(project({...row,accountMetrics:{...row.accountMetrics,closedTrades:0,winRatePct:0}},true),null);
 const noTrades={...zero,openPositions:0,blockedOrders:0,accountMetrics:{closedTrades:0,winRatePct:null,openPositions:0,blockedOrders:0,halted:false}};
 assert.deepEqual(project(noTrades,true),{closedTrades:0,winRatePct:null,openPositions:0,blockedOrders:0,halted:false});
 assert.equal(project({...noTrades,accountMetrics:{...noTrades.accountMetrics,closedTrades:1}},true),null);
});
