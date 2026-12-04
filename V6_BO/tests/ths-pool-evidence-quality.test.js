'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../em.js'),'utf8');
async function read(rows){
 const start=source.indexOf('async function fetchZTPoolThs('),end=source.indexOf('\n}',start)+2;
 const helpers=source.slice(source.indexOf('function observedFlowNumber('),source.indexOf('// A single contradictory duplicate'));
 const ctx=vm.createContext({curlGet:async()=>({data:{info:rows}}),thsHighDays:()=>({lbc:null,days:null,cont:null}),
  _srcWarn(){},console:{warn(){}}});
 vm.runInContext(helpers+'\n'+source.slice(start,end),ctx);return ctx.fetchZTPoolThs('20261204');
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
