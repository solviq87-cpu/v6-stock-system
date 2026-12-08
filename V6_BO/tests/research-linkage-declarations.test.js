'use strict';
// Exercise original linkage -> explanation -> screen consumers with explicitly
// unusable source declarations, without fetching data or issuing notifications.
const test=require('node:test'),assert=require('node:assert/strict');
const {evaluateLinkage}=require('../src/strategy/market-sector-pattern-linkage');
const {evaluateMarketSectorResilience}=require('../src/strategy/market-sector-resilience');
const {candidateRationale}=require('../src/strategy/candidate-rationale');
const {screeningRecord}=require('../src/core/research-workspace-decision');
const day='2026-11-27',at=Date.parse(day+'T15:10:00+08:00'),observedAt=at-300000;
function fixture(){
 const stock={symbol:'600001',bars:[{date:'2026-11-26',close:10},{date:day,close:10.5}]};
 const context={market:{source:'market-source',tradeDate:day,observedAt,breadthScore:65,coverage:.92},
  sectors:{'600001':{source:'sector-source',tradeDate:day,observedAt,name:'设备',relativeStrengthScore:80}}};
 const item={symbol:'600001',name:'合成来源声明检查',score:70,tradable:true,blockedBySafety:false,
  quality:{usable:true,fresh:true,simulated:false,source:'eastmoney',timestamp:at},
  strategy:{pass:true,riskFilter:{pass:true,reasons:[]},topDrivers:[{strategy:'原趋势',score:80,hits:['均线上行']}],playbookAnalysis:{playbooks:[]}},
  patterns:{matched:[]},issuerEvidence:{strengthClues:[],riskClues:[],conflicts:[]}};
 return {stock,context,item};
}
function consume({stock,context,item}){
 item.linkageResearch=evaluateLinkage({symbol:item.symbol,bars:stock.bars,quality:item.quality,
  patterns:{positiveCount:1,riskCount:0},linkage:context,asOf:at});
 item.rationale=candidateRationale(item,{stock,asOf:at});
 const record=screeningRecord({items:[item],asOf:at},{asOf:at,provenance:'synthetic-linkage-declaration-audit'});
 return {link:item.linkageResearch,rationale:item.rationale,saved:record.rows[0].researchContext};
}
const rejectionCases=[
 {label:'status retraction',patch:{status:'retracted'}},
 {label:'status withdrawal',patch:{status:'withdrawn'}},
 {label:'status revoked',patch:{status:'revoked'}},
 {label:'case and whitespace status',patch:{status:' EXPIRED '}},
 {label:'evidence withdrawal',patch:{evidenceStatus:'withdrawn'}},
 {label:'revoked flag',patch:{revoked:true}},
 {label:'expired flag',patch:{expired:true}},
 {label:'string source retraction',patch:{retracted:'true'}},
 {label:'fixture declaration',patch:{fixture:true}},
 {label:'numeric simulated declaration',patch:{simulated:1}},
 {label:'unusable quality',patch:{quality:{usable:false}}},
 {label:'stale quality',patch:{quality:{fresh:false}}},
 {label:'simulation quality',patch:{quality:{simulated:true}}},
 {label:'unclosed source',patch:{closed:false}},
 {label:'unclosed alternate flag',patch:{isClosed:false}},
 {label:'source retraction clock',patch:{retractedAt:observedAt+1}},
 {label:'simulation mode',patch:{mode:'fixture'}},
 {label:'missing reason',patch:{missingReason:'原来源尚未取齐'}},
 {label:'missing reasons',patch:{missingReasons:['原来源尚未取齐']}}
];

test('valid linkage keeps its original evidence lane, strategy score and archive semantics',()=>{
 const x=fixture(),before=structuredClone(x),r=consume(x);
 assert.equal(r.link.positiveContextCount,2);assert.equal(r.rationale.reviewPriority.lane,'observed-watch');
 assert.equal(r.rationale.reviewPriority.originalScore,70);assert.equal(r.saved.status,'recorded');
 assert.deepEqual(x.stock,before.stock);assert.deepEqual(x.context,before.context);
 assert.equal(r.rationale.reviewPriority.canTrade,false);assert.equal(r.rationale.reviewPriority.canNotify,false);
});

test('unusable market declarations cannot become positive context or complete saved evidence',()=>{
 for(const {label,patch}of rejectionCases){
  const x=fixture();Object.assign(x.context.market,patch);const r=consume(x);
  assert.equal(r.link.marketStatus,'stale-or-invalid',label);assert.equal(r.link.positiveContextCount,1,label);
  assert.equal(r.rationale.market.status,'unknown',label);assert.equal(r.rationale.reviewPriority.lane,'evidence-review',label);
  assert.equal(r.saved.status,'partial',label);assert.equal(r.saved.reason,'EVIDENCE_DECLARED_UNUSABLE',label);
 }
});

test('unusable sector declarations use the same rejection and retention path',()=>{
 for(const {label,patch}of rejectionCases){
  const x=fixture();Object.assign(x.context.sectors['600001'],patch);const r=consume(x);
  assert.equal(r.link.sectorStatus,'stale-or-invalid',label);assert.equal(r.link.positiveContextCount,1,label);
  assert.equal(r.rationale.sector.status,'unknown',label);assert.equal(r.rationale.reviewPriority.lane,'evidence-review',label);
  const ref=r.saved.evidenceReferences.find(v=>v.kind==='sector');
  for(const [key,value]of Object.entries(patch))assert.deepEqual(ref[key],value,label+': '+key);
 }
});

