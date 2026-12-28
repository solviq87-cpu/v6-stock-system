#!/usr/bin/env node
'use strict';
// #168 R16. Keep original family203 rule pairs and controlled route
// counterexamples separate. This invokes the actual server and page
// projectors, with no scanner, account, transport or signal generation.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),{pathToFileURL}=require('node:url');
const file=path.resolve('tests/radar-public-strategy-review.test.js'),src=fs.readFileSync(file,'utf8');
const end=src.indexOf("\ntest('");assert.ok(end>0);
const {row,hit,run,now,day}=Function('require',src.slice(0,end)+'\nreturn {row,hit,run,now,day}')(createRequire(file));
const {originalRuleFamily}=createRequire(file)('../src/core/radar-rule-execution');
const original=JSON.parse(fs.readFileSync('../docs/validation/fayo-1149-family203.json','utf8'));
async function main(){
 const {strategyReadout}=await import(pathToFileURL(path.resolve('public/nova/radar-receipt-view.mjs')));
 const pair=(second='native/涨停')=>row([hit('radar/limit-observation',{price:10}),hit(second,{price:10})]);
 const show=r=>strategyReadout(r,day,now).join('\n');
 function verifyHistory(){
  assert.equal(original.live,false);assert.equal(original.pushCalls,0);
  assert.equal(new Set(original.retained.map(x=>x.digest)).size,17);
  assert.equal(new Set(original.retained.map(x=>x.code)).size,9);
  for(const snapshot of original.retained){
   assert.equal(snapshot.rules.length,2);
   const [a,b]=snapshot.rules;
   for(const k of ['source','price','version','quoteAt'])assert.equal(a[k],b[k]);
   assert.ok(a.quoteAt<=snapshot.recordedAt&&snapshot.recordedAt<=original.cutoff);
   assert.equal(originalRuleFamily(a.id),'relay');
   assert.equal(originalRuleFamily(b.id),'relay');
  }
 }
 verifyHistory();
 const report={originalRulePairs:17,originalFamilies:1,controlled:true,dispatch:false,
  controls:0,projectionCases:0,denials:0,backend:[],frontend:[],altered:[]};
 const countBadge=message=>/[12] 类策略/.test(message);
 const corroborates=message=>/本次确认|同股同价共振：[2-9] 条原规则/.test(message);
 for(const [name,n] of [['native/涨停',1],['native/连板',1],['radar/flow-trend',2],['radar/prior-high',2]]){
  for(const reverse of [false,true]){
   const r=pair(name);
   if(reverse)r.sourceConclusions[0].strategyEvidence.reverse();
   const p=r.publicStrategyReview=run(r);
   assert.equal(p.familyReview.distinctFamilies,n);
   assert.equal(p.independentEvidenceCount,null);assert.equal(p.rankingModified,false);assert.equal(p.canTrade,false);
   const good=show(r);
   assert.ok(good.includes(n+' 类策略')&&good.includes('本次确认'));
   assert.equal(good.includes('同一类策略，不构成多策略共振'),n===1);
   report.controls++;
   // The original public evidence and two rules stay fixed. A stale
   // aggregate must not override their independently recoverable families.
   const bad=structuredClone(r);
   bad.publicStrategyReview.familyReview.distinctFamilies=3-n;
   const displayed=show(bad);
   report.projectionCases++;
   if(displayed.includes((3-n)+' 类策略'))report.altered.push([name,reverse]);
  }
 }
 for(const layer of ['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality']){
  for(const [k,v] of Object.entries({withdrawn:true,revoked:true,firstKnownAt:now+1,publishedAt:now+1,receivedAt:now+1})){
   const r=pair('radar/flow-trend'),prior=run(r);
   let ptr=r.sourceConclusions[0].strategyEvidence[1];
   for(const field of layer?layer.split('.'):[])ptr=ptr[field]??={};
   ptr[k]=v;
   const result=run(r),test=[layer||'root',k].join('.');
   report.denials++;
   if(result?.priority==='confirmed-observation'&&result.currentAlignedRuleCount>1||
     result?.familyReview?.scope==='current-source-time-aligned'&&result.familyReview.ruleCount>1)report.backend.push(test);
   // Cached confirmation cannot override a denial on the still attached source.
   const displayed=show({...r,publicStrategyReview:prior});
   if(countBadge(displayed)&&corroborates(displayed))report.frontend.push(test);
  }
 }
 console.log(JSON.stringify(report));
 assert.deepEqual(report.backend,[]);assert.deepEqual(report.frontend,[]);assert.deepEqual(report.altered,[]);
}
main().catch(e=>{console.error(e.name,e.message?.slice(0,86),e.stack?.split('\n').slice(1,3));process.exitCode=1;});
