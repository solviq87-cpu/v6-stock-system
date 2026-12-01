'use strict';
// Run each semantic mutation in an individual test process. No source files are edited.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../../..'),target=path.join(root,'V6_BO/src/core/dashboard-view.js');
const cases=[
 {id:'accept-status-icon',from:'sent:delivery.gatewayAccepted===true,',to:"sent:status.startsWith('✅'),",
  rejectedBy:'one original signal is bound to the same dispatch fact'},
 {id:'lose-conflicting-edition',from:'entry.ts,entry.status,entry.deliveryStatus,entry.title',to:'entry.ts,entry.status,entry.title',
  rejectedBy:'gateway timeout and acceptance for the same signal'},
 {id:'lose-unknown-at-summary',from:"sent:typeof pushLast.sent==='boolean'?pushLast.sent:null",to:'sent:pushLast.sent===true',
  rejectedBy:'one original signal is bound to the same dispatch fact'}
];
if(require.main!==module){
 const fault=cases.find(row=>row.id===process.env.FAYO_RECEIPT_MUTATION);
 if(!fault)throw Error('unknown mutation');
 const compile=Module._extensions['.js'];
 Module._extensions['.js']=function(module,file){
  if(file!==target)return compile(module,file);
  const source=fs.readFileSync(file,'utf8');
  if(source.split(fault.from).length!==2)throw Error('mutation must match exactly once');
  module._compile(source.replace(fault.from,fault.to),file);
 };
}else{
 const args=['--test','--test-reporter=tap','V6_BO/tests/function-integration-consistency.test.js'];
 const run=(extra,env)=>spawnSync(process.execPath,[...extra,...args],{cwd:root,env,encoding:'utf8',timeout:15000});
 const normal=run([],process.env);
 if(normal.status!==0)throw Error('unchanged tests failed: '+normal.stdout);
 const results=cases.map(fault=>{
  const test=run(['--require',__filename],{...process.env,FAYO_RECEIPT_MUTATION:fault.id});
  const failures=test.stdout.split('\n').filter(line=>line.startsWith('not ok'));
  return {id:fault.id,target:path.relative(root,target),childExit:test.status,killed:test.status===1&&failures.some(s=>s.includes(fault.rejectedBy)),failures};
 });
 console.log(JSON.stringify({normalExit:normal.status,results},null,2));if(results.some(row=>!row.killed))process.exitCode=1;
}