test('explicit negative source statuses cannot be overwritten by a positive evidenceStatus',()=>{
 const x=fixture();Object.assign(x.context.market,{status:'retracted',evidenceStatus:'observed-unverified'});
 const r=consume(x),ref=r.saved.evidenceReferences.find(v=>v.kind==='market');
 assert.equal(ref.status,'retracted');assert.equal(ref.evidenceStatus,'observed-unverified');
 assert.equal(r.rationale.reviewPriority.lane,'evidence-review');assert.equal(r.saved.status,'partial');
});

test('late and original acquisition clocks survive linkage explanation and screening',()=>{
 const clocks={sourceTimestamp:observedAt-10,firstKnownAt:observedAt+10,knownAt:observedAt+20,
  availableAt:observedAt+30,receivedAt:observedAt+40,retrievedAt:observedAt+50,recordedAt:observedAt+60};
 const x=fixture();Object.assign(x.context.market,clocks);const r=consume(x);
 assert.equal(r.rationale.reviewPriority.lane,'observed-watch');
 for(const reference of [r.link.marketEvidence,r.rationale.evidenceReferences.find(v=>v.kind==='market'),r.saved.evidenceReferences.find(v=>v.kind==='market')])
  for(const [key,value]of Object.entries(clocks))assert.equal(reference[key],value,key);
 const late=fixture();late.context.market.receivedAt=at+1;const rejected=consume(late);
 assert.equal(rejected.link.marketStatus,'stale-or-invalid');assert.equal(rejected.saved.status,'partial');
 assert.equal(rejected.saved.evidenceReferences.find(v=>v.kind==='market').receivedAt,at+1);
});

test('index resilience cannot bypass source declaration rejection',()=>{
 for(const {label,patch}of rejectionCases){
  const x=fixture(),market=x.context.market,sector=x.context.sectors['600001'];market.breadthScore=18;
  market.indices=Object.fromEntries(['shanghai','shenzhen','chinext'].map(id=>[id,{source:market.source,tradeDate:day,observedAt,changePct:-3.5}]));
  sector.changePct=2.5;
  assert.equal(evaluateMarketSectorResilience({market,sector,tradeDate:day,asOf:at}).sectorRegime,'countertrend-observed',label);
  Object.assign(market.indices.shenzhen,patch);
  const r=evaluateMarketSectorResilience({market,sector,tradeDate:day,asOf:at});
  assert.equal(r.status,'unverified',label);assert.equal(r.sectorRegime,'unknown',label);assert.deepEqual(r.support,[],label);
 }
});

test('direct existing rationale input preserves a source rejection instead of erasing it',()=>{
 const x=fixture(),original=consume(x);x.item.linkageResearch.marketEvidence.status='withdrawn';
 const r=candidateRationale(x.item,{stock:x.stock,asOf:at});
 assert.equal(original.rationale.reviewPriority.lane,'observed-watch');
 assert.equal(r.reviewPriority.lane,'evidence-review');
 assert.equal(r.evidenceReferences.find(v=>v.kind==='market').status,'withdrawn');
});

test('L07 original linkage explanation and screen retain the classification interval and reject expiry',()=>{
 const x=fixture(),sector=x.context.sectors['600001'];
 Object.assign(sector,{members:['600001','600002'],effectiveFrom:observedAt-10,effectiveTo:at+1});
 const valid=consume(x);
 assert.equal(valid.rationale.sector.status,'imported-unverified');
 for(const ref of [valid.link.sectorEvidence,valid.rationale.evidenceReferences.find(v=>v.kind==='sector'),valid.saved.evidenceReferences.find(v=>v.kind==='sector')]){
  assert.equal(ref.effectiveFrom,observedAt-10);assert.equal(ref.effectiveTo,at+1);
 }
 // Re-reading a formerly positive projection cannot erase the explicit bound.
 x.item.linkageResearch.sectorEvidence.effectiveTo=at;
 x.item.rationale=candidateRationale(x.item,{stock:x.stock,asOf:at});
 assert.equal(x.item.rationale.sector.status,'unknown');
 assert.equal(x.item.rationale.reviewPriority.lane,'evidence-review');
 assert.ok(x.item.rationale.reviewPriority.missing.includes('板块成分生效区间待核对'));
 assert.ok(!x.item.rationale.reviewPriority.riskReasons.includes('板块成分生效区间待核对'));
 const bearish={...x.item,patterns:{matched:[{side:'bearish',status:'matched',label:'原独立风险'}]}};
 const risk=candidateRationale(bearish,{stock:x.stock,asOf:at});
 assert.equal(risk.reviewPriority.lane,'risk-review');
 assert.ok(risk.reviewPriority.missing.includes('板块成分生效区间待核对'));
 assert.ok(risk.reviewPriority.riskReasons.includes('看跌形态：原独立风险'));
 const veto={...x.item,blockedBySafety:true};
 assert.equal(candidateRationale(veto,{stock:x.stock,asOf:at}).reviewPriority.lane,'blocked');
 // Even a positive stale rationale cannot make the screen archive complete.
 x.item.rationale.sector.status='imported-unverified';
 const ref=x.item.rationale.evidenceReferences.find(v=>v.kind==='sector');
 ref.status='observed-unverified';
 const saved=screeningRecord({items:[x.item],asOf:at},{asOf:at,provenance:'synthetic-linkage-declaration-audit'}).rows[0].researchContext;
 assert.equal(saved.status,'partial');
 assert.equal(saved.sector.status,'unknown');assert.equal(saved.sector.relativeStrength,null);
 assert.equal(saved.evidenceReferences.find(v=>v.kind==='sector').effectiveTo,at);
 assert.equal(saved.evidenceReferences.find(v=>v.kind==='sector').status,'unknown');
});
