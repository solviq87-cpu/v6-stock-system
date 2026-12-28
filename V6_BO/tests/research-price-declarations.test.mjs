import test from 'node:test';
import assert from 'node:assert/strict';
import Workspace from '../src/core/research-workspace.js';
import Replay from '../src/core/research-interaction-workbench.js';
import Store from '../src/core/research-workspace-store.js';
import Decision from '../src/core/research-workspace-decision.js';
import {fixture,at,event,dates} from './helpers/research-workspace-fixtures.js';
import {verifyArchiveView} from '../public/nova/research-card-archive.mjs';
import {verifyArchiveReceipt} from '../public/nova/review-card-facts.mjs';

const symbol='600000',query=new URLSearchParams({symbol}),cutoff=at(70),asOf=cutoff+3;
function stock(){
 const f=fixture();
 for(const b of f.stock.bars)Object.assign(b,{source:'tencent',provider:'tencent',priceBasis:'unadjusted'});
 return f;
}
function make(){
 const data={...Decision.buildWorkspaceDecision(stock()),codeVersion:Workspace.codeVersion()};
 const e=event(data,1,asOf-1),r={...data,id:e.hash,recordedAt:e.recordedAt};
 const view={schemaVersion:1,...Store.FLAGS,mode:'research-workspace',asOf,selectedRun:r,
  storageReview:{availability:'verified',asOf},runs:{total:1,rows:[{id:e.hash,symbol,tradeDate:r.tradeDate,provider:r.provider,
   recordedAt:e.recordedAt,readCompatibility:{numericalEvaluation:'available'}}]},
  dailyResearchNotice:{delivery:{status:'awaiting-original-admission',gatewayAccepted:false,receiverConfirmed:false}}};
 return {e,view};
}
const patches=[{firstKnownAt:cutoff+1},{revisedAt:cutoff+1},{capturedAt:cutoff+1},{status:'partial'},{partial:true},
 {feedStatus:'withdrawn'},{status:'invalid'},{status:'incomplete'},{feed:{quality:{status:'partial'}}},
 {sourceReceipt:{quality:{revoked:true}}},{sourceReceipt:{capturedAt:cutoff+1}},{frequency:'5m'},
 {exchange:'SZSE'},{quality:{market:'CHINEXT'}},{quality:{feedStatus:'revoked'}},{feed:{state:'expired'}}];
for(const owner of [true,false]){
 const target=v=>owner?v:v.bars.at(-1);
 test((owner?'parent revision':'daily price')+' keeps the decision cutoff distinct from a later journal write across all readers',()=>{
  const {e,view}=make(),compact=Workspace.archiveReceipt(view,symbol);
  Object.assign(target(view.selectedRun),{capturedAt:cutoff,revisedAt:cutoff,partial:false,sourceReceipt:{status:'available'}});
  assert.equal(verifyArchiveView(view,query),view);
  assert.equal(Workspace.archiveReceipt(view,symbol).lastBar.close,10.75);
  assert.equal(verifyArchiveReceipt({ok:true,result:compact},symbol).lastBar.close,10.75);
  for(const patch of patches){
   const f=stock(),data=structuredClone(e.data),v=structuredClone(view),r=structuredClone(compact);
   for(const root of [f.stock,data,v.selectedRun])Object.assign(target(root),patch);
   Object.assign(owner?r:r.lastBar,patch);
   const message=JSON.stringify(patch);
   assert.throws(()=>Decision.buildWorkspaceDecision(f),undefined,message);
   assert.throws(()=>Workspace.archiveReceipt(v,symbol),undefined,message);
   const changed=event(data,2,asOf);
   const {rows}=Replay.dailySeries([e,changed],changed,[dates[69],dates[70]],asOf);
   assert.equal(rows[1].close,null,message);
   if(!owner)assert.equal(rows[0].close.value,10.74);
   assert.throws(()=>verifyArchiveView(v,query),undefined,message);
   assert.throws(()=>verifyArchiveReceipt({ok:true,result:r},symbol),undefined,message);
  }
 });
}
