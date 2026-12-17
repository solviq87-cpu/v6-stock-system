'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../em.js'),'utf8');
async function read(rows){
 const start=source.indexOf('async function fetchZTPoolThs('),end=source.indexOf('\n}',start)+2;
 const helpers=source.slice(source.indexOf('function observedFlowNumber('),source.indexOf('// A single contradictory duplicate'));
 const ctx=vm.createContext({curlGet:async()=>({data:{info:rows}}),
  _srcWarn(){},console:{warn(){}}});
 vm.runInContext(helpers+'\n'+source.slice(source.indexOf("function thsHighDays("),end),ctx);return ctx.fetchZTPoolThs('20261204');
}
test('THS missing fields and invalid counters remain unknown in the original adapter',async()=>{
 const rows=await read([{code:'002197'},{code:'600001',open_num:false,change_rate:false,latest:''},{code:'600002',open_num:-1}]);
 for(const row of rows){assert.equal(row.breakCount,null);assert.equal(row.pct,null);assert.equal(row.price,null);assert.equal(row.amount,null);}
});
test('THS explicit zeros survive, and a derived turnover is separated from actual trade amount',async()=>{
 const [zero,positive]=await read([{code:'002197',latest:'10',change_rate:'0',currency_value:'100000000',turnover_rate:'0',open_num:'0',order_amount:'0'},
  {code:'600001',currency_value:100000000,turnover_rate:1,open_num:2}]);
 assert.equal(zero.price,10);assert.equal(zero.pct,0);assert.equal(zero.turnover,0);assert.equal(zero.sealAmount,0);assert.equal(zero.breakCount,0);
 assert.equal(zero.amount,null);assert.equal(zero.estimatedAmount,0);assert.equal(positive.estimatedAmount,1000000);
 assert.equal(positive.amount,null);assert.equal(positive.amountMethod,'market-cap-times-turnover-estimate');
});
test('THS board evidence requires a complete, internally possible source label',async()=>{
 const labels=[undefined,null,false,'','未知','0板','2天3板','首板待核','x2板','-2板','1.2板','9007199254740992板',['首板'],'首板','2天2板','3连板','4天2板','3板'];
 const rows=await read(labels.map((high_days,i)=>({code:String(600001+i),high_days})));
 const values=Array.from(rows,r=>[r.limitUpCount,r.streak,r.streakCont,r.windowLimitCount]);
 assert.deepEqual(values.slice(0,-5),labels.slice(0,-5).map(()=>[null,null,null,null]));
 assert.deepEqual(values.slice(-5),[[1,1,true,1],[2,2,true,2],[3,3,true,3],[null,4,false,2],[3,3,true,3]]);
});
