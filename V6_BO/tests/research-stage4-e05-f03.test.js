'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interactionGainStudy,preEventTrendCheck}=require('../src/core/research-interaction-study');
let s=17;const rand=()=>{s=s*16807%2147483647;return s/2147483647-0.5;};
test('E05 交互项仅由训练期选择；真交互入选并在测试期一次性评估',()=>{
 // target ≈ A×B 符号驱动：|IC| 交互应显著高于单因子
 const rows=Array.from({length:200},()=>{const A=rand(),B=rand();return {A,B,returnPct:A*B*4+rand()*0.3};});
 const r=interactionGainStudy(rows,{factorA:'A',factorB:'B'});
 assert.equal(r.status,'ok');
 assert.equal(r.selected,true,'true interaction beats singles in training');
 assert.ok(Math.abs(r.train.interaction)>Math.max(Math.abs(r.train.singleA),Math.abs(r.train.singleB)));
 assert.ok(r.note.includes('一次性'));
 // 无线性关系的场景：单因子各自驱动 → 交互不入选
 const singles=Array.from({length:200},()=>{const A=rand(),B=rand();return {A,B,returnPct:A*2+B*2+rand()*0.2};});
 const r2=interactionGainStudy(singles,{factorA:'A',factorB:'B'});
 assert.equal(r2.selected,false,'additive-only data does not select the interaction');
 assert.ok(r2.note.includes('不构成事后筛选'));
 assert.equal(interactionGainStudy(rows.slice(0,40),{factorA:'A',factorB:'B'}).reason,'invalid-rows');
});
test('F03 事件前显著趋势限制因果结论；无趋势只给必要条件',()=>{
 const trending=Array.from({length:30},()=>0.02+rand()*0.01); // 事件前持续上行
 const r=preEventTrendCheck(trending);
 assert.equal(r.status,'ok');assert.equal(r.verdict,'pre-existing-trend');
 assert.ok(r.conclusionLimit.includes('无法排除'));
 const flat=Array.from({length:30},()=>rand()*0.01);
 const f=preEventTrendCheck(flat);
 assert.equal(f.verdict,'no-evidence-of-pre-trend');
 assert.ok(f.conclusionLimit.includes('必要条件'));
 // 匹配市场超额口径：个股涨但市场同涨 → 超额不显著
 const up=Array.from({length:30},()=>0.02+rand()*0.005);
 const market=Array.from({length:30},()=>0.02+rand()*0.005);
 const ex=preEventTrendCheck(up,{marketReturns:market});
 assert.ok(ex.excess&&Math.abs(ex.excess.t)<2,'matched-market excess is the honest yardstick');
 assert.equal(preEventTrendCheck([1,2]).reason,'invalid-series');
 assert.equal(preEventTrendCheck(up,{marketReturns:[0.01]}).reason,'invalid-market');
});
