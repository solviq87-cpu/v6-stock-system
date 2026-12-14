'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildSelfCheck}=require('../diag_snapshot');
test('diag 自检任一分节失败或数据源缺失时 ok=false，不恒绿',()=>{
 assert.equal(buildSelfCheck(null).ok,false);
 assert.equal(buildSelfCheck({backoffStats:()=>{throw Error('x')},dayGuardStats:()=>({})}).ok,false);
 assert.equal(buildSelfCheck({backoffStats:()=>({}),dayGuardStats:()=>{throw Error('y')}}).ok,false);
 assert.equal(buildSelfCheck({backoffStats:()=>({}),dayGuardStats:()=>({})}).ok,true);
});
