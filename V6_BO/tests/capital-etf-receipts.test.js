'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {reviewAssetTransmission}=require('../src/core/asset-transmission-review');
const {capitalPolicyReadout}=require('../src/core/capital-policy-readout');
const {start,end,receipt,calendar,records,evidence,shares,endpoint,authorizedServer}=require('./helpers/capital-etf-fixture.cjs');
const run=rows=>reviewAssetTransmission(rows,{asOf:receipt,calendar});
const flags={researchOnly:true,canTrade:false,canNotify:false};
const project=assetTransmission=>capitalPolicyReadout({mode:'fayo-deep-research',generatedAt:receipt,replica:false,...flags,
 research:{modules:{69:{assetTransmission}}}},null,receipt);
test('C18 ETF research and the original projection use a fraction of the same sample, preserving the latest receipt',()=>{
 const rows=records(),view=project(run(rows));
 assert.equal(view.windows.length,1);
 const [w]=view.windows;
 assert.equal(w.broadAmountCny,100);assert.equal(w.industryAmountCny,300);
 assert.equal(w.industryAmountShare,.75);assert.equal(w.amountUnit,'CNY');
 assert.equal(w.firstKnownAt,receipt);assert.equal(w.source,rows[2].source);
 assert.equal(w.startAt,start);assert.equal(w.endAt,end);
 assert.doesNotMatch(JSON.stringify(w),/authorization|evidenceId|archiveHash/);
 assert.equal(view.canTrade,false);assert.equal(view.canNotify,false);
 for(const point of rows[3].points)point.amount=10000;
 const [zero]=project(run(rows)).windows;
 assert.equal(zero.industryAmountCny,0);assert.equal(zero.industryAmountShare,0);
});
test('C18 one estimated, revoked, mislabeled or contradictory constituent cannot produce ETF traded amounts',()=>{
 for(const patch of [{amountEstimated:true},{estimated:true},{amountMethod:'market-cap-times-turnover-estimate'},
   {amountStatus:'estimated'},{amountBasis:'estimated'},{amountUnit:'USD'},{amountConflict:true},
   {quality:{amountStatus:'estimate'}},{feed:{withdrawn:true}},{withdrawn:true},{provider:'another-feed'},
   {revokedAt:start},{symbol:'510300'}]){
  for(const index of [-1,1]){
   const rows=records(),target=index===-1?rows[3]:rows[3].points[index];
   Object.assign(target,patch);
   const view=run(rows);
   assert.equal(view.reports.F172.rows.length,0,JSON.stringify({patch,index}));
   assert.deepEqual(view.reports.F022.rows.map(x=>x.fund),['510300']);
   assert.equal(project(view).windows.length,0);
  }
 }
});
test('C18 EV15 archive and minute clocks respect actual receipt time and explicit time zones',()=>{
 const a=records(),point=a[3].points[4];
 point.amountKnownAt=new Date(point.receivedAt).toISOString();
 point.feed={quoteAt:new Date(point.quoteAt).toISOString()};
 assert.equal(project(run(a)).windows.length,1);
 for(const mutate of [
  r=>r[3].points[4].amountKnownAt=point.receivedAt+1,
  r=>r[3].points[4].firstKnownAt=receipt+1,
  r=>r[3].points[4].feed={quoteAt:point.quoteAt+1},
  r=>r[3].points[4].quality={availableAt:receipt+1},
  r=>r[3].points[4].amountKnownAt='2026-11-20T10:04:03',
  r=>r[3].declaredFirstKnownAt=receipt+1,
  r=>r[3].amountKnownAt=receipt+1,
  r=>r[3].quality={recordedAt:receipt-1},
  r=>r[3].authorization.revoked=true,
  r=>r[3].authorization.knownAt=receipt+1,
  r=>r[1].withdrawn=true]){
  const rows=records();mutate(rows);
  assert.equal(project(run(rows)).windows.length,0,String(mutate));
 }
});
test('C18 rejected ETF share evidence does not suppress independent secondary-market turnover',()=>{
 const before=evidence(shares('2026-11-19',1000),start-84000000),after=evidence(shares('2026-11-20',1000),start-1800000);
 const window=(r)=>project(run([...records(),before,r])).windows[0];
 assert.equal(window(after).shares[0].change,0);
 for(const patch of [{withdrawn:true},{estimated:true},{authorization:{...after.authorization,revoked:true}},
   {quality:{availableAt:end+1}}]){
  const w=window({...after,...patch});
  assert.equal(w.shares.length,0,JSON.stringify(patch));assert.equal(w.industryAmountCny,300);
 }
});
test('C18 the public projection never promotes an estimated or late record from a saved report',()=>{
 for(const patch of [{amountStatus:'estimated'},{amountMethod:'close-times-volume-estimate'},{amountUnit:'USD'},
  {source:' '},{firstKnownAt:receipt+1},{quality:{withdrawn:true}}]){
  const report=run(records());
  Object.assign(report.reports.F172.rows[0],patch);
  assert.equal(project(report).windows.length,0,JSON.stringify(patch));
 }
 const changed=run(records());
 changed.reports.F172.rows[0].evidence[0].recordedAt=receipt+1;
 assert.equal(project(changed).windows.length,0);
});
test('C18 original HTTP projection refuses viewer sessions and a newly estimated ETF revision',{timeout:60000},async t=>{
 const {server,close,initial,replace}=await authorizedServer();
 t.after(close);
 assert.equal(initial.computed,1);
 const first=await server.request(endpoint);
 assert.equal(first.status,200);assert.equal(first.body.result.windows[0].industryAmountShare,.75);
 assert.equal(first.body.result.windows[0].firstKnownAt,receipt);
 const denied=await server.request(endpoint,'GET',null,server.viewerToken);
 assert.equal(denied.status,403);assert.equal(denied.body.result,undefined);
 assert.equal((await replace()).computed,0);
 assert.deepEqual((await server.request(endpoint)).body.result.windows,[]);
 assert.equal(initial.rows[0].industryAmountCny,300);
});

