'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {classifyMarket}=require('../src/core/market-regime');
const {evaluateMultiStrategy}=require('../src/core/multi-strategy-engine');
const {buildStrategyReport}=require('../src/core/strategy-report');
const {evaluateLinkage}=require('../src/strategy/market-sector-pattern-linkage');
const {evaluateMarketSectorResilience}=require('../src/strategy/market-sector-resilience');
const {candidateRationale}=require('../src/strategy/candidate-rationale');
const {annotateScanReport}=require('../src/strategy/scan-with-rationale');
const {contextVisible}=require('../src/strategy/research-context-evidence');
const {historicalExplanations}=require('../src/core/research-explanation-projection');
const day='2026-11-27',at=Date.parse(day+'T15:10:00+08:00'),observedAt=at-300000;
const stock=symbol=>({symbol,bars:[{date:'2026-11-26',close:10},{date:day,close:10.5}]});
function input(symbol='600001',score=70){return {symbol,name:symbol,score,tradable:true,blockedBySafety:false,
 quality:{usable:true,fresh:true,simulated:false,source:'eastmoney',timestamp:at},
 strategy:{pass:true,riskFilter:{pass:true,reasons:[]},topDrivers:[{strategy:'原趋势',score:80,hits:['均线上行']}],playbookAnalysis:{playbooks:[]}},
 patterns:{matched:[]},issuerEvidence:{strengthClues:[],riskClues:[],conflicts:[]},
 linkageResearch:{marketStatus:'observed-unverified',marketBreadth:65,marketSource:'market-source',sectorStatus:'observed-unverified',sectorStrength:80,sectorSource:'sector-source',sector:'设备',risks:[]}};}
function context(){return {market:{source:'market-source',tradeDate:day,observedAt,breadthScore:65,coverage:.92},
 sectors:{'600001':{source:'sector-source',tradeDate:day,observedAt,name:'设备',relativeStrengthScore:80}}};}
const link=x=>evaluateLinkage({symbol:'600001',bars:stock('600001').bars,quality:{usable:true},patterns:{positiveCount:1,riskCount:0},linkage:x,asOf:at});
function resilience(){const x=context(),base=x.market;x.market.breadthScore=18;
 x.market.indices=Object.fromEntries(['shanghai','shenzhen','chinext'].map(id=>[id,{source:base.source,tradeDate:day,observedAt,changePct:-3.5}]));
 x.sectors['600001'].changePct=2.5;
 return {market:x.market,sector:x.sectors['600001'],tradeDate:day,asOf:at};}

test('market fallback remains diagnostic and never becomes observed market evidence',()=>{
 const result=classifyMarket({});
 assert.equal(result.observationStatus,'unknown');
 assert.equal(result.observedRegime,null);
 assert.equal(result.coverage.observed,0);
 assert.equal(result.coverage.required,6);
 assert.ok(Object.values(result.observedInputs).every(x=>x===null));
 const report=buildStrategyReport(evaluateMultiStrategy());
 assert.match(report[0],/未判定/);
 assert.doesNotMatch(report[0],/进攻 38|防守 50|neutral/);
});

test('market observed inputs reject coercible objects, inherited and out-of-range scores',()=>{
 for(const value of [[],[75],{valueOf:()=>75},-1,101]){
  const r=classifyMarket({riskScore:value});
  assert.equal(r.observedInputs.risk,null);
  assert.equal(r.coverage.observed,0);
 }
 assert.equal(classifyMarket(Object.create({riskScore:0})).observedInputs.risk,null);
 assert.equal(classifyMarket({riskScore:'0'}).observedInputs.risk,0);
});

test('complete valid market evidence preserves the existing normal classification and weights',()=>{
 const result=classifyMarket({breadthScore:68,indexTrendScore:72,marketVolumeScore:65,riskScore:30,volatilityScore:42,sentimentScore:70});
 assert.equal(result.observationStatus,'complete');
 assert.equal(result.regime,'trend');
 assert.equal(result.observedRegime,'trend');
 assert.equal(result.weights.trend,1);
 assert.equal(result.weights.reversal,.75);
 assert.equal(result.coverage.observed,6);
 assert.deepEqual(result.observedInputs,result.inputs);
});

test('invalid high risk stays unknown as evidence without relaxing the original defensive strategy weight',()=>{
 for(const riskScore of [101,'101',[101],{valueOf:()=>101}]){
  const result=evaluateMultiStrategy({snapshot:{momentum:10,riskScore:50},market:{riskScore},
   strategies:[{name:'breakout-test',family:'breakout',minScore:100,rules:[{field:'momentum',op:'>',value:0,weight:100}]}]});
  assert.equal(result.regime.observedInputs.risk,null);assert.equal(result.regime.inputs.risk,100);
  assert.equal(result.regime.regime,'risk_off');assert.equal(result.finalScore,34);assert.equal(result.pass,false);
 }
});

