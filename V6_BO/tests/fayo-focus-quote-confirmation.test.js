'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const file=require.resolve('../server.js'),server=fs.readFileSync(file,'utf8');
const A=require('../analysis');
const start=Date.parse('2026-12-25T10:00:00+08:00'),code='600000';
function between(a,b){
 const i=server.indexOf(a),j=server.indexOf(b,i);
 assert.ok(i>=0&&j>i,a);
 return server.slice(i,j);
}
// Run the production monitor plan, snapshot eligibility, history, trend engine and
// alert generation. Stop before reservations and I/O. All rows are test inputs.
function fixture(){
 let now,rows;
 const state={candidatePool:[{code}],loop:{},inflowHistory:new Map(),trendState:new Map(),news:{},
   fundDays:new Map(),klines:new Map([[code,{rows:Array.from({length:26},()=>({close:10,high:10.1,pct:0,volume:100}))}]]),
   sectors:[],signals:[],stocks:[],ztBySector:{银行:[{},{}]}};
 const ctx=vm.createContext({
   require:require('node:module').createRequire(file),Date:class extends Date{static now(){return now;}},
   S:state,A,PAPER:{},fastStockWatch:{read:()=>[]},_radarPublicObservations:[],monitorCodes:[],
   em:{fetchBatchSnapshot:async codes=>{assert.ok(codes.includes(code));return rows;}},
   publishFastStockMoves(){},ingestPx(){},reviewSnapshotFields:q=>({quoteAt:q.quoteAt}),
   newsWarnsCode:()=>false,riseProbOf:()=>null,riskNoteOf:()=>'',stopRefOf:()=>'',sectorOfStock:()=>'银行',
   fuseLine:()=>'',stopRefNote:()=>''
 });
 const declarations=between('function fundsNumber(','\n}')+'\n}';
 vm.runInContext(declarations+'\n'+between('const FUNDS_CONTINUITY_MAX_GAP_MS','function applyObservedFunds(')+
  between('function signalCondition(','// Metadata only:')+between('function buildAlertsReport(','// 学习进化自检：'),ctx);
 const scan=vm.runInContext('(async()=>{const trace={async:(_,fn)=>fn({mark(){}})},strategies={run:f=>f()};'+
   between('const { monitorPlan, monitorCoverage }','// 去重推送——同一轮')+'return alerts;})',ctx);
 return {report:ctx.buildAlertsReport,async sample(sec,price,patch={}){
   now=start+sec*1000;
   rows=price==null?[]:[{code,name:'测试样本',price,pct:Math.round((price-10)*1000)/100,preClose:10,quoteSource:'eastmoney',
    quoteAt:now,receivedAt:now,canTrade:true,canNotify:true,fundsSource:'eastmoney',fundsRetrievedAt:now,fundsSourceTimestamp:now,
    fundsUnit:'CNY',fundsMethod:'vendor-order-size-estimate',mainInflow:1e6,mainPct:3,...patch}];
   return scan();
 }};
}
test('focus trend must not count one repeated quote as three confirmations',async()=>{
 const f=fixture();
 await f.sample(0,9.98);await f.sample(5,10.2);
 await f.sample(10,10.2,{quoteAt:start+5000});
 assert.equal((await f.sample(15,10.2,{quoteAt:start+5000})).length,0);
});
test('three distinct advancing observations still produce the two original trend reasons together',async()=>{
 const f=fixture();
 for(const [sec,px] of [[0,9.98],[5,10.2],[10,10.21]])assert.equal((await f.sample(sec,px)).length,0);
 const alerts=await f.sample(15,10.22);
 assert.equal(alerts.length,1);
 assert.equal(alerts[0].type,'趋势票');
 assert.equal(alerts[0].ruleInputs.matched.length,2);
 assert.equal((await f.sample(20,10.26)).length,0);
});
test('monitor gaps, nonpositive flows, source changes and clock reversals interrupt the hold',async t=>{
 for(const [name,px,patch] of [
   ['omitted',null,{}],['unknown funds clock',10.2,{fundsSourceTimestamp:null}],
   ['withdrawn',10.2,{canNotify:false}],['outflow',10.2,{mainInflow:-1}],
   ['source change',10.2,{quoteSource:'tencent'}],['price rewind',10.2,{quoteAt:start+1000}],
   ['funds replay',10.2,{fundsSourceTimestamp:start+5000}],
   ['last stale millisecond',10.2,{quoteAt:start-5001}]
 ])await t.test(name,async()=>{
   const f=fixture();await f.sample(0,9.98);await f.sample(5,10.2);
   assert.equal((await f.sample(10,px,patch)).length,0);
   assert.equal((await f.sample(15,10.2)).length,0);
   assert.equal((await f.sample(20,10.2)).length,0);
 });
});
test('overnight or long pauses cannot turn morning ticks into a later hold',async()=>{
 for(const elapsed of [90,86400]){
  const f=fixture(); await f.sample(0,9.98);await f.sample(5,10.2);await f.sample(10,10.2);
  assert.equal((await f.sample(elapsed,10.22)).length,0);
 }
});
test('original 0.25-point alert stays available without certifying a seal; stale quote never fires',async()=>{
 const f=fixture();
 const near=await f.sample(15,10.98,{quoteAt:start});
 assert.equal(near.length,1);assert.equal(near[0].type,'涨停');
 assert.doesNotMatch(f.report(near),/已封板|触及涨停价/);
 assert.match(near[0].logic,/涨停观察区间/);
 const atLimit=await f.sample(20,11);
 assert.match(atLimit[0].logic,/现价与规则涨停价一致/);
 assert.doesNotMatch(f.report(atLimit),/已封板/);
 assert.equal((await f.sample(21,11,{quoteAt:start+5999})).length,0);
});
test('missing original funds time never borrows the independently advancing price time',async()=>{
 const f=fixture();
 for(const [sec,px] of [[0,9.98],[5,10.2],[10,10.21],[15,10.23]])
   assert.equal((await f.sample(sec,px,{fundsSourceTimestamp:null})).length,0);
});
test('resetting observations after a lapse does not reset same-day firing discipline',async()=>{
 const f=fixture();
 for(const [sec,px] of [[0,9.98],[5,10.2],[10,10.21],[15,10.23],[70,9.98],[75,10.2],[80,10.21],[85,10.23]])
   assert.equal((await f.sample(sec,px)).length,sec===15?1:0);
});
