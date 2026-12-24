'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {scanCoverage,prescreenCandidates,reconcileScanCoverage,encodeScanStages}=require('../src/core/candidate-scan-coverage');
const {strategyIdentity}=require('../src/core/strategy-engine');
const {evaluateMultiStrategy}=require('../src/core/multi-strategy-engine');
const {freezeCandidateInputScope}=require('../src/core/live-candidate-bridge');
const {applyWatch,validateWatch}=require('../src/core/opportunity-watch');
const {captureProducerPublication,freezeProducerPublication,reviewProducerPublications}=require('../src/core/pick-producer-freeze');

test('funnel and stage archive share one denominator after listing and publication',()=>{
 const universe=[{code:'600001',price:10},{code:'600002',price:10},{code:'999999',price:10}];
 const stages=new Map();const coverage=scanCoverage({universe,prescreened:['600001'],scored:[{code:'600001'}]},stages);
 reconcileScanCoverage(coverage,stages,{listing:{listed:3,missing:['600003'],outside:['999999']},published:[{code:'600001'}]});
 const counts=encodeScanStages(stages,{day:'2026-12-14'}).counts;
 assert.equal(coverage.funnel.exclusions['not-prescreened'],counts['not-prescreened']);
 assert.equal(coverage.funnel.exclusions['outside-dated-listing'],1);
 assert.equal(coverage.funnel.exclusions['listed-without-source-row'],1);
 assert.equal(coverage.funnel.published,1);assert.equal(coverage.funnel.scored,1);
 assert.equal(coverage.funnel.scored+Object.values(coverage.funnel.exclusions).reduce((n,x)=>n+x,0),coverage.funnel.stageTotal);
 assert.equal(coverage.listedScored,1);assert.equal(coverage.listedWithoutPoolScore,2);
});

test('prescreen discloses first-fail exclusion reasons and does not alias universe rows',()=>{
 const rows=[
  {code:'600001',name:'甲',price:10,turnover:5,mainInflow:1,pct:1},
  {code:'300001',name:'乙',price:10,turnover:5,mainInflow:1,pct:1},
  {code:'600002',name:'ST丙',price:10,turnover:5,mainInflow:1,pct:1},
  {code:'600003',name:'丁',price:0,turnover:5,mainInflow:1,pct:1},
  {code:'600001',name:'甲二',price:10,turnover:5,mainInflow:1,pct:1}];
 const {all,set,exclusions}=prescreenCandidates(rows,{isJunkName:n=>n.startsWith('ST'),listedDaysAgo:()=>100,capTooSmall:()=>false});
 assert.equal(exclusions['duplicate-source-security'],2);
 assert.equal(exclusions['board-excluded'],1);
 assert.equal(exclusions['junk-name'],1);
 assert.equal(exclusions['price-unavailable'],1);
 assert.equal(exclusions.providedRows,5);assert.equal(exclusions.eligible,0);
 assert.equal(all.length,0);assert.equal(set.size,0);
 const clean=[{code:'600010',name:'戊',price:10,turnover:5,mainInflow:1,pct:1}];
 const pre=prescreenCandidates(clean,{isJunkName:()=>false,listedDaysAgo:()=>100,capTooSmall:()=>false});
 pre.set.get('600010').mainInflow=999;
 assert.equal(clean[0].mainInflow,1,'universe generation row must not be rewritten');
 assert.equal(pre.exclusions.eligible,1);assert.equal(pre.exclusions.rankingCut,0);
});

test('whitespace strategy id cannot cast a second ensemble vote',()=>{
 const mk=id=>({id,name:'A',family:'f',minScore:1,rules:[{field:'x',op:'>',value:0,weight:1}]});
 assert.equal(strategyIdentity(mk('alpha')),strategyIdentity(mk(' alpha ')));
 const multi=evaluateMultiStrategy({snapshot:{x:1},market:{},strategies:[mk('alpha'),mk(' alpha ')]});
 assert.equal(multi.aggregationStatus,'duplicate-strategy-identity-excluded');
 assert.equal(multi.topDrivers.length,0);
});

test('watch duplicate quote identity blocks even without caller precomputation',()=>{
 const now=Date.parse('2026-12-14T10:00:00+08:00');
 const w={...validateWatch({name:'t',scope:'stock',target:'600001',metric:'price',op:'>=',value:10,unit:'元',band:0,seconds:0,end:now+86400000,rearm:false},now),states:{},log:[],sequence:0};
 const q=(price,quoteAt)=>({code:'600001',price,quoteAt,receivedAt:quoteAt+100,quoteSource:'tencent',canNotify:true,priceBasis:'unadjusted'});
 applyWatch(w,[q(9,now-2000),q(11,now-1000)],{now,focus:new Set(),candidates:new Set(),duplicates:new Set(),full:true});
 assert.deepEqual(w.log,[]);assert.deepEqual(w.states,{});
});

test('candidate input scope discloses invalid and duplicate identities',()=>{
 const scope=freezeCandidateInputScope([{code:600001,symbol:'000001'},{code:'600001'},{code:'600001'}],{capturedAt:1000});
 assert.deepEqual(scope.coverage.dispositions.map(d=>d.reason),['invalid-security','provided-to-research','duplicate-candidate']);
 assert.equal(scope.coverage.invalid,1);assert.equal(scope.coverage.duplicate,1);
 assert.equal(scope.coverage.selected,3,'supplied rows are retained, only accounting is honest');
});

test('producer counts disclose current selected denominator beside signal versions',t=>{
 const day='2026-11-20',at=Date.parse(day+'T18:45:00+08:00');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'selection-loop-a-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const mk=price=>({code:'600001',name:'x',price,researchEvidence:{source:'em',tradeDate:day,receivedAt:at-3600000}});
 const pub=(rows,ts)=>captureProducerPublication({producer:'yier',sourceDay:day,rows,strategyVersion:'v1',completePublishedList:true},{capturedAt:ts});
 for(const p of [pub([mk(10)],at),pub([mk(11)],at+1000)])
  freezeProducerPublication(root,p,{now:p.capturedAt,authorize:()=>true});
 const counts=reviewProducerPublications({root,day,now:at+2000}).producerCounts.yier;
 assert.equal(counts.uniqueSignalVersions,2);assert.equal(counts.selected,2);
 assert.equal(counts.currentSelected,1);assert.equal(counts.superseded,1);
 assert.deepEqual(counts.windowCoverage,{total:10,verified:0,pendingClose:10,missingOriginal:0,unresolved:0});
 const due=reviewProducerPublications({root,day,now:Date.parse('2026-11-23T15:30:00+08:00')});
 assert.deepEqual(due.producerCounts.yier.windowCoverage,{total:10,verified:0,pendingClose:8,missingOriginal:2,unresolved:0});
});

test('base candidates use the original stock clock separately from historical selection',()=>{
 const baseAt=Date.parse('2026-12-18T10:15:00+08:00');
 const options={isJunkName:()=>false,listedDaysAgo:()=>100,capTooSmall:()=>false};
 const rows=[600000,600001,15001].map((age,i)=>({code:String(600000+i),name:'审核',price:10,pct:1,turnover:2,
  quoteSource:'tencent',priceBasis:'unadjusted',quoteAt:baseAt-age,receivedAt:baseAt}));
 const screen=prescreenCandidates(rows,{...options,baseAt});
 assert.equal(screen.exclusions['base-quote-unavailable'],1);
 assert.deepEqual(screen.all.map(x=>x.code),['600000','600002']);
 assert.equal(prescreenCandidates(rows,options).all.length,3);
});
