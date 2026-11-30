'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/core/research-workspace-decision'),A=require('../src/core/research-workspace-analytics');
const {fixture,native,event,at,dates}=require('./helpers/research-workspace-fixtures');
const executionClocks=['statusKnownAt','corporateActionKnownAt','limitKnownAt'];
function analysis(index,mutate,preregistered=false){
 const input=fixture({index});if(mutate)mutate(input.stock.bars);
 const data=D.buildWorkspaceDecision(input,native(index));
 if(preregistered)data.evaluationProtocol=A.buildEvaluationProtocol(data,{recordedAt:at(index)});
 return event(data,index);
}
function observation(events,horizon=1){
 return A.scorecards(events,{asOf:at(140)}).attempts.find(row=>row.runId===events[0].hash&&row.system==='python'&&row.horizon===horizon);
}
const malformed=[['zero',0],['negative',-1],['null',null],['missing',undefined],['fractional',.5],['string','1']];
function change(bar,key,value){if(value===undefined)delete bar[key];else bar[key]=value;}

test('actual decision and scorecard consumers preserve valid pre-open and exactly-at-open execution evidence',()=>{
 for(const preregistered of [false,true])for(const hour of ['09:00','09:30']){
  const first=analysis(70,null,preregistered),last=analysis(140,bars=>{
   for(const i of [71,72])for(const key of executionClocks)bars.find(b=>b.date===dates[i])[key]=at(i,hour);
  },preregistered);
  const row=observation([first,last]);
  assert.equal(row.status,'paper-estimate',JSON.stringify({preregistered,hour}));
  assert.equal(row.netReturnPct,-.3162);assert.equal(row.preregistered,preregistered);
 }
});

for(const key of executionClocks)for(const index of [71,72])test(`invalid ${key} cannot certify ${index===71?'entry':'exit'} execution`,()=>{
 for(const [label,value] of [...malformed,['after-open',at(index,'09:30')+1],['after-outcome-receipt',at(140)+1]]){
  const first=analysis(70),last=analysis(140,bars=>change(bars.find(b=>b.date===dates[index]),key,value));
  const row=observation([first,last]),detail=JSON.stringify({key,index,label,value});
  assert.equal(row.status,'unverified-execution',detail);assert.equal(row.netReturnPct,null,detail);
 }
});

test('every intermediate session needs valid positive corporate-action knowledge time',()=>{
 for(const [label,value] of [...malformed,['after-open',at(73,'09:30')+1]]){
  const first=analysis(70),last=analysis(140,bars=>change(bars.find(b=>b.date===dates[73]),'corporateActionKnownAt',value));
  const short=observation([first,last]),long=observation([first,last],5);
  assert.equal(short.status,'paper-estimate','unaffected one-session observation stays usable');
  assert.equal(long.status,'unverified-execution',label);assert.equal(long.netReturnPct,null,label);
 }
});

for(const key of executionClocks)test(`new invalid ${key} stays visible without falling back to an older favorable receipt`,()=>{
 const first=analysis(70),valid=analysis(100),last=analysis(140,bars=>{bars.find(b=>b.date===dates[71])[key]=0;});
 assert.equal(observation([first,valid]).status,'paper-estimate');
 const row=observation([first,valid,last]);
 assert.equal(row.status,'unverified-execution');assert.equal(row.netReturnPct,null);
 assert.equal(row.entryOutcomeRunId,last.hash);
});
