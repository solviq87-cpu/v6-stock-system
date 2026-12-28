import test from 'node:test';
import assert from 'node:assert/strict';
import {observation} from './helpers/competition-receipts.cjs';
import {scorecards} from '../src/core/research-workspace-analytics.js';
import {workspaceStatisticalRows,strategyCompetition,diagnosticInputsFromEvents,researchSignalDays} from '../src/core/evolution-research-statistics.js';
import {competitionPanel} from '../public/nova/evolution-view.js';
import {at,event,native} from './helpers/research-workspace-fixtures.js';
import {digest} from '../src/core/research-workspace-store.js';

// Same source and dates under the existing paper evaluation contract.
// Isolated inputs exercise validation only, not market performance.
const scope={asOf:at(140),horizon:5};
const original=[event(observation(70)),event(observation(140),2)];
const rows=events=>workspaceStatisticalRows(events,scope);
const comparison=events=>strategyCompetition(rows(events),scope);
test('C20 first receipt and all holding days reject late or withdrawn prices',()=>{
 assert.equal(comparison(original).commonSamples,1);
 for(const where of ['signal','source','entry','window','exit']){
  const index=where==='signal'?70:140;
  for(const patch of [{firstKnownAt:at(index)+1},{revisedAt:at(index)+1},{capturedAt:at(index)+1},
   {revoked:true},{complete:false},{quality:{withdrawn:true}},{feed:{status:'partial'}}]){
   const events=structuredClone(original),target=where==='signal'?events[0].data:events[1].data;
   const bar={entry:71,window:74,exit:76}[where];
   Object.assign(bar?target.bars[bar]:target,patch);
   const first=scorecards(events,scope).attempts.find(x=>x.runId===events[0].hash&&x.system==='fourteen'&&x.horizon===5);
   assert.notEqual(first.status,'paper-estimate',where+JSON.stringify(patch));assert.equal(first.netReturnPct,null);
   const c=comparison(events);assert.equal(c.commonSamples,0);assert.equal(c.denominator.reconciled,true);
  }
 }
 const late=structuredClone(original);late[1].data.bars[76].capturedAt=at(140);
 assert.equal(comparison(late).commonSamples,1);
});
test('C20 original system receipt and direct cohort rows cannot overrule a conflicting member with another copy',()=>{
 const valid=rows(original).filter(r=>r.horizon===5);
 assert.equal(valid.length,4);
 const late=at(70)+1;
 for(const patch of [{firstKnownAt:late},{revisedAt:late},{capturedAt:late},{revoked:true},{partial:true},
  {quality:{retracted:true}},{sourceReceipt:{availableAt:late}},{feed:{quality:{invalidated:true}}}]){
  const events=structuredClone(original);Object.assign(events[0].data.systems[2],patch);
  const c=comparison(events);
  assert.equal(c.commonSamples,0,JSON.stringify(patch));assert.equal(c.denominator.reconciled,true);
  const other=scorecards(events,scope).attempts.find(x=>x.runId===events[0].hash&&x.system==='fourteen'&&x.horizon===5);
  assert.equal(other.status,'paper-estimate');
  const conflicting=structuredClone(valid);Object.assign(conflicting[2],patch);
  for(const input of [conflicting,valid.concat(conflicting[2])]){
   const rejected=strategyCompetition(input,scope);assert.equal(rejected.commonSamples,0);
   assert.equal(rejected.denominator.reconciled,true);
  }
 }
 const revised=valid.map(row=>({...row,recordedAt:row.recordedAt+1,firstKnownAt:row.signalAt}));
 assert.equal(strategyCompetition(revised,scope).commonSamples,1);
 for(const patch of [{withdrawn:true},{firstKnownAt:late},{quality:{revoked:true}}]){
  const bad=valid.map(r=>{const {evidenceHash,...body}=r.regimeEvidence;Object.assign(body,patch);
   return {...r,regimeEvidence:{...body,evidenceHash:digest(body)}};});
  assert.equal(strategyCompetition(bad,scope).commonSamples,0);
 }
});
function installDom(t){
 class Element{
  constructor(){this.children=[];this.attributes={};}
  setAttribute(key,value){this.attributes[key]=value;}
  addEventListener(){}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  get textContent(){return this.children.map(x=>x.textContent).join('');}
 }
 const old={Node:globalThis.Node,document:globalThis.document};
 globalThis.Node=Element;
 globalThis.document={createElement:()=>new Element(),createTextNode:textContent=>({textContent})};
 t.after(()=>Object.assign(globalThis,old));
}
test('C20 the viewer checks actual strategy, common and exposure counts even if a receipt claims reconciliation',t=>{
 installDom(t);
 const originalReport=comparison(original),text=c=>competitionPanel(c,scope).textContent;
 assert.match(text(originalReport),/十四条.*fourteen-v1/);
 for(const change of [
   c=>c.commonSamples++,c=>c.denominator.commonCandidates++,c=>c.denominator.candidateMemberRows++,
   (c,g)=>g.systems.pop(),(c,g)=>g.systems.push(g.systems[1]),(c,g)=>g.versions.fourteen='different-version',
   (c,g)=>g.regimeEvidence.knownAtRange.reverse().fill(scope.asOf+1,0,1),(c,g)=>g.regimeEvidence.frozenSamples++,
   (c,g,s)=>s.riskExposure.exposurePct=0,(c,g,s)=>s.passed++,(c,g,s)=>s.statisticalUncertainty.commonSamples++
 ]){
  const report=structuredClone(originalReport),g=report.groups[0];
  change(report,g,g.systems[0]);assert.equal(report.denominator.reconciled,true);
  const shown=text(report);
  assert.match(shown,/暂不能判断适用范围/,String(change));
  assert.doesNotMatch(shown,/fourteen-v1|different-version|100.00%|专业指标/);
 }
});

