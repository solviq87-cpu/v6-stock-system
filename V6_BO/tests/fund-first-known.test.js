'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {auditFundBatch,currentFlowMetadataOK}=require('../src/core/fund-batch-coverage');
const {createCandidateFundReview}=require('../src/core/candidate-fund-evidence');
const {inspectThreeSessionFunds}=require('../src/core/fund-history-cache');
const {fetchPublicContext}=require('../src/core/public-market-context');
const {fetchCloseFlow}=require('../src/research/close-stock-details');
const {publicContextView}=require('../src/core/linked-market-intelligence');

const code='600000',day='2026-12-11',at=Date.parse(day+'T16:00:00+08:00');
const flow={source:'eastmoney',unit:'CNY',fundsMethod:'vendor-order-size-estimate',retrievedAt:at};
const compact=ms=>new Date(ms).toISOString();
const early=Date.parse(day+'T14:58:00+08:00');
function batch(patch={}){
 const rows=[{...flow,code,today:0,pct:0,d5:99,upstream:'eastmoney',fundsUnit:'CNY',
  sourceTimestamp:at-15000,...patch}];
 rows.fundsCoverage={schemaVersion:1,provider:'eastmoney',startedAt:at-1000,finishedAt:at,requested:1,returned:1,
  batches:[{index:0,attempts:1,codes:[code],returned:1,missingCodes:[]}]};
 return rows;
}
test('EV15 first knowledge must exist by the wire receipt before original timing is dropped',()=>{
 const row={sourceTimestamp:at-15000,firstKnownAt:compact(at-1),knownAt:day+'T16:00:00+08:00'};
 assert.equal(currentFlowMetadataOK(row,at),true);
 for(const patch of [{firstKnownAt:at+1},{firstKnownAt:day+'T16:00:00'},{firstKnownAt:at-15001},
  {knownAt:at-2},{sourceTimestamp:undefined,fundsSourceTimestamp:at},
  {sourceTimestamp:undefined,fundsSourceTimestamp:at-15000,firstObservedAt:at-15001}]){
  assert.equal(currentFlowMetadataOK({...row,...patch},at),false,JSON.stringify(patch));
 }
});
test('EV15 a late or contradictory estimate cannot qualify for a five-session candidate',()=>{
 for(const [patch,valid] of [[{},true],[{firstKnownAt:at,knownAt:compact(at)},true],
  [{firstKnownAt:at+1},false],[{knownAt:at+1},false],[{availableAt:at+1},false],
  [{recordedAt:at+1},false],[{firstObservedAt:at+1},false],[{observedAt:at+1},false],
  [{retrievedAt:at-1,firstKnownAt:at},false],[{firstKnownAt:at-1,knownAt:at-2},false],
  [{firstKnownAt:at-15001},false],[{receivedAt:at-15001},false]]){
  const rows=batch(patch),scope={eligible:[code],asOf:at};
  const result=auditFundBatch({...scope,roster:[code],rows});
  const {evidence}=createCandidateFundReview({...scope,day,batch:rows}).review({code},null,rows[0]);
  assert.deepEqual([result.total.R,result.total.V,result.total.T,result.total.zeroEstimates,evidence.days,evidence.total,evidence.blocked],
   [1,+valid,+valid,+valid,valid?5:null,valid?99:null,!valid],JSON.stringify(patch));
 }
});
test('EV15 three-session totals cannot use contradictory first knowledge or an intraday observation',()=>{
 const history=['09','10','11'].map((d,i)=>({...flow,code,main:i-1,date:'2026-12-'+d,
  firstKnownAt:at,sourceTimestamp:Date.parse('2026-12-'+d+'T15:00:00+08:00')}));
 const result=patch=>inspectThreeSessionFunds({day,code,asOf:at,rows:[...history.slice(0,2),{...history[2],...patch}]});
 assert.equal(result({}).total,0);
 for(const patch of [{firstKnownAt:early},{knownAt:at-1},{firstObservedAt:early,sourceTimestamp:null},
  {sourceTimestamp:null,firstKnownAt:early},{fundsWithdrawnAt:at-1},{fundsRevoked:true},{mainNetInflow:99}]){
  assert.equal(result(patch).total,null,JSON.stringify(patch));
 }
});
const line=day+',0,-20,-80,40,60,0,-.2,-.8,.4,.6,10,.5,0,0';
function request(top,inner){
 const raw=Buffer.from(JSON.stringify({rc:0,...top,data:{market:1,code,klines:[line],...inner}}));
 return async target=>{
  if(new URL(target).searchParams.get('secid')!=='1.'+code)throw Error('no secondary source in this fixture');
  return {raw};
 };
}
test('EV15 reject late, withdrawn or conflicting envelope clocks in both public research and close intake',async()=>{
 for(const [top,inner] of [[{firstKnownAt:at+1},{}],[{},{firstKnownAt:at+1}],
  [{firstKnownAt:at},{firstKnownAt:at-1}],[{firstKnownAt:at-1},{knownAt:at-2}],
  [{sourceTimestamp:at},{firstKnownAt:at-1}],[{fundsWithdrawn:true},{}],[{},{fundsInvalidatedAt:at}]]){
  const get=request(top,inner);
  const ctx=await fetchPublicContext({symbol:code,date:day,historyDays:1},{now:()=>at,requestJson:get});
  const receipt=await fetchCloseFlow(code,day,{request:get,clock:()=>at,expectedClose:10});
  assert.equal(publicContextView(ctx,at).funds.stock,null,JSON.stringify([top,inner]));
  assert.equal(receipt,null,JSON.stringify([top,inner]));
 }
 const get=request({firstKnownAt:compact(at)},{firstKnownAt:day+'T16:00:00+08:00'});
 assert.equal((await fetchCloseFlow(code,day,{request:get,clock:()=>at,expectedClose:10})).mainInflow,0);
});
function present(level,patch){
 const record={tradeDate:day,mainNetInflow:0},stockFlow={...flow,symbol:code,records:[record]};
 const context={source:'eastmoney',tradeDate:day,retrievedAt:at,stockFlow};
 Object.assign([context,stockFlow,record][level],patch);
 return publicContextView(context,at).funds.stock;
}
test('EV15 a removed or late receipt cannot leak through the saved public flow projection',()=>{
 for(const level of [0,1,2]){
  for(const patch of [{withdrawn:true},{revokedAt:at},{firstKnownAt:at+1},{knownAt:at-1,firstKnownAt:at},
   {fundsStatus:'withdrawn'},{quality:{withdrawn:true}},{feed:{firstKnownAt:at+1}}]){
   assert.equal(present(level,patch),null,JSON.stringify([level,patch]));
  }
  const v=present(level,{firstKnownAt:at});
  assert.equal(v.records[0].dailyResearchEligible,true);
  assert.equal(v.records[0].mainNetInflow,0);
 }
});
test('EV15 retain descriptive intraday flows but do not give them a completed-session flag',()=>{
 for(const level of [1,2]){
  for(const field of ['firstKnownAt','knownAt','availableAt','recordedAt']){
   const v=present(level,{[field]:early});
   assert.equal(v.records[0].mainNetInflow,0);
   assert.equal(v.records[0].dailyResearchEligible,false,JSON.stringify([level,field]));
  }
 }
});
test('EV15 a withdrawn or post-cutoff batch cannot revalidate a clean-looking candidate row',()=>{
 for(const patch of [{withdrawn:true},{firstKnownAt:at+1},{quality:{revoked:true}}]){
  for(const scope of ['envelope','chunk']){
   const rows=batch();
   Object.assign(scope==='envelope'?rows.fundsCoverage:rows.fundsCoverage.batches[0],patch);
   const review=createCandidateFundReview({eligible:[code],day,asOf:at,batch:rows});
   const {evidence}=review.review({code},null,rows[0]);
   assert.equal(evidence.total,null,scope+JSON.stringify(patch));
   assert.equal(evidence.blocked,true);
  }
 }
});
test('EV15 unknown original timing remains distinct from a zero estimate',()=>{
 const missing=batch({sourceTimestamp:null,firstKnownAt:null});
 const {total,details}=auditFundBatch({eligible:[code],roster:[code],rows:missing,asOf:at});
 assert.equal(total.T,0);
 assert.equal(total.zeroEstimates,1);
 assert.equal(details[0].timelyZero,false);
 assert.equal(details[0].reason,'missing-funds-time');
 const conflict=batch({mainNetInflow:25});
 assert.equal(auditFundBatch({eligible:[code],roster:[code],rows:conflict,asOf:at}).total.V,0);
});
test('EV15 chunk rejection leaves the other receipt and original denominator intact',()=>{
 const rows=batch(),coverage=rows.fundsCoverage;
 const other='600001',eligible=[code,other];
 rows.push({...rows[0],code:other});
 coverage.batches.push({...coverage.batches[0],index:1,codes:[other]});
 coverage.batches[0].withdrawn=true;
 coverage.requested=coverage.returned=2;
 const result=auditFundBatch({eligible,roster:eligible,rows,asOf:at});
 assert.deepEqual(result.total,{N:2,E:2,P:2,A:2,R:2,V:1,T:1,zeroEstimates:1});
 assert.equal(result.details[0].reason,'batch-evidence-conflict');
 assert.equal(result.details[1].timelyZero,true);
});
