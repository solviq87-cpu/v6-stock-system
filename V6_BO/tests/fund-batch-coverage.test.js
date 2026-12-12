'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {auditFundBatch}=require('../src/core/fund-batch-coverage');
const at=Date.parse('2026-12-11T10:00:00+08:00');
function input(){
 const eligible=Array.from({length:422},(_,i)=>String(i+1).padStart(6,'0'));
 const rows=eligible.slice(0,100).map(code=>({code,source:'eastmoney',upstream:'eastmoney',unit:'CNY',fundsUnit:'CNY',
  fundsMethod:'vendor-order-size-estimate',retrievedAt:at,sourceTimestamp:null,today:0,pct:0}));
 const batches=Array.from({length:5},(_,index)=>{
  const codes=eligible.slice(100*index,100*index+100);
  return {index,codes,attempts:index===4?0:1,returned:index?0:100,missingCodes:index?codes:[]};
 });
 Object.defineProperty(rows,'fundsCoverage',{value:{schemaVersion:1,provider:'eastmoney',startedAt:at-1000,finishedAt:at,
  batches,requested:422,returned:100}});
 return {roster:[...eligible,'600000','920001'],eligible,rows,asOf:at};
}
test('422 planned, 400 attempted, 100 zero estimates and no original times',()=>{
 const r=auditFundBatch(input());
 assert.deepEqual(r.total,{N:424,E:422,P:422,A:400,R:100,V:100,T:0,zeroEstimates:100});
 assert.equal(r.byExchange.BSE.E,0);assert.equal(r.validPerAttempt,.25);
 assert.equal(r.details[410].reason,'not-attempted');assert.equal(r.details[0].reason,'missing-funds-time');
});
test('timestamps, optional metrics, stale values, conflicts and missing fields stay distinct',()=>{
 const x=input();
 [{sourceTimestamp:at-15000},{sourceTimestamp:at-15001},{today:null},{midNet:'0'},{bigNet:7,superNet:6},
  {fundsConflict:true},{unit:'lots'},{quoteAt:at},{sourceTimestamp:at+1},{symbol:'600000'}]
  .forEach((v,i)=>Object.assign(x.rows[i],v));
 const r=auditFundBatch(x);
 assert.equal(r.total.T,1);assert.equal(r.total.V,93);
 assert.equal(r.details[1].reason,'stale');assert.equal(r.details[2].reason,'missing-fields');
 assert.equal(r.details[7].timely,false);
});
test('rejects inconsistent attempts, missing evidence, duplicates and future receipt',()=>{
 for(const change of [x=>x.rows.fundsCoverage.batches[0].attempts=0,x=>x.rows=x.rows.slice(),
  x=>x.rows[1]=x.rows[0],x=>x.asOf--,x=>x.roster.pop()&&x.roster.shift()]){
  const x=input();change(x);assert.throws(()=>auditFundBatch(x));
 }
});
test('consumer scopes overlap without inventing a veto or counting estimates as facts',()=>{
 const {auditFundDependencies}=require('../src/core/fund-batch-coverage');
 const x=input(),codes=x.eligible.slice(0,3);
 const consumers=[{id:'required',codes,required:true},{id:'optional',codes,required:false}];
 const r=auditFundDependencies(x,consumers);
 assert.equal(r.impact[0].requiredUnknown,3);assert.equal(r.impact[1].requiredUnknown,0);
 assert.equal(r.impact[1].optionalUnknown,3);assert.equal(r.total.R,100);
 assert.throws(()=>auditFundDependencies(x,[{id:'invalid',codes:['920001'],required:true}]));
 x.rows.fundsCoverage.originalTimeKnownRows=1;
 assert.throws(()=>auditFundBatch(x),/回执冲突/);
});
test('pool handoff rejects stale three-row sums and cannot substitute a five-day snapshot',()=>{
 const {inspectThreeSessionFunds}=require('../src/core/fund-history-cache');
 const day='2026-12-11',asOf=Date.parse(day+'T16:00:00+08:00');
 const row=(d,main)=>({date:'2026-12-'+d,main,source:'eastmoney',upstream:'eastmoney',
  fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',retrievedAt:asOf,sourceTimestamp:null});
 const query=rows=>inspectThreeSessionFunds({code:'600000',day,asOf,rows});
 const stale=query(['08','09','10'].map(d=>({...row(d,100),retrievedAt:asOf-86400000})));
 assert.equal(stale.status,'stale');assert.equal(stale.total,null);
 assert.equal(query([{d5:99,retrievedAt:asOf-86400000,sourceTimestamp:null}]).status,'rejected');
 assert.equal(query([]).status,'missing');
 assert.equal(query([row('08',1),row('09',2),row('11',4)]).status,'incomplete');
 assert.equal(query([row('09',1),row('10',2),{...row('11',3),retrievedAt:at}]).status,'unsettled');
 const zero=query([row('09',1),row('10',0),row('11',-1)]);
 assert.equal(zero.status,'historical-estimate');assert.equal(zero.total,0);
 assert.deepEqual(zero.sourceTimes,[null,null,null]);assert.equal(zero.verifiedLive,false);
 assert.equal(query([row('09',1),row('10',2),{...row('11',3),conflict:true}]).status,'rejected');
});
