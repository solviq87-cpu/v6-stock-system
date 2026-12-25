'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../public/nova/tianshu.html'),'utf8');
function loadLines(closeReceipt){
 return Function('TianShuAPI',source.slice(source.indexOf('function stateObservationLines('),
  source.indexOf('function renderStateReceipt('))+';return stateObservationLines;')({closeReceipt});
}
const lines=loadLines(()=>null);
const asOf=Date.parse('2020-12-22T09:30:00+08:00');
const read=radar=>lines({opportunityRadar:{day:'2020-12-22',asOf,total:0,items:[],...radar}}).at(-1)[2];
test('four state cards distinguish confirmed empty from missing or inconsistent radar coverage',()=>{
 assert.equal(read({status:'valid-empty'}),'2020-12-22 · 0 条');
 for(const x of [{status:'observed'},{status:'scanning'},{status:'not-yet-observed'},
  {status:'valid-empty',error:'unavailable'},{status:'valid-empty',total:1},
  {status:'valid-empty',day:'2020-12-21'}])assert.equal(read(x),null);
});
test('sample breadth zero requires a known denominator',()=>{
 const breadth=mood=>lines({dashboard:{observedAt:asOf,mood}})[2][2];
 const counts={upN:0,flatN:0,downN:4,upRatio:0};
 assert.equal(breadth(counts),'0%（上涨 0 / 有效 4）');
 for(const change of [{downN:0},{flatN:null},{upRatio:100}])assert.equal(breadth({...counts,...change}),null);
});
test('extracted state observations inject the existing close-review boundary without creating archive evidence',()=>{
 const seen=[],state={dashboard:{observedAt:asOf,mood:{upN:0,flatN:0,downN:4,upRatio:0}},
  opportunityRadar:{day:'2020-12-22',asOf,total:0,items:[],status:'valid-empty'}};
 const output=loadLines(value=>{seen.push(value);return null;})(state);
 assert.equal(seen.length,1);assert.equal(seen[0],state);
 assert.equal(output.at(-1)[2],'2020-12-22 · 0 条');
 assert.equal(output.some(([field])=>field.startsWith('reviewDashboard.')),false);
});
