'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {auditPointInTime}=require('../src/core/research-causal-diagnostics');
const options={input:{value:1},cutoff:'2026-11-05',variants:[{name:'change',mutate:x=>({...x,value:2})}]};
test('synchronous causal diagnostics reject empty and asynchronous evaluator outputs',()=>{
 for(const evaluate of [()=>undefined,()=>null,()=>Promise.resolve(1),()=>Promise.reject(Error('isolated fixture'))])
  assert.equal(auditPointInTime({...options,evaluate}).status,'not-evaluated');
 assert.equal(auditPointInTime({...options,evaluate:x=>x.value}).status,'fail');
 assert.equal(auditPointInTime({...options,evaluate:()=>({same:1})}).status,'pass');
});
test('a shared mutable evaluator result must not rewrite the original baseline',()=>{
 const shared={value:null};
 assert.equal(auditPointInTime({...options,evaluate:x=>{shared.value=x.value;return shared;}}).status,'fail');
});
