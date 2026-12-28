'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const server=fs.readFileSync(require.resolve('../server.js'),'utf8');
test('state reports the trend learning model independently from pre-limit learning',()=>{
 const state=server.slice(server.indexOf('function buildDashboardState('));
 const fragment=state.slice(state.indexOf('      learnall: '),state.indexOf('      trendScan: '));
 for(const [n,expected] of [[43,43],[0,null],[undefined,null]]){
  const {learnall}=vm.runInNewContext('({'+fragment+'})',{LA_DB:n===undefined?null:{n,ver:4},zpDb:()=>({n:99})});
  assert.equal(learnall.n,expected);
 }
});
test('a failed or skipped attempt cannot inherit successful prior counters',()=>{
 for(const [name,key] of [['tsProgSet','_tsProg'],['zpProgSet','_zpProg']]){
  const i=server.indexOf('function '+name+'('),body=server.slice(i,server.indexOf('\n}',i)+2);
  const ctx=vm.createContext({[key]:{},taskSet(){},outN(){},outWhy(){}});
  vm.runInContext(body,ctx);
  ctx[name]({ok:true,scanned:520,total:0,n:90,ver:3});assert.equal(ctx[key].total,0);
  ctx[name]({ok:false,error:'no model'});
  for(const field of ['scanned','total','n','ver'])assert.equal(ctx[key][field],null,field);
 }
});
