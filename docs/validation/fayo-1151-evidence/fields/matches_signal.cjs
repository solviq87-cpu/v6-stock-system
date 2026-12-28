'use strict';
// #168 SYS42. Replay only the private production-signal journal in an empty test directory.
// These fixtures do not invoke transport. Preserve permitted historical observations.
// A negative original quote may be unavailable or labelled explicitly as invalid.
// Restrictions on trade or notification alone must not erase an observation.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const {createProductionSignalEvidence,reviewProductionSignalEvidence}=req('./src/core/signal-evidence-chain');
const J=req('./src/core/production-signal-journal');
const {readStrategyMatches}=req('./src/core/strategy-match-history');
const day='2026-11-30', t=Date.parse(day+'T10:15:00+08:00');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-matches-signal-'));
try{
 const signalRoot=path.join(tmp,'journal'),workspaceRoot=path.join(tmp,'workspace'),dailyRoot=path.join(tmp,'daily');
 function fixture(index,quotePatch={},other={}){
  const code=String(600000+index);
  return createProductionSignalEvidence({code,type:'大单快速流入',triggerAt:t,strategyVersion:'rules-v1',
   recordKind:'trigger',quote:{price:10,pct:1,quoteAt:t-1000,receivedAt:t-3,quoteSource:'eastmoney',quoteFreshness:'fresh',...quotePatch},
   conditions:[{id:'flow',label:'资金增量',value:5e7,threshold:3e6,operator:'>',source:'rule-v1',updatedAt:t-3}],
   risk:{text:'观察风险',invalidWhen:'资金转弱'},...other});
 }
 const allowed=[['original',{}],['notification-disabled',{canNotify:false}],
  ['trading-disabled',{canTrade:false}],['tradability-disabled',{tradable:false}]];
 const invalid=[
  ...['retracted','withdrawn','revoked','invalidated','superseded','stale','expired','conflict',
    'quoteSourceConflict','sourceConflict','simulated','synthetic'].map(key=>[key,{[key]:true}]),
  ['quality-conflict',{evidenceStatus:'conflict'}],['future-quote',{quoteAt:t+1}],
  ['received-late',{receivedAt:t+1}],['received-before-quote',{receivedAt:t-2000}],
  ['too-old',{quoteAt:t-15001}],['no-price',{price:0}]
 ];
 const variants=[...allowed,...invalid];
 const originals=variants.map(([,patch],i)=>fixture(i,patch));
 for(const e of originals){
  assert.equal(reviewProductionSignalEvidence(e).integrity,true);
  J.appendEvidence(signalRoot,e,{clock:()=>t+1});
 }
 const read=()=>readStrategyMatches({signalRoot,workspaceRoot,dailyRoot,tradeDate:day,now:Date.now(),limit:100});
 const first=read(), second=read();
 assert.equal(first.snapshotId,second.snapshotId);
 const source=first.sources.find(s=>s.source==='signals');
 const hits=[],missed=[];
 for(const [i,e] of originals.entries()){
  const name=variants[i][0];
  const row=first.items.find(r=>r.code===e.code);
  const signal=row?.signals[0];
  if(signal){
   assert.equal(signal.sourceId,e.signalId);
   assert.equal(signal.at,e.triggerAt);
   assert.equal(signal.conditions[0].id,'flow');
   assert.equal(signal.conditions[0].value,5e7);
  }
  if(i<allowed.length){
   if(!signal)missed.push(name);
  }else if(signal){
   // Keep an explicit provenance warning if the original event itself is
   // retained. A bare missing-evidence caption cannot override “fresh”.
   if(signal.quality==='fresh'||!signal.incomplete||
      !/冲突|撤|失效|过期|模拟|不可|拒绝|异常|不可信|无效|禁止|滞后|时序|不合|失真|invalid|unavailable/.test(
       String(signal.state)+' '+String(signal.quality)))hits.push(name);
  }
  const original=J.readEvidence(signalRoot,{date:day,code:e.code,id:e.signalId});
  assert.equal(original.records[0].evidence.signalId,e.signalId);
 }
 console.log(JSON.stringify({controlled:true,dispatch:false,controls:allowed.length,denials:invalid.length,
   sourceStatus:source.status,gaps:source.gaps,missed,hits}));
 if(hits.length||missed.length)process.exitCode=1;
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