test('source-only context cannot enter the complete observation review lane without original times',()=>{
 const i=input(),r=candidateRationale(i,{stock:stock(i.symbol),asOf:at});
 assert.equal(r.reviewPriority.lane,'evidence-review');
 assert.ok(r.reviewPriority.missing.some(x=>x.includes('原始观测时点')));
 i.linkageResearch=link(context());
 assert.equal(candidateRationale(i,{stock:stock(i.symbol),asOf:at}).reviewPriority.lane,'observed-watch');
});

test('repeating one price description across wrappers cannot improve research priority',()=>{
 const a=input('600001',60),b=input('600002',80),base=[a,b];
 const before=annotateScanReport({items:base,asOf:at},{stocks:base.map(x=>stock(x.symbol)),now:at});
 a.strategy.playbookAnalysis.playbooks=[{id:'same-price',label:'相同价格的战法',status:'candidate',reason:'均线上行'}];
 a.patterns.matched=[{id:'same-price',label:'相同价格的形态',status:'matched',side:'bullish',detail:'均线上行'}];
 const after=annotateScanReport({items:[a,b],asOf:at},{stocks:[stock(a.symbol),stock(b.symbol)],now:at});
 assert.deepEqual(after.researchWatchlist.map(x=>x.symbol),before.researchWatchlist.map(x=>x.symbol));
 assert.deepEqual(after.researchWatchlist.map(x=>x.symbol),['600002','600001']);
 assert.equal(after.items[0].score,60);
 assert.equal(after.items[0].rationale.selection.ruleCount,3);
 assert.equal(after.items[0].rationale.evidenceIndependence.independenceCertified,false);
 assert.equal(after.items[0].rationale.evidenceIndependence.independentConfirmations,null);
});

test('a larger list of matching rules cannot manufacture independent support or override risk review',()=>{
 const a=input('600001',99),b=input('600002',60);a.issuerEvidence.riskClues=[{title:'风险上升'}];
 for(let i=0;i<10;i++)a.strategy.topDrivers.push({strategy:'复制标签'+i,score:99,hits:['均线上行']});
 const out=annotateScanReport({items:[a,b],asOf:at},{stocks:[stock(a.symbol),stock(b.symbol)],now:at});
 assert.equal(out.researchWatchlist[0].symbol,b.symbol);
 assert.equal(out.items[0].rationale.evidenceIndependence.independentConfirmations,null);
 assert.equal(out.items[0].rationale.reviewPriority.canTrade,false);
 assert.equal(out.items[0].rationale.reviewPriority.canNotify,false);
});

test('late market knowledge and receipt metadata cannot support a past decision',()=>{
 for(const field of ['knownAt','availableAt','receivedAt','recordedAt','retrievedAt']){
  const c=context();c.market[field]=at+1;
  const r=link(c);assert.equal(r.marketStatus,'stale-or-invalid',field);
  assert.equal(r.positiveContextCount,1,field);
 }
});

test('retracted, conflicting and synthetic sector evidence cannot supply positive support',()=>{
 for(const flag of ['retracted','superseded','conflict','sourceConflict','simulated','synthetic']){
  const c=context();c.sectors['600001'][flag]=true;
  const r=link(c);assert.equal(r.sectorStatus,'stale-or-invalid',flag);
  assert.equal(r.positiveContextCount,1,flag);
 }
});

test('reversed declared knowledge chronology is rejected, ordinary original context remains compatible',()=>{
 const c=context();c.market.availableAt=observedAt-1;
 assert.equal(link(c).marketStatus,'stale-or-invalid');
 const valid=context();valid.market.availableAt=observedAt+10;valid.market.recordedAt=observedAt+20;
 assert.equal(link(valid).positiveContextCount,2);
 assert.equal(link(context()).positiveContextCount,2);
});

test('a late or retracted index cannot bypass market context through resilience research',()=>{
 for(const patch of [{knownAt:at+1},{retracted:true},{sourceConflict:true}]){
  const x=resilience();Object.assign(x.market.indices.shenzhen,patch);
  const r=evaluateMarketSectorResilience(x);
  assert.equal(r.status,'unverified');assert.equal(r.sectorRegime,'unknown');assert.deepEqual(r.support,[]);
 }
 assert.equal(evaluateMarketSectorResilience(resilience()).sectorRegime,'countertrend-observed');
});

