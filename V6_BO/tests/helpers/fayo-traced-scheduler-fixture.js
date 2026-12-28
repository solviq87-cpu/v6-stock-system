'use strict';
// Exercise the production scheduler registration and real trace wrapper in VM
// fixtures; only the native timer is replaced with a controllable callback.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {createScheduledTrace}=require('../../src/core/runtime-trace');
function install(ctx,source,id,intervalMs){
 const declaration=source.match(/^(?:function tracedInterval\(name,fn,ms\)\{return setInterval\(_scheduleTrace\.wrap\(name,fn,ms\),ms\);\}|function tracedInterval\(name,fn,ms,schedule=setInterval\)\{return schedule\(_scheduleTrace\.wrap\(name,fn,ms\),ms\);\})$/m);
 assert.ok(declaration,'production tracedInterval declaration must exist');
 const trace=createScheduledTrace();
 assert.equal(trace.expect([{id,intervalMs,maxRunMs:900000}]),true);
 ctx._scheduleTrace=trace;
 vm.runInContext(declaration[0],ctx);
 return ()=>{
  const report=trace.report();
  assert.notEqual(report.status,'invalid-evidence');
  assert.equal(report.tasks.length,1);
  assert.equal(report.tasks[0].id,id);
  assert.notEqual(report.tasks[0].registeredAt,null,'production timer must pass through trace registration');
 };
}
module.exports={install};
