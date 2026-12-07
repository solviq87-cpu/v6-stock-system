'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const lab=require('../src/core/strategy-portfolio-lab');
const {runUnifiedStrategyProject}=require('../src/core/unified-strategy-project');
const {SYSTEMS}=require('../src/core/independent-strategy-attribution');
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
 const row={...good,openPositions:0,blockedOrders:2,accountMetrics:{closedTrades:2,winRatePct:0,openPositions:0,blockedOrders:2,halted:false}};
 const before=JSON.stringify(row);
 assert.deepEqual(project(row,true),{closedTrades:2,winRatePct:0,openPositions:0,blockedOrders:2,halted:false});
 assert.equal(JSON.stringify(row),before);
 assert.equal(project(row,false),null);
 assert.equal(project({...row,status:'not-evaluated'},true),null);
 assert.equal(project({...row,executionSummary:undefined},true),null);
 assert.equal(project({...row,accountMetrics:{...row.accountMetrics,openPositions:1}},true),null);
 assert.equal(project({...row,accountMetrics:{...row.accountMetrics,winRatePct:101}},true).winRatePct,null);
 const open={...row,openPositions:1,
  executionSummary:{...row.executionSummary,ordinaryFillCount:1,sellFillCount:0,settlementExitCount:0},
  accountMetrics:{...row.accountMetrics,closedTrades:0,winRatePct:null,openPositions:1}};
 assert.equal(project(open,true).winRatePct,null);
 assert.equal(project({...open,accountMetrics:{...open.accountMetrics,winRatePct:0}},true),null);
 const noTrades={...zero,openPositions:0,blockedOrders:0,accountMetrics:{closedTrades:0,winRatePct:null,openPositions:0,blockedOrders:0,halted:false}};
 assert.deepEqual(project(noTrades,true),{closedTrades:0,winRatePct:null,openPositions:0,blockedOrders:0,halted:false});
 assert.equal(project({...noTrades,accountMetrics:{...noTrades.accountMetrics,closedTrades:1}},true),null);
});

test('C08 account exits must equal ordinary sell plus settlement fragments without integer overflow',async()=>{
 const {projectAccountComparisonMetrics:project}=await mod;
 const row={...good,openPositions:0,blockedOrders:0,
  accountMetrics:{closedTrades:99,winRatePct:100,openPositions:0,blockedOrders:0,halted:false}};
 assert.equal(project(row,true),null);
 assert.equal(project({...row,accountMetrics:{...row.accountMetrics,closedTrades:2}},true).closedTrades,2);
 assert.equal(project({...row,executionSummary:{...row.executionSummary,settlementExitCount:Number.MAX_SAFE_INTEGER},
  accountMetrics:{...row.accountMetrics,closedTrades:Number.MAX_SAFE_INTEGER}},true),null);
});

