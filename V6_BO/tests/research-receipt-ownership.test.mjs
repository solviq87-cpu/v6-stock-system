import test from 'node:test';
import assert from 'node:assert/strict';
import {readCardArchive,verifyArchiveView,projectCardArchive} from '../public/nova/research-card-archive.mjs';
import {verifyArchiveReceipt} from '../public/nova/review-card-facts.mjs';
import {createResearchReplay} from '../public/nova/evidence-workbench.mjs';
import Workspace from '../src/core/research-workspace.js';
import Replay from '../src/core/research-interaction-workbench.js';
import Store from '../src/core/research-workspace-store.js';
import Decision from '../src/core/research-workspace-decision.js';
import {fixture,dates,at,event} from './helpers/research-workspace-fixtures.js';

const symbol='600000',date=dates[70],asOf=at(70)+2,query=new URLSearchParams({symbol});
function archive(){
 const f=fixture();
 for(const b of f.stock.bars)Object.assign(b,{provider:'tencent',source:'tencent',priceBasis:'unadjusted'});
 const data=Decision.buildWorkspaceDecision(f),e=event(data,1,asOf-1);
 const r={...data,id:e.hash,recordedAt:e.recordedAt,codeVersion:Workspace.codeVersion()};
 return {...Store.FLAGS,schemaVersion:1,mode:'research-workspace',asOf,selectedRun:r,storageReview:{availability:'verified',asOf},
  runs:{total:1,offset:0,rows:[{id:r.id,symbol,tradeDate:r.tradeDate,provider:r.provider,recordedAt:r.recordedAt,readCompatibility:{numericalEvaluation:'available'}}]},
  dailyResearchNotice:{delivery:{status:'awaiting-original-admission',gatewayAccepted:false,receiverConfirmed:false}}};
}
test('the workspace reader checks the selected version, receipt order, catalog page and empty scope',()=>{
 const view=archive();assert.equal(verifyArchiveView(view,query),view);
 for(const change of [x=>x.asOf=Date.now()+86400000,x=>x.selectedRun.asOf=asOf,
   x=>x.runs.rows[0].symbol='000001',x=>x.runs.rows[0].id='d'.repeat(64),x=>x.runs.rows[0].provider='eastmoney',
   x=>x.storageReview.asOf++,x=>x.selectedRun=null,x=>x.selectedRun.canTrade=true,x=>x.selectedRun.bars.at(-1).symbol='000001']){
  const copy=structuredClone(view);change(copy);assert.throws(()=>verifyArchiveView(copy,query));
 }
 // A pinned report can belong to a different catalog page.
 const pinned=structuredClone(view);pinned.runs.total=2;pinned.runs.rows[0].id='b'.repeat(64);
 assert.equal(verifyArchiveView(pinned,new URLSearchParams({symbol,runId:view.selectedRun.id})),pinned);
 const empty={...view,selectedRun:null,runs:{total:0,rows:[]}};
 assert.equal(verifyArchiveView(empty,query),empty);
 const daily={...empty,screening:{runId:'a'.repeat(64),inputTotal:0},
  dailyConclusion:{sourceScreenId:'a'.repeat(64),sourceScreenAsOf:asOf+1}};
 assert.equal(projectCardArchive(daily,'decision').archiveMissing,true);
 daily.dailyConclusion.sourceScreenAsOf=asOf;
 assert.equal(projectCardArchive(daily,'decision').result.asOf,asOf);
});
test('the compact archive accepts the original receipt and rejects a price for another source, security or cutoff',()=>{
 const raw={ok:true,result:Workspace.archiveReceipt(archive(),symbol)};
 assert.equal(verifyArchiveReceipt(raw,symbol).lastBar.close,10.75);
 for(const patch of [{symbol:'000001'},{source:'eastmoney'},{closed:'false'},{quality:{revoked:true}},
  {availableAt:asOf},{knownAt:at(70,'14:50')},{adjustment:'qfq'},{firstKnownAt:asOf}]){
  const copy=structuredClone(raw);Object.assign(copy.result.lastBar,patch);
  assert.throws(()=>verifyArchiveReceipt(copy,symbol),undefined,JSON.stringify(patch));
 }
});
test('the shared archive reader does not release a pending receipt after editor revocation or navigation',async()=>{
 const result=archive();
 for(const key of ['canEdit','role','signal']){
  let finish,calls=0;const controller=new AbortController();
  const ctx={role:'edit',canEdit:true,signal:controller.signal,api:async()=>{calls++;return new Promise(resolve=>{finish=resolve;});}};
  const p=readCardArchive(ctx,symbol);
  if(key==='signal')controller.abort();else ctx[key]=key==='role'?'view':false;
  finish({ok:true,result});await assert.rejects(p);
  await assert.rejects(readCardArchive(ctx,symbol));assert.equal(calls,1);
 }
});

