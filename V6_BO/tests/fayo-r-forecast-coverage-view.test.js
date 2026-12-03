'use strict';
// Synthetic cohorts; real interval evaluator and real presentation expressions.
// A conditional hit rate must never stand in for due-population completeness.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const F=require('../src/core/model-forward-evaluation');
const source=fs.readFileSync(path.resolve(__dirname,'../public/nova/research-records.js'),'utf8');
const prefix=source.split('export function renderRecords')[0].replace(/^import .*$/gm,'').replace(/^export /gm,'');
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.own='';}
 set textContent(x){this.own=String(x);this.children=[];}get textContent(){return this.own+this.children.map(n=>n.textContent).join('');}
 append(...items){this.children.push(...items);}setAttribute(){}addEventListener(){}
}
function display(g){
 const old=source.match(/facts\((\{'状态':g\.status,'已到期 \/ 待到期 \/ 缺价':[\s\S]*?'后续修订':g\.revisedOutcomes\})\)/);
 const call=source.includes('function forecastGroupFacts(')?'forecastGroupFacts(g)':old?'facts('+old[1]+')':null;
 assert.ok(call,'original forecast presentation was not located');
 const scope={g,document:{createElement:tag=>new Element(tag)}};vm.runInNewContext(prefix+'\nglobalThis.result='+call+';',scope);
 return scope.result.textContent;
}
function cohort({due=4,pending=0,values=[{covered:true,intervalWidthPctOfOrigin:10},{covered:true,intervalWidthPctOfOrigin:30}],levels=[.1,.9],width=4}={}){
 const intervalEvidence=F.summarizeIntervalEvidence({dueUnique:due,quantileLevels:levels,values});
 return {status:'insufficient-independent-samples',matured:values.length,pending,missing:Math.max(0,due-values.length),dueUnique:due,notYetDueUnique:pending,invalidDue:0,
  mae:.3,naiveMae:.4,driftMae:.5,relativeMae:.75,pinballLoss:.1,intervalCoveragePct:intervalEvidence.conditionalCoveragePct,
  nominalCoveragePct:intervalEvidence.nominalCoveragePct,meanIntervalWidth:levels.length>=2&&values.length?width:null,signalDays:2,revisedOutcomes:0,intervalEvidence};
}
test('due population is read from the original evaluator rather than relabeling observed outcomes',()=>{
 const g=cohort(),before=JSON.stringify(g),text=display(g);assert.equal(g.dueUnique,4);assert.equal(g.matured,2);
 assert.match(text,/去重后已到期4/);assert.match(text,/有效结果 \/ 原待到期记录 \/ 缺价2 \/ 0 \/ 2/);assert.equal(JSON.stringify(g),before);
 assert.match(source,/\$\{g.horizon\}日`,forecastGroupFacts\(g\)/,'the existing scorecard must consume the readout');
});
test('100 percent conditional hits disclose 50 percent evidence coverage and both due-population bounds',()=>{
 const g=cohort();assert.equal(g.intervalEvidence.conditionalCoveragePct,100);assert.equal(g.intervalEvidence.outcomeCoveragePct,50);
 const text=display(g);assert.match(text,/有效区间子集覆盖 %100/);assert.match(text,/到期区间有效结果覆盖 %50/);
 assert.match(text,/全部到期覆盖下界 %50/);assert.match(text,/全部到期覆盖上界 %100/);
});
test('all missing due outcomes show known zero evidence coverage and unknown conditional hit rate',()=>{
 const g=cohort({due:3,values:[]}),text=display(g);assert.equal(g.intervalEvidence.status,'missing-mature-outcomes');
 assert.match(text,/去重后已到期3/);assert.match(text,/到期区间有效结果覆盖 %0/);assert.match(text,/有效区间子集覆盖 %未知/);
 assert.match(text,/全部到期覆盖下界 %0/);assert.match(text,/全部到期覆盖上界 %100/);
});
test('not-yet-due cohorts preserve a zero denominator without reporting success',()=>{
 const g=cohort({due:0,pending:3,values:[]}),text=display(g);assert.equal(g.intervalEvidence.outcomeCoveragePct,null);
 assert.match(text,/去重后已到期0/);assert.match(text,/去重后未到期3/);assert.match(text,/到期区间有效结果覆盖 %未知/);
});
test('point-only forecasts do not invent an interval or a nominal target',()=>{
 const g=cohort({levels:[],values:[]}),text=display(g);assert.equal(g.intervalEvidence.status,'not-provided');
 assert.match(text,/区间证据未提供区间/);assert.match(text,/模型声明目标覆盖 %未知/);assert.match(text,/平均区间宽度（价格单位）未知/);
});
test('observed zero hit rate remains distinct from full outcome availability',()=>{
 const g=cohort({due:2,values:[{covered:false,intervalWidthPctOfOrigin:20},{covered:false,intervalWidthPctOfOrigin:20}]}),text=display(g);
 assert.match(text,/有效区间子集覆盖 %0/);assert.match(text,/到期区间有效结果覆盖 %100/);assert.match(text,/全部到期覆盖上界 %0/);
});
test('older reports without population evidence remain unknown instead of reconstructing a favorable denominator',()=>{
 const g=cohort();delete g.intervalEvidence;delete g.dueUnique;delete g.notYetDueUnique;delete g.invalidDue;
 const text=display(g);assert.match(text,/去重后已到期未知/);assert.match(text,/到期区间有效结果覆盖 %未知/);assert.match(text,/有效区间子集覆盖 %100/);
});
test('price width, relative width, declared target and calibration status stay separate and preserve zero',()=>{
 const g=cohort({due:1,values:[{covered:true,intervalWidthPctOfOrigin:0}],width:0}),before=JSON.stringify(g),text=display(g);
 assert.match(text,/平均区间宽度（价格单位）0/);assert.match(text,/平均区间宽度\/初始价 %0/);assert.match(text,/模型声明目标覆盖 %80/);
 assert.match(text,/独立校准证据尚未认证/);assert.match(text,/绝对误差 MAE0\.3/);assert.match(text,/分位数损失0\.1/);assert.equal(JSON.stringify(g),before);
});
