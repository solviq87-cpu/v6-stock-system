'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fetchSinaSectors,fetchSinaSectorStocks}=require('../em');
const {projectSseMarginReceipt}=require('../src/core/e2-public-market-adapters');
const receivedAt=Date.parse('2026-12-01T08:00:00Z');
const response=raw=>({clock:()=>receivedAt,request:async()=>Buffer.from(raw)});
test('business Sina entry preserves real zero, unknown, source and actual receipt without claiming a quote timestamp',async()=>{
 const rows=await fetchSinaSectors(response('var data={"n":"n,industry,,,,","b":"b,other,,,,0"};'));
 assert.deepEqual(rows.map(s=>s.pct),[null,0]);
 assert.ok(rows.every(s=>s.source==='sina'&&s.quoteAt===null&&s.receivedAt===receivedAt&&!s.canTrade));
});
test('constituent adapter quarantines conflicting/cross-market IDs and preserves explicit BSE members',async()=>{
 const row={code:'600001',symbol:'sh600001',name:'example',trade:'3',changepercent:'0',turnoverratio:null};
 const raw=JSON.stringify([row,{...row,trade:'4'},{...row,code:'000001'},
  {...row,code:'920001',symbol:'bj920001',trade:'',changepercent:null}]);
 const rows=await fetchSinaSectorStocks('new_test',6,response(raw));
 assert.deepEqual(rows.map(s=>[s.code,s.price,s.pct,s.turnover]),[['920001',null,null,null]]);
 let calls=0;
 for(const [node,n] of [['bad&x=1',6],['ok',1001],['ok','60']])
  await assert.rejects(fetchSinaSectorStocks(node,n,{request:()=>{calls++;}}));
 assert.equal(calls,0);
});
const params={code:'600519',requestedDate:'2026-11-30',receivedAt,asOf:receivedAt};
const row={stockCode:'600519',securityAbbr:'example',opDate:'20261130',rzmre:0,rqyl:42};
function sample(rows=[row],extra={}){
 return Buffer.from(JSON.stringify({result:rows,tabType:'mxtype',stockCode:'600519',detailsDate:'20261130',actionErrors:[],fieldErrors:{},...extra}));
}
test('SSE original keyed response has traceable units, cutoff, zero and direct upstream identity',()=>{
 const r=projectSseMarginReceipt(sample(),params);
 assert.equal(r.rows[0].financingBuy,0);assert.equal(r.rows[0].financingBalance,null);
 assert.equal(r.rows[0].lendingBalanceQuantity,42);assert.equal(r.upstreamGroup,'sse');
 assert.equal(r.interface,'queryMargin.do');assert.match(r.rawSha256,/^[a-f0-9]{64}$/);assert.equal(r.canTrade,false);
 for(const bad of [sample([],{actionErrors:['error']}),sample([],{simulated:true}),sample([],{stockCode:'600000'}),sample([],{detailsDate:'20261129'}),sample([{...row,stockCode:'600000'}])])
  assert.throws(()=>projectSseMarginReceipt(bad,params));
 assert.throws(()=>projectSseMarginReceipt(sample(),{...params,asOf:receivedAt-1}));
 assert.equal(projectSseMarginReceipt(sample([{...row,opDate:'20261129'}]),params).rows.length,0);
 assert.deepEqual(projectSseMarginReceipt(sample([row,{...row,rzmre:99}]),params).conflictingKeys,['600519']);
});
