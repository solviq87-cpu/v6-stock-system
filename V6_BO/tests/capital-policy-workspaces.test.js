'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {capitalPolicyReadout}=require('../src/core/capital-policy-readout');
const {deepResearchHttp}=require('../src/server/deep-research-http');
const now=1701000000000;
const flags={researchOnly:true,canTrade:false,canNotify:false};

function source() {
  return {mode:'fayo-deep-research',replica:false,generatedAt:now,...flags,privateAccount:'private-fixture',research:{modules:{
    67:{policyStudy:{asOf:now,...flags,stages:[{policyId:'declared-example',declaredAt:now-200,stage:'announced',
      status:'current-declaration',evidence:{source:'archive-source',securities:['600000'],secret:'private-fixture'}}]}},
    69:{assetTransmission:{mode:'existing-private-asset-transmission-v1',...flags,reports:{F172:{status:'observed-research',rows:[
      {source:'sample-source',startAt:now-300000,endAt:now,broadFunds:2,industryFunds:1,broadAmountCny:0,industryAmountCny:25,
        shares:[{fund:'ETF-example',shareChange:0,account:'private-fixture'}],privateAccount:'private-fixture'}]}}}}
  }}};
}
test('capital-policy projection retains collected zero and underlying units, omits private accounts, fund identities and unverified flows stay separate',()=>{
  const background={mode:'official-background-archive-overview',canTrade:false,pointInTimeBacktestReady:false,asOf:now,status:'partial',
    rows:[{provider:'szse-fund',status:'verified-latest-receipt',availableAt:now-1,sourcePublishedAt:null,sourceRevisedAt:null,
      scope:{month:'2023-09'},records:[{symbol:'159901',monthlyTurnoverWanCny:null,secret:'private-fixture'}]}]};
  const got=capitalPolicyReadout(source(),background,now);
  assert.equal(got.windows[0].broadAmountCny,0);assert.equal(got.windows[0].shares[0].change,0);
  assert.equal(got.monthly[0].records[0].turnoverWan,null);assert.equal(got.stages[0].source,'archive-source');
  assert.ok(!JSON.stringify(got).includes('private-fixture'));assert.equal(got.canTrade,false);
});
test('future reports and out-of-cutoff windows do not populate the corresponding display',()=>{
  const future=source();future.generatedAt=now+1;
  assert.equal(capitalPolicyReadout(future,null,now).stages.length,0);
  const badWindow=source();badWindow.research.modules[69].assetTransmission.reports.F172.rows[0].endAt=now+1;
  assert.equal(capitalPolicyReadout(badWindow,null,now).windows.length,0);
  const absent=capitalPolicyReadout(null,null,now);
  assert.equal(absent.reportAt,null);assert.deepEqual(absent.monthly,[]);assert.deepEqual(absent.windows,[]);
});
test('capital-policy read is authorized both before and after awaiting existing evidence and never runs the original model',async()=>{
  let reads=0,allowed=true;
  const invoke=async read=>{
    let status,body;
    await deepResearchHttp({method:'GET',headers:{}},{writeHead(n){status=n;},end(s){body=JSON.parse(s);}},
      {body:'',url:new URL('http://localhost/api/research/deep/capital-policy'),authenticate:()=>allowed,isReplica:()=>false,
        readCapitalPolicy:async()=>{reads++;return read();},clock:()=>now,
        readSnapshot:()=>assert.fail('unexpected snapshot'),job:()=>assert.fail('unexpected model or collection')});
    return {status,body};
  };
  const ok=await invoke(()=>capitalPolicyReadout(null,null,now));assert.equal(ok.status,200);assert.equal(ok.body.result.reportAt,null);
  const late=await invoke(()=>{allowed=false;return {source:'private-fixture'};});assert.equal(late.status,403);assert.equal(late.body.result,undefined);
  const denied=await invoke(()=>assert.fail('viewer read research'));assert.equal(denied.status,403);assert.equal(reads,2);
});

test('monthly turnover requires adjacent verified receipts and stable index identity',async()=>{
 const {monthlyFacts}=await import('../public/nova/etf-monthly-facts.mjs');
 const monthly=['2025-03','2025-04'].map((month,i)=>({month,availableAt:10+i,
  documentId:'W'+String(i).repeat(21)+'.html',archiveHash:String(i).repeat(64),
  records:[{symbol:'159915',index:'399006',turnoverWan:10+i}]}));
 const r={mode:'capital-policy-readout-v1',archiveStatus:'available',researchOnly:true,canTrade:false,canNotify:false,asOf:12,monthly};
 assert.match(monthlyFacts(r)[0],/10\.00%/);
 for(const change of [{month:'2025-06'},{availableAt:13},{archiveHash:monthly[0].archiveHash}])
  assert.deepEqual(monthlyFacts({...r,monthly:[monthly[0],{...monthly[1],...change}]}),[]);
 monthly[1].records[0].index='000300';
 assert.deepEqual(monthlyFacts(r),[]);
});
