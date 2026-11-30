'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const repo=path.resolve(__dirname,'../../../../../..'),app=path.join(repo,'V6_BO');
const {evaluateLinkage}=require(path.join(app,'src/strategy/market-sector-pattern-linkage'));
const {candidateRationale}=require(path.join(app,'src/strategy/candidate-rationale'));
const {screeningRecord}=require(path.join(app,'src/core/research-workspace-decision'));
const {contextVisible,contextReference}=require(path.join(app,'src/strategy/research-context-evidence'));
const day='2026-11-27',at=Date.parse(day+'T15:10:00+08:00'),observedAt=at-300000;
const patches=[{sourceConflict:'是'},{quality:{simulated:'1'}},{quality:' UNAVAILABLE '},{invalidatedAt:0},{superseded:'1'},{sourceTimestamp:observedAt+1},{knownAt:observedAt-1},{retrievedAt:at,recordedAt:at-1},{availableAt:'not-a-time'}];
const results=[];
for(const patch of [{},...patches]){
 const market={source:'market-source',tradeDate:day,observedAt,breadthScore:65,coverage:.92,...patch},sector={source:'sector-source',tradeDate:day,observedAt,name:'设备',relativeStrengthScore:80};
 const before=JSON.stringify(market),stock={symbol:'600001',bars:[{date:'2026-11-26',close:10},{date:day,close:10.5}]};
 const item={symbol:'600001',score:70,tradable:true,blockedBySafety:false,quality:{usable:true,fresh:true,simulated:false,source:'eastmoney',timestamp:at},strategy:{pass:true,riskFilter:{pass:true,reasons:[]},topDrivers:[{strategy:'trend',score:80,hits:['up']}],playbookAnalysis:{playbooks:[]}},patterns:{matched:[]},issuerEvidence:{strengthClues:[],riskClues:[],conflicts:[]}};
 item.linkageResearch=evaluateLinkage({symbol:item.symbol,bars:stock.bars,quality:item.quality,patterns:{positiveCount:1,riskCount:0},linkage:{market,sectors:{'600001':sector}},asOf:at});
 item.rationale=candidateRationale(item,{stock,asOf:at});
 const saved=screeningRecord({items:[item],asOf:at},{asOf:at,provenance:'isolated-independent-declaration-review'}).rows[0].researchContext;
 const positive=Object.keys(patch).length===0;
 assert.equal(contextVisible(market,at),positive);assert.equal(item.linkageResearch.positiveContextCount,positive?2:1);assert.equal(item.rationale.reviewPriority.lane,positive?'observed-watch':'evidence-review');assert.equal(saved.status,positive?'recorded':'partial');assert.equal(JSON.stringify(market),before);
 results.push({patch,lane:item.rationale.reviewPriority.lane,savedStatus:saved.status});
}
const original={source:'source',tradeDate:day,observedAt,quality:{usable:false},missingReasons:['x']},ref=contextReference(original,'observed-unverified');ref.quality.usable=true;ref.missingReasons.push('y');assert.deepEqual(original.quality,{usable:false});assert.deepEqual(original.missingReasons,['x']);
console.log(JSON.stringify({checks:results.length+1,pass:results.length+1,results,projectionCloneIndependent:true},null,2));