// Synthetic market/signal inputs exercise the actual original producer. Account
// totals, fees, holdings, exit counts and comparison identities are never mocked.
const dates=Array.from({length:44},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
const history=()=>({source:'fixture',asOf:dates.at(-1),stocks:[{code:'600001',volumeUnit:'shares',
 bars:dates.map(date=>({date,open:10,close:10,high:10.1,low:9.9,volume:100000}))}]});
const signals=(day=31)=>SYSTEMS.map(system=>({system,symbol:'600001',date:dates[day],observedThrough:dates[day],
 evaluatorVersion:'isolated-test-v1',provenance:'isolated-test/native',verdict:'pass'}));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function comparison(h,rows,config={}){
 const portfolios=lab.replayStrategyPortfolios(h,rows,{config});
 const view=lab.describeStrategyComparison(h,{signals:rows,dataFingerprint:hash(h),
  snapshotsFingerprint:hash({}),pythonEvidenceFingerprint:hash({})},portfolios);
 return {history:h,signals:rows,portfolios,view};
}
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
class El{
 constructor(tag){this.tag=tag;this.children=[];this.dataset={};}
 append(...items){this.children.push(...items);}
 setAttribute(key,value){this[key]=value;}
 addEventListener(){}
}
function dom(t){
 const previous={Node:global.Node,document:global.document};
 global.Node=El;global.document={createElement:tag=>new El(tag),
  createTextNode:textContent=>Object.assign(new El('text'),{textContent})};
 t.after(()=>{for(const [key,value] of Object.entries(previous))if(value===undefined)delete global[key];else global[key]=value;});
}
const text=node=>[node?.textContent||'',...(node?.children||[]).map(text)].join(' ').trim();
function nodes(node,match){return [...(match(node)?[node]:[]),...(node?.children||[]).flatMap(child=>nodes(child,match))];}
function receiptRows(host){
 const section=nodes(host,node=>node?.['data-arena-execution-receipt']==='true');
 assert.equal(section.length,1);
 return nodes(section[0],node=>node?.tag==='tbody')[0].children.map(row=>row.children.map(text));
}

test('C08 real producer receipts render recorded partial sells and settlement exits from a frozen archive',async t=>{
 dom(t);const {projectExecutionSummary,projectAccountComparisonMetrics,renderStrategyComparison}=await mod;
 const h=history();h.stocks[0].bars[31].volume=20000;
 for(let i=32;i<dates.length;i++)h.stocks[0].bars[i].volume=5000;
 const config={maxParticipationPct:2,slippageBps:0,feeBps:0,sellTaxBps:0,minCommission:0};
 const original=comparison(h,signals(),config);
 const settlementsBySystem=Object.fromEntries(SYSTEMS.map(system=>{
  const fills=original.portfolios.systems[system].fills,buy=fills.find(f=>f.side==='buy'),sell=fills.find(f=>f.side==='sell');
  assert.ok(fills.filter(f=>f.side==='sell').length>1,'fixture must exercise partial exits');
  const quantity=buy.qty-sell.qty,cost=quantity*buy.price;
  return [system,[{kind:'delisting-cash',eventId:'c08-'+system,actionId:'c08-delisting',sourceRecordId:'c08-fixture',
   symbol:'600001',source:'imported',provider:'synthetic-test-fixture',effectiveDate:dates[34],publishedAt:dates[33]+'T15:00:00+08:00',
   expectedQuantity:quantity,expectedCostBasis:cost,shareDelta:-quantity,basisDelta:-cost,cashDelta:cost}]];
 }));
 for(const result of [original,comparison(h,signals(),{...config,settlementsBySystem})]){
  const before=structuredClone(result);freeze(result);
  const host=renderStrategyComparison(result.view),rendered=receiptRows(host);
  assert.match(text(host),/已记录实验条件身份/);
  assert.match(text(host),/固定原体系顺序/);assert.match(text(host),/未选出赢家/);
  assert.equal(result.view.fairComparisonGroup.rankingAuthorized,false);
  assert.deepEqual(result.view.systems.map(row=>row.id),SYSTEMS);
  for(const [index,row] of result.view.systems.entries()){
   const receipt=projectExecutionSummary(row,true),metrics=projectAccountComparisonMetrics(row,true);
   assert.ok(receipt);assert.ok(metrics);
   for(const [key,value] of Object.entries(receipt))assert.equal(value,row.executionSummary[key],key);
   for(const [key,value] of Object.entries(metrics))assert.equal(value,result.portfolios.systems[row.id].metrics[key],key);
   assert.equal(metrics.closedTrades,receipt.sellFillCount+receipt.settlementExitCount);
   assert.equal(rendered[index][1],receipt.ordinaryFillCount+'（'+receipt.buyFillCount+'/'+receipt.sellFillCount+'）');
   assert.equal(rendered[index][2],String(receipt.settlementExitCount));
   assert.equal(rendered[index][3],String(receipt.grossRecordedNotionalCny));
   assert.equal(rendered[index][4],'0','real zero fees must remain zero');
   assert.equal(rendered[index][6],receipt.investedCloseSessions+' / '+receipt.valuationSessions);
   assert.equal(rendered[index][8],String(metrics.closedTrades));
   assert.equal(rendered[index][9],'0.00%','real zero win rate must remain zero');
  }
  assert.deepEqual(result,before,'display must not rewrite a frozen history, ledger or comparison');
 }
});

test('C08 real blocked, unassessed and still-open producer outputs keep zero distinct from unknown',async t=>{
 dom(t);const {projectExecutionSummary,projectAccountComparisonMetrics,renderStrategyComparison}=await mod;
 const blocked=history();blocked.stocks[0].bars[32].volume=0;
 for(const [kind,result] of [['blocked',comparison(blocked,signals())],['unassessed',comparison(history(),[])],
  ['open',comparison(history(),signals(42))]]){
  const before=structuredClone(result);freeze(result);const rendered=receiptRows(renderStrategyComparison(result.view));
  for(const [index,row] of result.view.systems.entries()){
   const receipt=projectExecutionSummary(row,true),metrics=projectAccountComparisonMetrics(row,true);
   if(kind==='unassessed'){
    assert.equal(row.status,'not-evaluated');assert.equal(receipt,null);assert.equal(metrics,null);
    assert.ok(rendered[index].slice(1).every(value=>value.startsWith('未知')));
   }else{
    assert.ok(receipt);assert.ok(metrics);assert.equal(metrics.closedTrades,0);assert.equal(metrics.winRatePct,null);
    assert.equal(rendered[index][8],'0');assert.equal(rendered[index][9],'未知 / 无已平仓片段');
    if(kind==='blocked'){
     assert.equal(row.status,'no-buy-fills');assert.equal(row.paperReturnPct,null);
     assert.equal(receipt.ordinaryFillCount,0);assert.equal(receipt.grossRecordedNotionalCny,0);
     assert.equal(receipt.recordedOrdinaryFeesCny,0);assert.equal(receipt.investedCloseSessions,0);assert.equal(receipt.maxMarkedInvestedPct,0);
     assert.equal(metrics.openPositions,0);assert.ok(metrics.blockedOrders>0);assert.equal(rendered[index][7],'0%');
    }else{
     assert.equal(row.status,'paper-estimate');assert.ok(receipt.buyFillCount>0);assert.ok(metrics.openPositions>0);
     assert.equal(rendered[index][10],String(result.portfolios.systems[row.id].metrics.openPositions));
    }
   }
  }
  assert.deepEqual(result,before);
 }
});

test('C08 real unified native output survives archive serialization without granting ranking or trading',async t=>{
 dom(t);const {projectExecutionSummary,projectAccountComparisonMetrics,renderStrategyComparison}=await mod;
 const result=runUnifiedStrategyProject(history()),archive=JSON.parse(JSON.stringify(result)),before=structuredClone(archive);freeze(archive);
 const view=archive.strategyComparison,host=renderStrategyComparison(view);
 assert.match(text(host),/已记录实验条件身份/);assert.match(text(host),/不能判定策略优劣|未选出赢家/);
 assert.equal(view.fairComparisonGroup.rankingAuthorized,false);assert.equal(view.canTrade,false);assert.equal(view.eligibleForPromotion,false);
 assert.equal(receiptRows(host).length,SYSTEMS.length);
 for(const row of view.systems){
  const receipt=projectExecutionSummary(row,true),metrics=projectAccountComparisonMetrics(row,true);
  if(row.status==='not-evaluated'){assert.equal(receipt,null);assert.equal(metrics,null);}
  else{
   assert.ok(receipt);assert.ok(metrics);
   for(const [key,value] of Object.entries(receipt))assert.equal(value,row.executionSummary[key]);
   for(const [key,value] of Object.entries(metrics))assert.equal(value,archive.independentPortfolios.systems[row.id].metrics[key]);
  }
 }
 assert.deepEqual(archive,before);
});

test('C08 real report rejects mismatched, permission-claiming and legacy receipt displays',async t=>{
 dom(t);const {renderStrategyComparison}=await mod;
 const original=comparison(history(),signals()).view,before=structuredClone(original);freeze(original);
 for(const mutate of [v=>v.fairComparisonGroup.inputs.datasetFingerprint=hash('different-dataset'),
  v=>v.fairComparisonGroup.inputs.protocolFingerprint=hash('different-protocol'),
  v=>v.fairComparisonGroup.rankingAuthorized=true,
  v=>v.systems.forEach(row=>delete row.executionSummary),
  v=>v.systems.forEach(row=>row.executionSummary.canTrade=true)]){
  const copy=structuredClone(original);mutate(copy);freeze(copy);
  const rows=receiptRows(renderStrategyComparison(copy));
  assert.ok(rows.every(row=>row.slice(1).every(value=>value.startsWith('未知'))));
 }
 for(const permission of ['canTrade','canTrain','canNotify','verifiedLive','eligibleForPromotion','weightsChanged']){
  const copy=structuredClone(original);copy[permission]=true;freeze(copy);
  const host=renderStrategyComparison(copy);
  assert.match(text(host),/同条件回放未完成/);
  assert.equal(nodes(host,node=>node?.['data-arena-execution-receipt']==='true').length,0);
 }
 assert.deepEqual(original,before);
});

// The original settlement contract can credit shares from an explicit zero
// opening balance. Ordinary buy counts therefore cannot prove an empty account.
for(const outcome of ['ordinary-sell','held','settlement-exit']){
 test('C08 original zero-opening rights subscription renders '+outcome+' without inventing ordinary buys',async t=>{
  dom(t);const {projectExecutionSummary,projectAccountComparisonMetrics,renderStrategyComparison}=await mod;
  const h=history(),quantity=100,cost=1000;
  if(outcome!=='ordinary-sell')for(let i=31;i<dates.length;i++)h.stocks[0].bars[i].suspended=true;
  h.strategySettlements=Object.fromEntries(SYSTEMS.map(system=>{
   const entry={kind:'rights-subscription',eventId:'zero-opening-'+system,actionId:'c08-rights',sourceRecordId:'c08-zero-opening',
    symbol:'600001',source:'imported',provider:'synthetic-test-fixture',effectiveDate:dates[31],publishedAt:dates[30]+'T15:00:00+08:00',
    expectedQuantity:0,expectedCostBasis:0,shareDelta:quantity,basisDelta:cost,cashDelta:-cost};
   const exits=outcome==='settlement-exit'?[{...entry,kind:'delisting-cash',eventId:'rights-exit-'+system,actionId:'c08-rights-exit',
    effectiveDate:dates[32],publishedAt:dates[31]+'T15:00:00+08:00',
    expectedQuantity:quantity,expectedCostBasis:cost,shareDelta:-quantity,basisDelta:-cost,cashDelta:cost}]:[];
   return [system,[entry,...exits]];
  }));
  const result=comparison(h,signals(30).map(row=>({...row,verdict:'fail'})),{feeBps:0,slippageBps:0,sellTaxBps:0,minCommission:0});
  const before=structuredClone(result);freeze(result);
  assert.equal(result.view.fairComparisonGroup.status,'input-identity-bound-not-certified');
  const host=renderStrategyComparison(result.view),rendered=receiptRows(host);
  for(const [index,row] of result.view.systems.entries()){
   const account=result.portfolios.systems[row.id],original=row.executionSummary;
   assert.equal(row.status,'no-buy-fills');assert.equal(row.buyFills,0);assert.equal(row.paperReturnPct,null);
   assert.equal(account.fills.filter(fill=>fill.side==='buy').length,0);
   assert.ok(account.orders.some(order=>order.kind==='rights-subscription'));
   if(outcome==='ordinary-sell'){
    assert.equal(original.sellFillCount,1);assert.equal(original.settlementExitCount,0);
    assert.equal(account.metrics.closedTrades,1);assert.equal(account.metrics.winRatePct,0);
   }else{
    assert.equal(original.ordinaryFillCount,0);assert.ok(original.investedCloseSessions>0);assert.ok(original.maxMarkedInvestedPct>0);
    assert.equal(original.grossRecordedNotionalCny,0);assert.equal(original.recordedOrdinaryFeesCny,0);
    if(outcome==='held'){
     assert.equal(account.metrics.openPositions,1);assert.equal(account.metrics.closedTrades,0);assert.equal(account.metrics.winRatePct,null);
    }else{
     assert.equal(original.settlementExitCount,1);assert.equal(account.metrics.openPositions,0);assert.equal(account.metrics.closedTrades,1);
    }
   }
   const receipt=projectExecutionSummary(row,true),metrics=projectAccountComparisonMetrics(row,true);
   assert.ok(receipt,'producer-validated corporate entries must not be rejected as impossible no-buy receipts');
   assert.ok(metrics,'no ordinary buys must not erase original open positions or closed fragments');
   for(const [key,value] of Object.entries(receipt))assert.equal(value,original[key],key);
   for(const [key,value] of Object.entries(metrics))assert.equal(value,account.metrics[key],key);
   assert.equal(rendered[index][1],receipt.ordinaryFillCount+'（0/'+receipt.sellFillCount+'）');
   assert.equal(rendered[index][2],String(receipt.settlementExitCount));
   assert.equal(rendered[index][3],String(receipt.grossRecordedNotionalCny));assert.equal(rendered[index][4],'0');
   assert.equal(rendered[index][6],receipt.investedCloseSessions+' / '+receipt.valuationSessions);
   assert.equal(rendered[index][7],receipt.maxMarkedInvestedPct+'%');
   assert.equal(rendered[index][8],String(metrics.closedTrades));
   assert.equal(rendered[index][9],metrics.closedTrades?'0.00%':'未知 / 无已平仓片段');
   assert.equal(rendered[index][10],String(metrics.openPositions));
   assert.equal(projectExecutionSummary(row,false),null);
   assert.equal(projectAccountComparisonMetrics({...row,accountMetrics:{...row.accountMetrics,closedTrades:row.accountMetrics.closedTrades+1}},true),null);
   assert.equal(projectExecutionSummary({...row,executionSummary:{...original,investedCloseSessions:original.valuationSessions+1}},true),null);
   assert.equal(projectExecutionSummary({...row,executionSummary:{...original,maxMarkedInvestedPct:101}},true),null);
   const unknown=projectExecutionSummary({...row,executionSummary:{...original,maxMarkedInvestedPct:null}},true);
   assert.equal(unknown.maxMarkedInvestedPct,null,'unavailable exposure remains unknown, including rights-funded holdings');
   if(!original.ordinaryFillCount){
    assert.equal(projectExecutionSummary({...row,executionSummary:{...original,grossRecordedNotionalCny:1}},true),null);
    assert.equal(projectExecutionSummary({...row,executionSummary:{...original,recordedOrdinaryFeesCny:1}},true),null);
   }
  }
  assert.match(text(host),/未选出赢家/);assert.equal(result.view.fairComparisonGroup.rankingAuthorized,false);
  assert.deepEqual(result,before,'rendering must not mutate a frozen original rights ledger or receipt');
 });
}
