'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),{spawnSync}=require('node:child_process');
// Exercise the actual production bootstrap prefix, before any network, storage or
// application startup. This intentionally does not certify supervisor recovery.
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
const end=source.indexOf("const http = require('http');");
assert.ok(end>0,'production bootstrap marker missing');
const prefix=source.slice(0,end);
function run(body){return spawnSync(process.execPath,['--unhandled-rejections=warn','-e',prefix+'\n'+body],{encoding:'utf8',timeout:5000});}
for(const [kind,fault] of [
 ['uncaughtException',"setImmediate(()=>{throw Error('private-fixture-value')});"],
 ['unhandledRejection',"Promise.reject(Error('private-fixture-value'));"],
 ['unhandledRejection',"Promise.reject('private-fixture-value');"]
]){
 test('global '+kind+' exits before any later business callback: '+fault.slice(0,30),()=>{
  const r=run(fault+"\nsetTimeout(()=>{console.log('LATER_BUSINESS_CALLBACK');process.exit(0)},100);");
  assert.ifError(r.error);assert.equal(r.status,1);assert.equal(r.signal,null);
  assert.match(r.stderr,new RegExp('fatal-runtime.*'+kind));
  assert.doesNotMatch(r.stderr,/private-fixture-value/);
  assert.doesNotMatch(r.stdout,/LATER_BUSINESS_CALLBACK/);
 });
}
test('locally handled ordinary faults do not terminate the process',()=>{
 const r=run("try{throw Error('expected')}catch{};Promise.reject(Error('expected')).catch(()=>{});setTimeout(()=>console.log('HANDLED_OK'),20);");
 assert.ifError(r.error);assert.equal(r.status,0);assert.match(r.stdout,/HANDLED_OK/);
});
