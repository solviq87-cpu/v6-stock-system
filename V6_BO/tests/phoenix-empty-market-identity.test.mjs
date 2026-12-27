import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {matchedCloseMarket} from '../public/nova/close-scan-panel.mjs';

const html=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
const start=html.indexOf('C29:async function()'),end=html.indexOf('C39:function()',start);
assert.ok(start>0&&end>start);

function cards(stateRole,raw,watchRole='edit',onRead=()=>{}){
 const calls=[];
 const routes=runInNewContext('({'+html.slice(start,end)+'})',{
  readSelection:()=>({stateRole,market:{raw}}),matchedCloseMarket,
  watchContext:{role:watchRole},CFG:{endpoints:{fastMoves:'fast',abnormalMove:'private'}},
  researchContext:async()=>({status:'error'}),envelope:(data,status,error)=>({data,status,error}),
  liveGet:async path=>{calls.push(path);onRead(path);return {status:'error'};}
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
  assert.match((await routes.C29()).error.message,/仅所有者身份可读/);
  assert.deepEqual(calls,[]);
 }
});
test('C38 checks the owner and watch permission before any market or private read',async()=>{
 for(const [role,watchRole,raw] of [['view','edit'],[null,'edit'],['edit','view'],['edit','edit',{sessionRole:'view'}],['edit','edit',{sessionRole:'edit'}],['edit','edit']]){
  const {routes,calls}=cards(role,raw,watchRole);
  const result=await routes.C38();
  const admitted=role==='edit'&&watchRole==='edit'&&(!raw||raw.sessionRole==='edit');
  assert.deepEqual(calls,admitted?['fast','private?max=100']:[]);
  if(!admitted)assert.equal(result.error.code,'READ_ONLY');
 }
});
test('C38 stops if the current session changes while the day or receipts are loading',async()=>{
 for(const stage of ['day','receipts']){
  const raw={sessionRole:'edit'};
  const {routes,calls}=cards('edit',raw,'edit',()=>queueMicrotask(()=>{raw.sessionRole=null;}));
  const pending=routes.C38();
  if(stage==='day')raw.sessionRole=null;
  const result=await pending;
  assert.equal(result.error.code,'READ_ONLY');
  assert.deepEqual(calls,stage==='day'?[]:['fast','private?max=100']);
 }
});

const renderer=html.slice(html.indexOf('card: function(cardId){'),html.indexOf('\n  };\n  API.ledger.riskEvidence'));
function invokeCard(id, selection) {
 const calls=[];
 const record=async()=>{calls.push(id);return {status:'error',error:{code:'SERVER_PROBE'}}};
 const api=runInNewContext('({'+renderer+'})',{
  CFG:{mode:'live'},readSelection:()=>selection,envelope:(data,status,error)=>({data,status,error}),
  API:{system:{cache:record,models:record,releases:record},research:{assistant:record}}
 });
 return api.card(id).then(result=>({calls,code:result.error.code}));
}
test('viewer, stale role or missing authority cannot start private card requests',async()=>{
 for(const id of ['C31','C32','C35','C39']){
  for(const selection of [
   {stateRole:'view',identity:{trusted:true}},
   {stateRole:'edit',market:{raw:{sessionRole:'view'}}},
   {stateRole:null,market:{raw:{sessionRole:'edit'}}},
   {stateRole:'edit',identity:{role:'只读身份'}},
  ])assert.deepEqual(await invokeCard(id,selection),{calls:[],code:'READ_ONLY'},id);
 }
});
test('an authenticated editor without quotes can still query capacity, model, releases and assistant',async()=>{
 for(const id of ['C31','C32','C35','C39'])
  assert.deepEqual(await invokeCard(id,{stateRole:'edit',identity:{trusted:true}}),{calls:[id],code:'SERVER_PROBE'},id);
});
