import test from 'node:test';
import assert from 'node:assert/strict';
import {readAutomatic} from '../public/nova/automatic-research.js';
import {readCardArchive,projectCardArchive} from '../public/nova/research-card-archive.mjs';
import {fixture,dates} from './helpers/research-workspace-fixtures.js';
import {compileObservation} from '../src/strategy/research36-observation.js';
import {buildWorkspaceDecision} from '../src/core/research-workspace-decision.js';
import Store from '../src/core/research-workspace-store.js';

const symbol='600000',provider='tencent',tradeDate=dates[70];
function make(options={}){
 const f=fixture();
 f.research36=compileObservation(f,{tradingDates:dates,...options}).result;
 return f;
}
function original(f=make()){
 return {symbol,provider,tradeDate,canTrade:false,asOf:f.asOf,stock:f.stock,
  observationHash:f.observation.observationHash,research36:f.research36};
}
function archive(f=make()){
 const run=buildWorkspaceDecision(f);
 return {schemaVersion:1,mode:'research-workspace',asOf:f.asOf+1,...Store.FLAGS,
  selectedRun:{...run,id:Store.digest(run),recordedAt:f.asOf+1}};
}
const ctxFor=result=>({role:'edit',canEdit:true,stock:symbol,api:async()=>({ok:true,result})});
const project=async view=>projectCardArchive(await readCardArchive(ctxFor(view),symbol),'rules36');
test('only the editor who made a read can reuse it, including cached and outstanding automatic research',async()=>{
 const same=new AbortController().signal,ctx={...ctxFor(original()),signal:same},other={...ctx,api:async()=>({ok:true,result:{...original(),second:true}})};
 assert.equal((await readAutomatic(ctx)).symbol,symbol);
 assert.equal((await readAutomatic(other)).second,true);
 ctx.canEdit=false;await assert.rejects(readAutomatic(ctx));
 for(const key of ['canEdit','role','signal','abort','version']){
  let done;const controller=new AbortController();
  const pending={...ctxFor(original()),signal:controller.signal,state:{},api:()=>new Promise(resolve=>done=resolve)};
  const job=readAutomatic(pending,symbol);
  if(key==='abort')controller.abort();
  else if(key==='version')pending.state.closeScan={snapshotId:'changed'};
  else pending[key]=key==='canEdit'?false:key==='role'?'view':new AbortController().signal;
  done({ok:true,result:original()});await assert.rejects(job,undefined,key);
 }
});
test('automatic research must not release another issuer’s rules or an unverified positive result',async()=>{
 const x=original();assert.equal((await readAutomatic(ctxFor(x))).research36.matched,1);
 await assert.rejects(readAutomatic({...ctxFor(x),api:async()=>({ok:false,result:x})}));
 for(const change of [x=>x.research36.code='000001',x=>x.research36.asOf++,x=>x.research36.matched++,
   x=>x.research36.pipeline.observationHash='e'.repeat(64),x=>x.research36.canTrade=true,
   x=>x.research36.revoked=true,x=>x.research36.feed={withdrawn:true},x=>x.research36.firstKnownAt=x.asOf+1,
   x=>x.research36.evaluations[0].quality={revoked:true},x=>x.research36.evaluations[0].feedStatus='partial',
   x=>x.research36.evaluations[1].id=x.research36.evaluations[0].id,
   x=>x.research36.evaluations.find(e=>e.status==='research_candidate').checks[0].evidence.availableAt=x.asOf+1]){
  const bad=structuredClone(x);change(bad);
  const result=await readAutomatic(ctxFor(bad));
  assert.equal(result.research36,null,String(change));assert.equal(result.stock.bars.at(-1).close,10.75);
 }
});
test('the sealed editor card restores actual checks without inventing a production pick or recalculating an old conclusion',async()=>{
 for(const config of [{},{ma_trend:{weight:0}}]){
  const f=make({config}),result=await project(archive(f));
  assert.equal(result.archiveMissing,undefined);assert.equal(result.result.matched,f.research36.matched);
  assert.equal(result.result.evaluations.length,36);assert.equal(result.result.canTrade,false);
  for(const [i,rule] of result.result.evaluations.entries()){
   const source=f.research36.evaluations[i];
   assert.equal(rule.status,source.status);assert.equal(rule.version,source.version);
   assert.equal(rule.checks.length,source.checks.length);
   for(const [j,c] of rule.checks.entries()){
    const old=source.checks[j];assert.equal(c.value,old.value);assert.equal(c.pass,old.pass);
    if(old.pass!==null)assert.deepEqual(c.evidence,old.evidence);
   }
  }
 }
 const partial=await project(archive(fixture()));
 assert.equal(partial.archiveMissing,true);assert.match(partial.result.status,/仅.*条件/);
 const none=fixture();delete none.research36;
 assert.match((await project(archive(none))).result.status,/未运行|缺少/);
});
test('a corrupt rule receipt never hides independent prices, or revives a prior match',async()=>{
 const view=archive();
 for(const change of [r=>r.research36.matched++,r=>r.research36.code='000001',r=>r.research36.configHash='b'.repeat(64),
  r=>r.research36.evaluations[0].version='2',r=>r.research36.receiptHash='b'.repeat(64),
  r=>r.conditions.find(c=>c.system==='research36').status='unknown',
  r=>r.evidence.find(e=>e.id===r.research36.evaluations[0].evidenceIds[0]).receivedAt++]){
  const copy=structuredClone(view);change(copy.selectedRun);
  const got=await readCardArchive(ctxFor(copy),symbol);
  assert.equal(projectCardArchive(got,'rules36').archiveMissing,true,String(change));
  assert.equal(projectCardArchive(got,'history').result.stock.bars.at(-1).close,10.75);
  assert.equal(got.selectedRun.research36,undefined);
 }
});
