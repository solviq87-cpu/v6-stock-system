#!/usr/bin/env node
'use strict';
// #168 STATE01 / SYS06 / C03. Confirm a source-side risk veto remains a
// veto after scoring. Reuse the isolated paper account from follow_signal.
// Review raw and projected rows independently; do not copy account objects.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const runner=path.resolve(process.cwd(),'../docs/validation/fayo-1151-evidence/fields/follow_signal.cjs');
const fixture=fs.readFileSync(runner,'utf8'),start=fixture.indexOf("'use strict';"),end=fixture.indexOf('\n const controls=');
assert.ok(start>0&&end>start);
const getCheck=Function('require','return (async()=>{'+fixture.slice(start,end).replace('(async()=>{','return (async()=>{')+
 '\n return {probe,wire,now,req}; })(); })()');
(async()=>{
 const {probe,wire,now,req}=await getCheck(require);
 const {candidateCurrent}=req('./src/core/candidate-entry-receipt');
 const adverse={};
 for(const k of ['canOpen','currentSourceConfirmed'])adverse[k]={[k]:false};
 for(const k of ['riskBlocked','riskWarning','isST','blacklisted','blocked','suspended','halt','excluded','bad',
   'buyHeld','heldRecord','quoteScreeningVeto'])adverse[k]={[k]:true};
 Object.assign(adverse,{tradeStatus:{tradeStatus:'suspended'},halted:{tradeStatus:'halted'},cap:{cap:'空仓'},
  decisionReview:{decisionReview:{action:'sell'}},holding:{heldRecord:{active:true}},foreign:{symbol:'600001'}});
 const positive=[{}, {canOpen:true,blocked:false,currentSourceConfirmed:true}, {riskWarning:false,bad:false,decisionReview:{action:'hold'}},
  {quoteAt:now-18000,heldRecord:null,tradeStatus:'active'}];
 const hits={visible:[],bought:[],both:[]};
 for(const patch of positive){
  assert.equal(candidateCurrent(wire(patch),now),true);
  const r=await probe(patch);assert.equal(r.display,1);assert.equal(r.count,1);
 }
 for(const [label,patch] of Object.entries(adverse)){
  assert.equal(candidateCurrent(wire(patch),now),false,label);
  const r=await probe(patch);
  if(r.display)hits.visible.push(label);
  if(r.count)hits.bought.push(label);
  if(r.count&&r.prescreen)hits.both.push(label);
 }
 const counts=Object.fromEntries(Object.entries(hits).map(([k,v])=>[k,v.length]));
 console.log(JSON.stringify({isolated:true,positive:positive.length,negative:Object.keys(adverse).length,counts,hits}));
 if(counts.bought||counts.visible)process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;});