// A minimal local DOM invokes the real UI handlers. The payloads are built by
// the original daily series projection before altering one field for each case.
class El{
 constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.dataset={};this.events={};this.value='';this.label='';}
 set textContent(v){this.children=[];this.label=String(v??'');}
 get textContent(){return this.label+this.children.map(c=>c.textContent).join('');}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.label='';this.children=nodes;}
 setAttribute(k,v){this.attrs[k]=String(v);}
 addEventListener(name,handler){this.events[name]=handler;}
}
function install(t){
 const prior={Node:globalThis.Node,document:globalThis.document};
 globalThis.Node=El;globalThis.document={createElement:tag=>new El(tag),createElementNS:(_,tag)=>new El(tag),
  createTextNode:value=>Object.assign(new El('#text'),{textContent:value})};
 t.after(()=>Object.assign(globalThis,prior));
}
const find=(root,label)=>[root,...root.children.flatMap(child=>find(child,label))].filter(x=>x.tag==='button'&&x.textContent===label);
function replay(){
 const e=event(Decision.buildWorkspaceDecision(fixture()));
 const series=Replay.dailySeries([e],e,[dates[69],date],asOf);
 const detail={title:'本地版本记录',subject:symbol,associated:true,securities:[symbol],receivedAt:asOf-3};
 return {ok:true,result:{...Store.FLAGS,accountMutated:false,...series,protocol:'fayo-evidence-replay-v1',
  scope:'historical-readonly',symbol,asOf,runId:e.hash,window:14,from:'2026-03-27',to:date,calendarAtCutoff:{day:date,status:'unknown'},
  markers:[{...Store.FLAGS,accountMutated:false,kind:'news',ref:'synthetic-news',at:asOf-4,knownAt:asOf-1,source:'isolated',detail}]}};
}
test('replay rejects cross-stock, non-daily, late and wrong-mode receipts without retaining an older read',async t=>{
 install(t);let payload=replay();
 const ctx={role:'edit',canEdit:true,api:async url=>{
  const q=new URL(url,'http://localhost').searchParams;
  assert.equal(q.get('mode'),'replay');assert.equal(q.get('symbol'),symbol);assert.equal(Number(q.get('asOf')),asOf);
  return payload;
 }};
 const view=createResearchReplay(ctx,{symbol,asOf}),load=find(view,'读取联动回放')[0];
 await load.events.click();assert.match(view.textContent,/逐日数值/);
 for(const alter of [r=>r.rows.at(-1).close.identity.code='000001',r=>r.rows.at(-1).stock.identity.provider='eastmoney',
   r=>r.rows.at(-1).close.identity.priceBasis='qfq',r=>r.rows.at(-1).stock.identity.frequency='5m',
   r=>r.mode='templates',r=>r.runId='invalid',r=>r.markers[0].detail.subject='000001',
   r=>r.markers[0].detail.issuerBodyReview={symbol:'000001',eventHash:r.markers[0].ref,knownAt:r.markers[0].knownAt},
   r=>{r.rows.at(-1).close.source=r.rows.at(-1).close.identity.provider='eastmoney';},
   r=>r.selectedBoard={code:'BK9999',name:'另一个板块'},
   r=>Object.assign(r.markers[0].detail,{timeBasis:'source-declared',revisedAt:asOf-5,originalPublishedAt:asOf-6}),
   r=>Object.assign(r.markers[0].detail,{timeBasis:'archive-receipt',eligibleForResearchSupport:true}),
   r=>Object.assign(r.calendarAtCutoff,{status:'session',observedAt:new Date(asOf+1).toISOString(),sha256:'e'.repeat(64)}),
   r=>r.markers[0].detail.receivedAt=asOf+1,r=>r.markers[0].knownAt=r.markers[0].at=at(0),
   r=>r.calendarAtCutoff.day=dates[69],r=>r.rows.at(-1).close.knownAt=at(70,'11:00'),
   r=>r.rows[0].date='2026-03-32']){
  payload=replay();alter(payload.result);await load.events.click();
  assert.match(view.textContent,/回放未就绪/);assert.doesNotMatch(view.textContent,/逐日数值|10\.75/);
 }
 payload={...replay(),ok:'false'};await load.events.click();assert.match(view.textContent,/回放未就绪/);
 payload=replay();const d=payload.result.markers[0].detail;
 Object.assign(d,{associated:false,subject:null,securities:['000001'],eligibleForResearchSupport:false});
 Object.assign(payload.result.calendarAtCutoff,{status:'session',observedAt:date+'T15:00:00+08:00',exchange:'SSE',sha256:'e'.repeat(64)});
 await load.events.click();assert.match(view.textContent,/逐日数值/);
 assert.match(view.textContent,/SSE 交易日/);
 await find(view,date+' 证据')[0].events.click();assert.match(view.textContent,/本地版本记录/);
});
test('the replay drops responses after editor revocation and clears rendered prices when access changes',async t=>{
 install(t);
 for(const pending of [true,false]){
  let finish,onState;
  const ctx={role:'edit',canEdit:true,onState:f=>onState=f,api:()=>new Promise(resolve=>finish=resolve)};
  const view=createResearchReplay(ctx,{symbol,asOf}),load=find(view,'读取联动回放')[0];
  const read=load.events.click();
  if(!pending){finish(replay());await read;assert.match(view.textContent,/逐日数值/);}
  ctx.canEdit=false;onState?.();
  if(pending){finish(replay());await read;}
  assert.doesNotMatch(view.textContent,/逐日数值|10\.75/);assert.equal(load.disabled,true);
 }
});
test('an empty historical read differs from timeout, and a denial clears the previous private sector and cutoff',async t=>{
 install(t);
 let reply=replay();
 Object.assign(reply.result,{boards:[{code:'BK0001',name:'归档测试板块'}],selectedBoard:{code:'BK0001'}});
 const memory={},ctx={role:'edit',canEdit:true,api:async()=>{if(reply instanceof Error)throw reply;return reply;}};
 const view=createResearchReplay(ctx,{symbol,asOf,memory}),load=find(view,'读取联动回放')[0];
 await load.events.click();assert.match(view.textContent,/归档测试板块/);
 reply=Object.assign(Error('延迟'),{body:{code:'WORKSPACE_TIMEOUT'}});
 await load.events.click();assert.match(view.textContent,/读取超时，尚不能判断有无证据/);
 assert.doesNotMatch(view.textContent,/尚无研究版本|10\.75/);
 reply=Object.assign(Error('已撤权'),{status:403});
 await load.events.click();assert.equal(memory.replayContext,undefined);assert.equal(load.disabled,true);
 assert.doesNotMatch(view.textContent,/归档测试板块|10\.75/);
 reply=replay();Object.assign(reply.result,{runId:null,rows:[],markers:[],missing:['没有已封存的未复权个股历史']});
 const empty=createResearchReplay(ctx,{symbol,asOf});await find(empty,'读取联动回放')[0].events.click();
 assert.match(empty.textContent,/尚无研究版本/);assert.match(empty.textContent,/没有已封存/);assert.doesNotMatch(empty.textContent,/超时/);
});