test('C20 revoked and late signal quotes cannot add trial days or backfill the first native diagnostics',()=>{
 const history={provider:'tencent',stocks:[{symbol:'600000',bars:original[0].data.bars}]};
 const first=structuredClone(original[0]),d=first.data,key=d.symbol+'/'+d.tradeDate;
 const {gptEvidence,pythonEvidence}=native();
 d.nativeInputs={gpt:{...gptEvidence,source:'provider:observed-factors'},
  python:{...pythonEvidence,provenance:'python-runtime:provider-native-bridge'}};
 const later=event(d,3,d.asOf+1),read=e=>diagnosticInputsFromEvents([e,later],history,scope);
 assert.ok(read(first).snapshots[key].gptSnapshot);
 assert.ok(read(first).pythonEvidence[key]);
 assert.deepEqual(researchSignalDays([first],scope),[d.tradeDate]);
 for(const where of ['parent','signal']){
  for(const patch of [{firstKnownAt:d.asOf+1},{withdrawn:true},{quality:{complete:false}},{sourceReceipt:{revisedAt:d.asOf+1}}]){
   const bad=structuredClone(first);
   Object.assign(where==='parent'?bad.data:bad.data.bars.at(-1),patch);
   assert.deepEqual(researchSignalDays([bad],scope),[],where+JSON.stringify(patch));
   assert.equal(read(bad).nativeEvidenceCount,0);
  }
 }
 const duplicate=structuredClone(first);
 duplicate.data.bars.push({...d.bars.at(-1)});
 assert.deepEqual(researchSignalDays([duplicate],scope),[]);
 assert.equal(read(duplicate).nativeEvidenceCount,0);
 for(const section of ['gpt','scores','market','python','round']){
  const gpt=['gpt','scores','market'].includes(section);
  for(const patch of [{capturedAt:d.asOf+1},{firstKnownAt:d.asOf+1},{withdrawn:true},{quality:{invalidated:true}},{feedStatus:'revoked'}]){
   const bad=structuredClone(first),input=bad.data.nativeInputs;
   Object.assign(({gpt:input.gpt,scores:input.gpt.scores,market:input.gpt.market,python:input.python,round:input.python.rounds[1]})[section],patch);
   const result=read(bad);
   assert.equal(Boolean(result.snapshots[key]?.gptSnapshot),!gpt,section+JSON.stringify(patch));
   assert.equal(Boolean(result.pythonEvidence[key]),gpt);
   const c=comparison([bad,original[1]]);
   assert.equal(c.commonSamples,0);assert.equal(c.denominator.reconciled,true);
  }
 }
});

