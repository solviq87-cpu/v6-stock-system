'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../src/core/research-workspace-store'),E=require('../src/core/evolution-workflow');
const at=Date.parse('2026-11-03T16:30:00+08:00'),expiry=Date.parse('2026-11-04T09:30:00+08:00');
function screen(sequence,status='selected',patch={}){
 const asOf=at+sequence-1,context={schemaVersion:1,status:'recorded',sourceAsOf:asOf,signalId:'source-signal-1',strategyVersion:'strategy-v1',rationaleVersion:'rationale-v2',
  expiresAt:expiry,validUntil:null,horizon:{sessions:1},holdingPeriod:null,conditions:{satisfied:[],waiting:[],invalidation:['原条件失效']},
  evidenceReferences:[{kind:'feed',source:'eastmoney',observedAt:asOf,availableAt:asOf,knownAt:asOf,recordedAt:asOf}],...patch};
 const event={kind:'screen',sequence,recordedAt:asOf,data:{asOf,codeVersion:{fingerprint:S.digest('code-v1')},rows:[{symbol:'600001',name:'研究样本',rank:1,status,score:0,reasons:status==='unknown'?[{reason:'来源缺失'}]:[],researchContext:context}]}};
 return {...event,hash:S.digest(event)};
}
test('original signal, strategy and evidence remain attached to old screen-row IDs through invalidation and outcome views',()=>{
 const events=[screen(1),screen(2,'unknown')],before=JSON.stringify(events),view=E.candidateLifecycle(events,{asOf:at+2});
 assert.equal(view.rows.length,2);assert.deepEqual(view.rows.map(r=>r.state),['selected','invalidated']);
 assert.equal(view.rows[0].id,S.digest([events[0].hash,'600001']));assert.equal(view.rows[1].previousId,view.rows[0].id);
 for(const row of view.rows){assert.equal(row.signalId,'source-signal-1');assert.equal(row.strategyVersion,'strategy-v1');assert.equal(row.sourceAsOf,row.at);
  assert.equal(row.researchContext.evidenceReferences[0].source,'eastmoney');assert.equal(row.outcomes.length,2);
  for(const result of row.outcomes){assert.equal(result.signalId,row.signalId);assert.equal(result.screenRunId,row.sourceId);assert.equal(result.candidateId,row.id);assert.equal(result.netReturnPct,null);}
 }
 assert.equal(JSON.stringify(events),before);assert.equal(view.canTrade,false);assert.equal(view.canNotify,false);
 const past=E.candidateLifecycle(events,{asOf:at});assert.equal(past.rows.length,1);assert.equal(past.rows[0].state,'selected');
});
test('explicit expiry is a read-only state, with original decision, screen ID and all historical outcomes retained',()=>{
 const events=[screen(1)],before=JSON.stringify(events),old=E.candidateLifecycle(events,{asOf:expiry-1}),expired=E.candidateLifecycle(events,{asOf:expiry});
 assert.equal(old.current[0].lifecycle.status,'within-explicit-window');assert.equal(expired.current[0].lifecycle.status,'expired');
 assert.equal(expired.current[0].lifecycle.expiredAt,expiry);assert.equal(expired.current[0].lifecycle.originalState,'selected');
 assert.equal(expired.current[0].rawStatus,'selected');assert.equal(expired.current[0].state,'selected');assert.equal(expired.current[0].id,old.current[0].id);
 assert.equal(expired.validity.expired,1);assert.equal(expired.summary.selected,1);assert.equal(expired.rows.length,1);assert.equal(JSON.stringify(events),before);
});
test('no explicit boundary, future context or unavailable rationale cannot be assigned a guessed expiry',()=>{
 for(const patch of [{expiresAt:null},{expiresAt:'2026-11-04'},{expiresAt:'2026-02-30T09:30:00+08:00'},{sourceAsOf:expiry+1},{status:'unknown'},{status:'approved-live'}]){
  const view=E.candidateLifecycle([screen(1,'selected',patch)],{asOf:expiry});
  assert.equal(view.current[0].lifecycle.status,'unknown');assert.equal(view.validity.expired,0);assert.equal(view.validity.unknown,1);
 }
 const view=E.candidateLifecycle([screen(1,'selected',{expiresAt:null,validUntil:'2026-11-04T09:30:00+08:00'})],{asOf:expiry});
 assert.equal(view.current[0].lifecycle.status,'expired');assert.equal(view.current[0].validUntil,'2026-11-04T09:30:00+08:00');
});
