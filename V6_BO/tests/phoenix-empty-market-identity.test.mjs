import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {matchedCloseMarket} from '../public/nova/close-scan-panel.mjs';

const html=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
const start=html.indexOf('C29:async function()'),end=html.indexOf('C39:function()',start);
assert.ok(start>0&&end>start);

function cards(stateRole,raw,watchRole='edit'){
 const calls=[];
 const routes=runInNewContext('({'+html.slice(start,end)+'})',{
  readSelection:()=>({stateRole,market:{raw}}),matchedCloseMarket,
  watchContext:{role:watchRole},CFG:{endpoints:{fastMoves:'fast',abnormalMove:'private'}},
  researchContext:async()=>({status:'error'}),envelope:(data,status,error)=>({data,status,error}),
  liveGet:async path=>{calls.push(path);return {status:'error'};}
 });
 return {routes,calls};
}

test('C29 authenticated editor without market evidence sees the missing close, not a role denial',async()=>{
 const {routes,calls}=cards('edit',undefined);
 assert.match((await routes.C29()).error.message,/没有可核对的收盘批次，未运行规则/);
 assert.deepEqual(calls,[]);
});
test('C29 never uses an old editor quote or cached watch identity as current edit authority',async()=>{
 for(const [role,raw] of [['view',undefined],['view',{sessionRole:'edit'}],[null,{sessionRole:'edit'}],['edit',{sessionRole:'view'}]]){
  const {routes,calls}=cards(role,raw);
  assert.match((await routes.C29()).error.message,/仅编辑身份可读/);
  assert.deepEqual(calls,[]);
 }
});
test('C38 checks both current authenticated role and watch permission before private details',async()=>{
 for(const [role,watchRole] of [['view','edit'],[null,'edit'],['edit','view'],['edit','edit']]){
  const {routes,calls}=cards(role,undefined,watchRole);
  await routes.C38();
  assert.deepEqual(calls,role==='edit'&&watchRole==='edit'?['fast','private?max=100']:['fast']);
 }
});