test('C20 FN011 STR08 bind the original trade date and decision clocks at each system receipt',()=>{
 const run=original[0].data;
 for(const patch of [{date:original[1].data.tradeDate},{tradeDate:original[1].data.tradeDate},
  {decisionAt:run.asOf+1},{asOf:run.asOf+1},{decisionAt:'invalid'},{status:'unknown'}]){
  for(const layer of ['self','sourceReceipt','feed','quality']){
   const events=structuredClone(original),s=events[0].data.systems[0];
   Object.assign(s,layer==='self'?patch:{[layer]:patch});
   const attempts=scorecards(events,scope).attempts.filter(x=>x.runId===events[0].hash&&x.horizon===5);
   const own=attempts.find(x=>x.system==='fourteen');
   assert.equal(own.status,'unknown',layer+JSON.stringify(patch));assert.equal(own.netReturnPct,null);
   assert.equal(attempts.find(x=>x.system==='gpt').status,'paper-estimate');
   const c=comparison(events);assert.equal(c.commonSamples,0);assert.equal(c.denominator.reconciled,true);
  }
  const direct=rows(original).filter(x=>x.horizon===5);
  Object.assign(direct[0],{sourceReceipt:patch});
  assert.equal(strategyCompetition(direct,scope).commonSamples,0);
 }
 const valid=structuredClone(original);
 Object.assign(valid[0].data.systems[0],{date:run.tradeDate,asOf:run.asOf,decisionAt:run.asOf,
  sourceReceipt:{tradeDate:run.tradeDate,asOf:run.asOf-1}});
 assert.equal(comparison(valid).commonSamples,1);
});
test('C20 FN011 STR08 contradictory members in a single receipt never win by position or later correction',()=>{
 for(const patch of [{verdict:'fail'},{revoked:true},{sourceReceipt:{withdrawn:true}},{firstKnownAt:at(70)+1}]){
  for(const order of ['before','after']){
   const first=structuredClone(original[0].data);
   const duplicate={...first.systems[0],...patch};
   if(order==='before')first.systems.unshift(duplicate);else first.systems.push(duplicate);
   const bad=event(first),late=event(original[0].data,3,at(70)+1);
   for(const events of [[bad,original[1]],[late,original[1],bad]]){
    const scores=scorecards(events,scope);
    const affected=scores.attempts.filter(x=>x.symbol===first.symbol&&x.signalDate===first.tradeDate&&x.system==='fourteen');
    assert.equal(affected.length,4);
    assert.ok(affected.every(a=>a.status==='unknown'&&a.netReturnPct===null&&a.runId===bad.hash),JSON.stringify(patch)+order);
    const disputed=rows(events).filter(x=>x.system==='fourteen'&&x.signalDate===first.tradeDate&&x.horizon===5);
    assert.equal(disputed.length,1);assert.equal(disputed[0].identityConflict,true);
    assert.equal(disputed[0].status,'unknown');assert.equal(disputed[0].netReturnPct,null);
    assert.equal(comparison(events).commonSamples,0);
   }
   const revised=event(first,4,at(70)+2),positive=[revised,...original];
   assert.equal(comparison(positive).commonSamples,1);
   assert.equal(scorecards(positive,scope).attempts.filter(x=>x.horizon===5&&x.system==='fourteen'&&x.status==='paper-estimate').length,1);
  }
 }
 const same=structuredClone(original);
 same[0].data.systems.push(structuredClone(same[0].data.systems[0]));
 assert.equal(comparison(same).commonSamples,1);
});
