import test from 'node:test';
import assert from 'node:assert/strict';
import {researchLayerDetails} from '../public/nova/evidence-workbench.mjs';
class El{
 constructor(tag){this.tagName=tag;this.children=[];this.attributes={};this.listeners={};}
 set textContent(value){this.text=value==null?'':String(value);this.children=[];}get textContent(){return (this.text||'')+this.children.map(c=>c.textContent).join('');}
 append(...children){this.children.push(...children.map(c=>c instanceof El?c:Object.assign(new El('#text'),{textContent:String(c)})));}
 setAttribute(k,v){this.attributes[k]=String(v);}addEventListener(k,v){this.listeners[k]=v;}
}
function dom(t){const previous={document:globalThis.document,Node:globalThis.Node};globalThis.Node=El;globalThis.document={createElement:t=>new El(t),createElementNS:(_,t)=>new El(t),createTextNode:v=>Object.assign(new El('#text'),{textContent:String(v)})};t.after(()=>Object.assign(globalThis,previous));}
const asOf=Date.parse('2026-12-03T10:00:00+08:00'),run={id:'a'.repeat(64),symbol:'600000'},base={schemaVersion:1,runId:run.id,symbol:run.symbol,asOf,decisionAt:asOf-1000,canTrade:false,canNotify:false};
function receipt(){return {researchLayers:{...base,protocol:'sealed-research-layers-v1',externalTruthCertified:false,
 facts:[{evidenceId:'b'.repeat(64),field:'explicit-zero',value:0,unit:null,knownAt:asOf-2000,sourceRef:'original-observation',source:'declared-fixture',origin:'observed-unverified'}],
 computations:[{conditionId:'zero-rule',ruleVersion:'original-v1',method:{id:'original-condition-scalar-compare',version:1,operator:'>='},inputs:[{value:0,unit:null,knownAt:asOf-2000,evidenceId:'b'.repeat(64),sourceRef:'original-observation'},{value:0,unit:null,knownAt:asOf-1000,sourceRef:'condition:zero-rule'}],output:{value:true,unit:'boolean'},consistentWithArchivedStatus:true,applicable:true}],
 inferences:[{origin:'optional-model',statement:null,assumptions:[],basedOn:[]}],unknowns:[],scope:{conditions:1,facts:1,computations:1,unknowns:0,truncated:false}},
 counterEvidence:{...base,protocol:'sealed-counter-evidence-v1',allRisksRuledOut:false,confidence:'not-certified',directions:['knownRisks','riskGate','sectorDecline','counterExamples'].map(id=>({id,expected:1,checked:0,found:0,status:'unknown',scope:'明确有限范围',observations:[],unknownReasons:['缺少原证据']}))}};}
test('I01/I05 native optional details preserve zero and unknown units, never label unseen directions risk-free',t=>{
 dom(t);const nodes=researchLayerDetails(receipt(),{run,asOf}),text=nodes.map(n=>n.textContent).join('');assert.equal(nodes.length,2);
 assert.match(text,/0 >= 0/);assert.match(text,/单位未知/);assert.match(text,/0 \/ 1/);assert.match(text,/不能解释为没有风险/);assert.match(text,/未取得已接受的模型推断/);assert.doesNotMatch(text,/undefined|\[object Object\]/);
});
test('I01 native details refuse future input arithmetic and mismatched sealed identity instead of rendering a numeric claim',t=>{
 dom(t);const r=receipt();r.researchLayers.facts[0].knownAt=asOf+1;r.researchLayers.computations[0].inputs[0].knownAt=asOf+1;
 const text=researchLayerDetails(r,{run,asOf}).map(n=>n.textContent).join('');assert.match(text,/计算的原输入、方法或时点无效/);assert.doesNotMatch(text,/explicit-zero|0 >= 0/);
 r.researchLayers.runId='c'.repeat(64);r.counterEvidence.runId='c'.repeat(64);assert.equal(researchLayerDetails(r,{run,asOf}).length,0);
 assert.equal(researchLayerDetails({}, {run,asOf}).length,0,'old clients/records do not need fabricated new fields');
});
test('I05 native details reject impossible denominator counts and I01 rejects tampered comparison output',t=>{
 dom(t);const r=receipt();r.counterEvidence.directions[0].checked=2;r.researchLayers.computations[0].output.value=false;
 const text=researchLayerDetails(r,{run,asOf}).map(n=>n.textContent).join('');assert.match(text,/范围计数无效，保持未知/);assert.match(text,/计算的原输入、方法或时点无效/);assert.doesNotMatch(text,/2 \/ 1|0 >= 0/);
});