test('C18 ETF monthly turnover retains the original receipt, distinguishes zero and refuses estimated or late values',()=>{
 const monthly=(record={},source={})=>capitalPolicyReadout(null,{mode:'official-background-archive-overview',
  status:'partial',asOf:receipt,canTrade:false,pointInTimeBacktestReady:false,rows:[{
   provider:'szse-fund',status:'verified-latest-receipt',scope:{month:'2026-10',documentId:'W'+'2'.repeat(21)+'.html'},
   sourcePublishedAt:null,sourceRevisedAt:null,archiveHash:'b'.repeat(64),availableAt:receipt,firstKnownAt:receipt-1000,
   records:[{symbol:'159915',trackingIndex:'399006',monthlyTurnoverWanCny:0,...record},
    {symbol:'159919',trackingIndex:'399300',monthlyTurnoverWanCny:1}],...source}]},receipt).monthly;
 assert.equal(monthly()[0].firstKnownAt,receipt-1000);
 assert.equal(monthly()[0].records[0].turnoverWan,0);
 for(const patch of [{amountStatus:'estimated'},{estimated:true},{amountUnit:'USD'},{quality:{withdrawn:true}},{amountKnownAt:receipt+1}]){
  const entries=monthly(patch)[0].records;
  assert.equal(entries[0].turnoverWan,null,JSON.stringify(patch));assert.equal(entries[1].turnoverWan,1);
 }
 assert.deepEqual(monthly({},{firstKnownAt:receipt+1}),[]);
 assert.deepEqual(monthly({},{revoked:true}),[]);
});

test('C18 a conflicting ratio cannot become a published percentage or erase valid amounts',()=>{
 const input=run(records());input.reports.F172.rows[0].industryAmountShare=75;
 const [w]=project(input).windows;
 assert.equal(w.industryAmountShare,null);assert.equal(w.industryAmountCny,300);
});
