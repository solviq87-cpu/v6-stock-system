import test from 'node:test';
import assert from 'node:assert/strict';
import D from '../src/core/deep-research-evidence.js';
import {projectRelationshipLogic} from '../public/nova/deep-research.js';
const t0=Date.parse('2026-11-02T10:00:00+08:00'),t1=t0+86400000,t2=t1+86400000;
const proof=(id,at=t0)=>({id,revision:1,source:'declared-business-document',evidenceId:id,publishedAt:at,firstKnownAt:at,recordedAt:at});
const relation=(id,from,to)=>({...proof(id),from,to,relation:'供货',relationClass:'business',bodyScope:'declared-body',validFrom:t0,validUntil:null});
const account={accountId:'pool',source:'v6-authoritative-ledger',sourceAt:t2,equity:10000,positions:[{symbol:'600000',shares:100,quote:{price:10,quoteAt:t2,receivedAt:t2,quoteSource:'declared-quotes',canTrade:true}}]};
function input(){return {relations:[relation('issuer-middle','issuer','middle'),relation('middle-stock','middle','600000'),{...relation('concept','issuer','600001'),relationClass:'concept'}],events:[{...proof('original-event'),symbol:'600000',eventType:'contract',title:'原文合同线索',entityIds:['issuer']}],account};}
test('A31 actual relationship producer reaches visible directional projection with evidence for every hop and no inferred causal price',()=>{
 const original=input(),report=D.buildDeepResearchEvidence(original,{asOf:t2}),view=projectRelationshipLogic(report.modules[69],{asOf:report.asOf});
 assert.equal(view.status,'available');assert.equal(view.rows.length,3);assert.equal(view.paths.length,1);assert.deepEqual(view.paths[0].nodes,['issuer','middle','600000']);assert.equal(view.paths[0].edges.length,2);assert.equal(view.paths[0].impactDirection,null);assert.equal(view.paths[0].holdingAtEventCertified,false);assert.equal(view.rows.find(r=>r.id==='concept').relationClass,'concept');
});
test('A31 withdrawn current relation is absent while original event cutoff retains its original two-hop proof',()=>{
 const raw=input(),old=raw.relations[1];raw.relations.push({...old,revision:2,publishedAt:t1,firstKnownAt:t1,recordedAt:t1,retracted:true});
 const current=projectRelationshipLogic(D.buildRelationshipGraph(raw,{asOf:t2}),{asOf:t2});assert.equal(current.rows.some(r=>r.id===old.id),false);assert.equal(current.paths.length,1);assert.equal(current.paths[0].edges[1].evidence.revision,1);
 const prior=projectRelationshipLogic(D.buildRelationshipGraph(raw,{asOf:t0}),{asOf:t0});assert.equal(prior.rows.some(r=>r.id===old.id),true);
});
test('A31 sparse account, unknown module, duplicate relation and inconsistent path cannot display a complete propagation claim',()=>{
 const raw=input();raw.account={...account,positions:Array(1)};assert.equal(projectRelationshipLogic(D.buildRelationshipGraph(raw,{asOf:t2}),{asOf:t2}).paths.length,0);
 assert.equal(projectRelationshipLogic({}, {asOf:t2}).status,'unavailable');
 const report=D.buildRelationshipGraph(input(),{asOf:t2}),bad=structuredClone(report);bad.rows.push(bad.rows.find(r=>r.id==='issuer-middle'));bad.directedExposure.rows[0].paths[0].edges[0].to='unbound-node';
 const p=projectRelationshipLogic(bad,{asOf:t2});assert.equal(p.rows.some(r=>r.id==='issuer-middle'),false);assert.equal(p.paths.length,0);assert.ok(p.rejected>=3);
});
test('A31 bounded path display retains the count of original paths omitted before projection',()=>{
 const graph=D.buildRelationshipGraph(input(),{asOf:t2});graph.directedExposure.rows=Array.from({length:101},()=>structuredClone(graph.directedExposure.rows[0]));
 const p=projectRelationshipLogic(graph,{asOf:t2});assert.equal(p.originalPaths,101);assert.equal(p.reviewedPaths,100);assert.equal(p.paths.length,100);assert.equal(p.omitted,1);
});