test('market and sector raw observation times survive into candidate references without fabricated receipt time',()=>{
 const c=context();c.market.availableAt=observedAt+10;c.market.recordedAt=observedAt+20;
 const i=input();i.linkageResearch=link(c);
 const r=candidateRationale(i,{stock:stock(i.symbol),asOf:at});
 const m=r.evidenceReferences.find(x=>x.kind==='market'),s=r.evidenceReferences.find(x=>x.kind==='sector');
 assert.equal(m.observedAt,observedAt);assert.equal(m.availableAt,observedAt+10);assert.equal(m.recordedAt,observedAt+20);
 assert.equal(s.observedAt,observedAt);assert.equal(s.availableAt,null);assert.equal(s.recordedAt,null);
 assert.notEqual(m.observedAt,at);assert.equal(m.source,'market-source');assert.equal(m.tradeDate,day);
 assert.equal(r.strategyVersion,null);assert.equal(r.conditions.satisfied.length,1);
 assert.ok(r.conditions.invalidation.length>0);
});

test('candidate rule display limits preserve omitted identities and do not claim full upstream coverage',()=>{
 const i=input();i.strategy.topDrivers=Array.from({length:65},(_,n)=>({strategy:'rule-'+n,score:80,hits:['value-'+n]}));
 const r=candidateRationale(i,{stock:stock(i.symbol),asOf:at});
 assert.equal(r.selection.ruleCount,60);assert.equal(r.ruleCoverage.providedMatchedRules,65);
 assert.equal(r.ruleCoverage.displayedMatchedRules,60);assert.equal(r.ruleCoverage.omittedRuleIds.length,5);
 assert.equal(r.ruleCoverage.upstreamScope,'provided-top-drivers-and-research-matches');
 assert.equal(r.evidenceIndependence.independentConfirmations,null);
});

test('same-stock ambiguity and exclusion keep row-level reasons instead of disappearing from the report',()=>{
 const a=input(),b=input('600002');b.quality.fresh=false;
 const r=annotateScanReport({items:[a,{...a},b],asOf:at},{stocks:[stock(a.symbol),stock(b.symbol)],now:at});
 assert.equal(r.researchWatchlist.length,0);
 assert.equal(r.researchSelectionAudit.inputRows,3);
 assert.equal(r.researchSelectionAudit.rows.length,3);
 assert.ok(r.researchSelectionAudit.rows.every(x=>x.selected===false&&x.reasons.length>0));
 assert.equal(r.researchSelectionAudit.fullMarketCoverage,false);
});

test('declared synthetic source names cannot supply observed market or sector support',()=>{
 for(const source of ['simulated','fixture','synthetic','mock']){
  const c=context();c.market.source=source;c.sectors['600001'].source=source;
  const r=link(c);assert.equal(r.marketStatus,'stale-or-invalid',source);
  assert.equal(r.sectorStatus,'stale-or-invalid',source);assert.equal(r.positiveContextCount,0);
 }
});

test('normalized ISO cutoffs cannot hide future knowledge in the shared evidence check',()=>{
 assert.equal(contextVisible({observedAt,knownAt:at+1},new Date(at).toISOString()),false);
 assert.equal(contextVisible({observedAt,firstKnownAt:at+1},at),false);
 assert.equal(contextVisible({observedAt,knownAt:at},new Date(at).toISOString()),true);
});

test('historical consumer refreshes added rules and keeps original context clocks',()=>{
 const bars=[];
 for(let i=0;bars.length<46;i++){
  const date=new Date(Date.UTC(2026,0,5+i));if([0,6].includes(date.getUTCDay()))continue;
  const value=10+bars.length*.055;
  bars.push({date:date.toISOString().slice(0,10),open:value,high:value+.2,low:value-.2,
   close:value+.06,volume:1000000,amount:11000000});
 }
 const h={source:'imported',provider:'unit-fixture-research',asOf:bars.at(-1).date,
  stocks:[{symbol:'600001',name:'历史样本',market:'main',bars}]};
 const historicalAt=Date.parse(h.asOf+'T14:55:00+08:00');
 const market={linkage:{market:{source:'market-source',tradeDate:h.asOf,observedAt:historicalAt,
  availableAt:historicalAt+10,recordedAt:historicalAt+20,breadthScore:65,coverage:.92},
  sectors:{'600001':{source:'sector-source',tradeDate:h.asOf,observedAt:historicalAt,name:'设备',relativeStrengthScore:80}}}};
 const before=structuredClone({h,market}),out=historicalExplanations(h,{market}),r=out.candidates[0].rationale;
 assert.ok(r.selection.rules.some(x=>x.id.startsWith('quality:')));
 assert.deepEqual(r.conditions.satisfied.map(x=>x.id),r.selection.rules.map(x=>x.id));
 assert.equal(r.ruleCoverage.displayedMatchedRules,r.selection.rules.length);
 assert.equal(r.evidenceIndependence.independenceCertified,false);
 assert.equal(r.evidenceIndependence.independentConfirmations,null);
 assert.equal(r.evidenceReferences.find(x=>x.kind==='market').recordedAt,historicalAt+20);
 assert.equal(out.canTrade,false);assert.equal(out.officialCandidates,0);
 assert.deepEqual({h,market},before);
});
