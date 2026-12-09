'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const file=path.resolve(__dirname,'../../scripts/audit/szse-calendar-once.cjs'),source=fs.readFileSync(file,'utf8');
function run({main,args,used=false}){
 const module={exports:{}},logs=[],effects=[];
 const denied=new Proxy({}, {get(){throw Error('unexpected IO');}});
 const requireMock=name=>{
  if(name==='node:fs')return used?{openSync(){effects.push('budget-check');throw Object.assign(Error('used'),{code:'EEXIST'});}}:denied;
  if(name==='node:path')return path;
  if(name==='node:crypto'||name==='node:child_process')return denied;
  if(used&&name.endsWith('/research-workspace-store'))return {privateRoot:value=>value};
  if(used&&name.endsWith('/market-request-governor'))return {createMarketRequestGovernor(){throw Error('budget must stop before governor dispatch');}};
  throw Error('unexpected module load');
 };
 requireMock.main=main?module:{};
 const processView={argv:['node',file,...args],exitCode:0};
 vm.runInNewContext(source,{require:requireMock,module,process:processView,console:{log:value=>logs.push(JSON.parse(value))},Date,performance},{filename:file,timeout:1000});
 return {logs,effects,exitCode:processView.exitCode};
}
test('importing the audit module cannot start a request even with live-looking process arguments',()=>{
 const r=run({main:false,args:['--live']});assert.deepEqual(r.logs,[]);assert.deepEqual(r.effects,[]);assert.equal(r.exitCode,0);
});
test('audit CLI without its exact live flag performs no filesystem or external action',()=>{
 for(const args of [[],['--other'],['--live','--other']]){const r=run({main:true,args});assert.equal(r.exitCode,2);assert.equal(r.logs[0].attempts,0);assert.deepEqual(r.effects,[]);}
});
test('a consumed one-shot budget rejects a repeated live invocation before dispatch',()=>{
 const r=run({main:true,args:['--live'],used:true});assert.equal(r.logs[0].status,'ONE_SHOT_BUDGET_ALREADY_USED');assert.equal(r.logs[0].attempts,0);assert.deepEqual(r.effects,['budget-check']);assert.equal(r.logs[0].productionEnabled,false);assert.equal(r.logs[0].dataEntitlementVerified,false);
});
