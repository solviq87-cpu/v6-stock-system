'use strict';
// Fixed, synthetic behavior comparison. This script measures evidence/ranking
// integrity only; it does not simulate returns or claim selection alpha.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process'),Module=require('node:module');
const assert=require('node:assert/strict');
// Resolve this checkout from the committed evidence directory; optional override is explicit.
const repo=path.resolve(process.env.FAYO_REPO_ROOT||path.join(__dirname,'../../../..'));
const base='15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb';
const hash=x=>crypto.createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex');
const clone=x=>structuredClone(x),cache=new Map(),loadedBaseline=new Map();
function baseline(relative){
 const name=path.posix.normalize(relative);
 if(cache.has(name))return cache.get(name).exports;
 const source=execFileSync('git',['show',base+':'+name],{cwd:repo,encoding:'utf8'});
 loadedBaseline.set(name,hash(source));
 const file=path.join(repo,name),mod=new Module(file);cache.set(name,mod);
 if(name.endsWith('.json')){mod.exports=JSON.parse(source);return mod.exports;}
 mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));
 mod.require=request=>{
  if(!request.startsWith('.'))return require(request);
  let target=path.posix.normalize(path.posix.join(path.posix.dirname(name),request));
  if(!path.extname(target))target+='.js';
  return baseline(target);
 };
 mod._compile(source,file);return mod.exports;
}
function version(load){return {
 classify:load('V6_BO/src/core/market-regime.js').classifyMarket,
 strategy:load('V6_BO/src/core/multi-strategy-engine.js').evaluateMultiStrategy,
 report:load('V6_BO/src/core/strategy-report.js').buildStrategyReport,
 annotate:load('V6_BO/src/strategy/scan-with-rationale.js').annotateScanReport,
 rationale:load('V6_BO/src/strategy/candidate-rationale.js').candidateRationale,
 link:load('V6_BO/src/strategy/market-sector-pattern-linkage.js').evaluateLinkage,
 resilience:load('V6_BO/src/strategy/market-sector-resilience.js').evaluateMarketSectorResilience
};}
const old=version(baseline),now=version(name=>require(path.join(repo,name)));
const day='2026-11-27',at=Date.parse(day+'T15:10:00+08:00'),observedAt=at-300000;
const stock=symbol=>({symbol,bars:[{date:'2026-11-26',close:10},{date:day,close:10.5}]});
function input(symbol='600001',score=70){return {symbol,name:symbol,score,tradable:true,blockedBySafety:false,
 quality:{usable:true,fresh:true,simulated:false,source:'eastmoney',timestamp:at},
 strategy:{pass:true,riskFilter:{pass:true,reasons:[]},topDrivers:[{strategy:'原趋势',score:80,hits:['均线上行']}],playbookAnalysis:{playbooks:[]}},
 patterns:{matched:[]},issuerEvidence:{strengthClues:[],riskClues:[],conflicts:[]},
 linkageResearch:{marketStatus:'observed-unverified',marketBreadth:65,marketSource:'market-source',sectorStatus:'observed-unverified',sectorStrength:80,sectorSource:'sector-source',sector:'设备',risks:[]}};}
function context(){return {market:{source:'market-source',tradeDate:day,observedAt,breadthScore:65,coverage:.92},
 sectors:{'600001':{source:'sector-source',tradeDate:day,observedAt,name:'设备',relativeStrengthScore:80}}};}
function linkInput(linkage){return {symbol:'600001',bars:stock('600001').bars,quality:{usable:true},patterns:{positiveCount:1,riskCount:0},linkage,asOf:at};}
function resilienceInput(){const c=context();c.market.breadthScore=18;
 c.market.indices=Object.fromEntries(['shanghai','shenzhen','chinext'].map(id=>[id,{source:c.market.source,tradeDate:day,observedAt,changePct:-3.5}]));
 c.sectors['600001'].changePct=2.5;return {market:c.market,sector:c.sectors['600001'],tradeDate:day,asOf:at};}
const cases=[];
function run(id,category,frozen,fn,expected){
 const beforeInput=clone(frozen),afterInput=clone(frozen),before=fn(old,beforeInput),after=fn(now,afterInput);
 assert.deepEqual(beforeInput,frozen,id+' baseline mutated input');assert.deepEqual(afterInput,frozen,id+' candidate mutated input');
 const row={id,category,inputSha256:hash(frozen),input:frozen,expected,baseline:before,candidate:after};cases.push(row);return row;
}
const linkSummary=x=>({marketStatus:x.marketStatus,sectorStatus:x.sectorStatus,positiveContextCount:x.positiveContextCount,
 weakContextCount:x.weakContextCount,multipleDomainSupport:x.multipleDomainSupport,canTrade:x.canTrade,scoreBonus:x.scoreBonus});
for(const field of ['knownAt','firstKnownAt','availableAt','receivedAt','recordedAt','retrievedAt']){
 const c=context();c.market[field]=at+1;
 const row=run('late-market-'+field,'invalid-context',linkInput(c),(v,x)=>linkSummary(v.link(x)),{positiveContextCount:1,marketStatus:'stale-or-invalid'});
 row.falseSupportBefore=row.baseline.positiveContextCount>1;row.falseSupportAfter=row.candidate.positiveContextCount>1;
 assert.equal(row.candidate.positiveContextCount,1);
}
for(const flag of ['retracted','superseded','conflict','sourceConflict','simulated','synthetic']){
 const c=context();c.sectors['600001'][flag]=true;
 const row=run('sector-'+flag,'invalid-context',linkInput(c),(v,x)=>linkSummary(v.link(x)),{positiveContextCount:1,sectorStatus:'stale-or-invalid'});
 row.falseSupportBefore=row.baseline.positiveContextCount>1;row.falseSupportAfter=row.candidate.positiveContextCount>1;
 assert.equal(row.candidate.positiveContextCount,1);
}
for(const source of ['simulated','fixture','synthetic','mock']){
 const c=context();c.market.source=source;c.sectors['600001'].source=source;
 const row=run('explicit-source-'+source,'invalid-context',linkInput(c),(v,x)=>linkSummary(v.link(x)),{positiveContextCount:0});
 row.falseSupportBefore=row.baseline.positiveContextCount>0;row.falseSupportAfter=row.candidate.positiveContextCount>0;
 assert.equal(row.candidate.positiveContextCount,0);
}
{
 const c=context();c.market.availableAt=observedAt-1;
 const row=run('reversed-market-availability','invalid-context',linkInput(c),(v,x)=>linkSummary(v.link(x)),{positiveContextCount:1});
 row.falseSupportBefore=row.baseline.positiveContextCount>1;row.falseSupportAfter=row.candidate.positiveContextCount>1;
 assert.equal(row.candidate.positiveContextCount,1);
}
const resilienceSummary=x=>({status:x.status,sectorRegime:x.sectorRegime,marketRegime:x.marketRegime,support:x.support,scoreBonus:x.scoreBonus,canTrade:x.canTrade});
for(const [name,patch] of [['late',{knownAt:at+1}],['retracted',{retracted:true}],['conflict',{sourceConflict:true}]]){
 const x=resilienceInput();Object.assign(x.market.indices.shenzhen,patch);
 const row=run('resilience-index-'+name,'invalid-context',x,(v,c)=>resilienceSummary(v.resilience(c)),{status:'unverified',sectorRegime:'unknown'});
 row.falseSupportBefore=row.baseline.support.length>0;row.falseSupportAfter=row.candidate.support.length>0;
 assert.equal(row.candidate.sectorRegime,'unknown');assert.equal(row.candidate.support.length,0);
}
for(const [id,frozen,fn] of [
 ['valid-linkage',linkInput(context()),(v,x)=>linkSummary(v.link(x))],
 ['valid-index-resilience',resilienceInput(),(v,x)=>resilienceSummary(v.resilience(x))]
]){const row=run(id,'valid-compatibility',frozen,fn,'legacy result fields identical');row.preserved=JSON.stringify(row.baseline)===JSON.stringify(row.candidate);assert.equal(row.preserved,true);}
{
 const noMarket={};
 const row=run('missing-market-report','unknown-propagation',noMarket,(v,x)=>{
  const r=v.classify(x);const line=v.report(v.strategy({market:x}))[0];
  return {line,legacyRegime:r.regime,reportedAsUnknown:/未判定/.test(line),observationStatus:r.observationStatus??null,observedRegime:r.observedRegime??null};
 },{reportedAsUnknown:true});assert.equal(row.candidate.reportedAsUnknown,true);
}
const completeMarket={breadthScore:68,indexTrendScore:72,marketVolumeScore:65,riskScore:30,volatilityScore:42,sentimentScore:70};
const strategySnapshot={trendScore:75,relativeStrengthScore:70,maAlignmentScore:70,momentumScore:65,closeStrengthScore:65,turnoverQualityScore:60,
 breakoutScore:68,volumeScore:62,positionScore:65,fundFlowScore:70,liquidityScore:70,riskScore:25,oversoldScore:20,reversalScore:20};
const packName='V6_BO/strategies/a-share-strategy-pack.json';
const packSource=execFileSync('git',['show',base+':'+packName],{cwd:repo,encoding:'utf8'});
assert.equal(hash(packSource),hash(fs.readFileSync(path.join(repo,packName),'utf8')),'strategy configuration must be identical');
const pack=JSON.parse(packSource);
for(const [id,market] of [['complete-strategy-input',completeMarket],['legacy-missing-market-score',{}]]){
 const row=run(id,'valid-compatibility',{snapshot:strategySnapshot,market,strategies:pack.strategies},(v,x)=>{
  const r=v.strategy(x);return {pass:r.pass,finalScore:r.finalScore,regime:r.regime.regime,weights:r.regime.weights,
   strategies:r.strategies,topDrivers:r.topDrivers};
 },'original strategy score, weights, hits and pass unchanged');
 row.preserved=JSON.stringify(row.baseline)===JSON.stringify(row.candidate);assert.equal(row.preserved,true);
}
function annotateInput(items){return {report:{items,asOf:at},options:{stocks:items.map(x=>stock(x.symbol)),now:at}};}
{
 const frozen={snapshot:{momentum:10,riskScore:50},market:{riskScore:101},
  strategies:[{name:'breakout-test',family:'breakout',minScore:100,rules:[{field:'momentum',op:'>',value:0,weight:100}]}]};
 const row=run('out-of-range-risk-preserves-original-block','valid-compatibility',frozen,(v,x)=>{
  const r=v.strategy(x);return {pass:r.pass,finalScore:r.finalScore,regime:r.regime.regime,inputs:r.regime.inputs};
 },{pass:false,finalScore:34,regime:'risk_off'});
 row.preserved=JSON.stringify(row.baseline)===JSON.stringify(row.candidate);assert.equal(row.preserved,true);assert.equal(row.candidate.pass,false);
}
{
 const i=input();
 const row=run('source-only-requires-evidence-review','unknown-propagation',{item:i,stock:stock(i.symbol)},(v,x)=>{
  const r=v.rationale(x.item,{stock:x.stock,asOf:at});return {lane:r.reviewPriority.lane,missing:r.reviewPriority.missing};
 },{lane:'evidence-review'});assert.equal(row.candidate.lane,'evidence-review');
}
{
 const a=input('600001',60),b=input('600002',80);a.strategy.playbookAnalysis.playbooks=[{id:'same-price',label:'同价格战法',status:'candidate',reason:'均线上行'}];
 a.patterns.matched=[{id:'same-price',label:'同价格形态',status:'matched',side:'bullish',detail:'均线上行'}];
 const row=run('duplicate-price-wrappers','ranking-independence',annotateInput([a,b]),(v,x)=>{
  const r=v.annotate(x.report,x.options);return {researchOrder:r.researchWatchlist.map(c=>c.symbol),
   originalOrder:r.items.map(c=>c.symbol),originalScores:r.items.map(c=>c.score),
   independentConfirmations:r.items[0].rationale.evidenceIndependence?.independentConfirmations??null,
   legacyFamilyCounts:r.items.map(c=>c.rationale.selection.independentFamilyCount)};
 },{researchOrder:['600002','600001'],reason:'same prices repeated as rule families are not independent support'});
 row.falsePromotionBefore=row.baseline.researchOrder[0]!=='600002';row.falsePromotionAfter=row.candidate.researchOrder[0]!=='600002';
 assert.deepEqual(row.candidate.researchOrder,['600002','600001']);assert.deepEqual(row.baseline.originalScores,row.candidate.originalScores);
}
{
 const c=context();c.market.availableAt=observedAt+10;c.market.recordedAt=observedAt+20;
 const row=run('source-clock-trace','evidence-trace',linkInput(c),(v,x)=>{
  const i=input();i.linkageResearch=v.link(x);const r=v.rationale(i,{stock:stock(i.symbol),asOf:at});
  return {references:r.evidenceReferences??null,marketStatus:r.market.status,sectorStatus:r.sector.status};
 },{observedAt,availableAt:observedAt+10,recordedAt:observedAt+20,noInventedReceiptTime:true});
 assert.equal(row.candidate.references.find(x=>x.kind==='market').recordedAt,observedAt+20);
 assert.equal(row.candidate.references.find(x=>x.kind==='sector').recordedAt,null);
}
{
 const i=input();i.strategy.topDrivers=Array.from({length:65},(_,n)=>({strategy:'rule-'+n,score:80,hits:['value-'+n]}));
 const row=run('rule-display-cap','coverage-audit',{item:i,stock:stock(i.symbol)},(v,x)=>{
  const r=v.rationale(x.item,{stock:x.stock,asOf:at});return {displayed:r.selection.ruleCount,coverage:r.ruleCoverage??null};
 },{providedMatchedRules:65,displayedMatchedRules:60,omittedRuleIdentities:5});
 assert.equal(row.candidate.coverage.omittedRuleIds.length,5);
}
{
 const a=input(),b=input('600002');b.quality.fresh=false;
 const frozen={report:{items:[a,clone(a),b],asOf:at},options:{stocks:[stock(a.symbol),stock(b.symbol)],now:at}};
 const row=run('duplicate-and-stale-rejections','coverage-audit',frozen,(v,x)=>{
  const r=v.annotate(x.report,x.options);return {retainedRows:r.items.length,watchlist:r.researchWatchlist.map(x=>x.symbol),audit:r.researchSelectionAudit??null};
 },{retainedRows:3,watchlist:[],auditReasonsForEachInput:true});
 assert.equal(row.candidate.audit.rows.length,3);assert.ok(row.candidate.audit.rows.every(x=>!x.selected&&x.reasons.length>0));
}
const invalid=cases.filter(x=>x.category==='invalid-context'),compat=cases.filter(x=>x.category==='valid-compatibility'),rank=cases.filter(x=>x.category==='ranking-independence');
const owned=['V6_BO/src/core/market-regime.js','V6_BO/src/core/strategy-report.js','V6_BO/src/core/research-explanation-projection.js',
 'V6_BO/src/strategy/candidate-rationale.js','V6_BO/src/strategy/scan-with-rationale.js',
 'V6_BO/src/strategy/market-sector-pattern-linkage.js','V6_BO/src/strategy/market-sector-resilience.js','V6_BO/src/strategy/research-context-evidence.js',
 'V6_BO/src/strategy/strategy-service.js','V6_BO/src/strategy/universe-scanner.js'];
const output={schemaVersion:1,kind:'synthetic-same-input-behavior-comparison',baselineCommit:base,
 candidate:{status:'working-tree-before-root-commit',sourceHashes:Object.fromEntries(owned.map(f=>[f,hash(fs.readFileSync(path.join(repo,f),'utf8'))]))},
 baselineLoadedSourceHashes:Object.fromEntries(loadedBaseline),strategyPackSha256:hash(packSource),
 scope:{decisionAt:at,tradeDate:day,syntheticCases:cases.length,marketUniverseSize:null,naturalTradingDaySamples:0,
  frozenInputsIncluded:true,sameInputForBothVersions:true,inputMutations:0,
  costAssumption:'not-applicable: no fills or returns evaluated',fees:null,slippage:null,investmentPerformanceVerified:false,
  limitations:['Synthetic boundary and compatibility cases, not a representative market sample.',
   'No accuracy, return, drawdown, probability calibration or net investment value is inferred.',
   'Legacy missing-score strategy calculation remains compatible; presentation now exposes missing observations.',
   'Raw source declarations are consistency checks, not provider authenticity certification.']},
 summary:{invalidEvidenceSupport:{denominator:invalid.length,baselineIncorrectSupport:invalid.filter(x=>x.falseSupportBefore).length,candidateIncorrectSupport:invalid.filter(x=>x.falseSupportAfter).length},
  validLegacyBehavior:{denominator:compat.length,preserved:compat.filter(x=>x.preserved).length},
  duplicateInformationRanking:{denominator:rank.length,baselineFalsePromotions:rank.filter(x=>x.falsePromotionBefore).length,candidateFalsePromotions:rank.filter(x=>x.falsePromotionAfter).length},
  missingMarket:{denominator:1,baselineExplicitUnknown:cases.find(x=>x.id==='missing-market-report').baseline.reportedAsUnknown,candidateExplicitUnknown:cases.find(x=>x.id==='missing-market-report').candidate.reportedAsUnknown},
  sourceOnlyContext:{denominator:1,baselineLane:cases.find(x=>x.id==='source-only-requires-evidence-review').baseline.lane,candidateLane:cases.find(x=>x.id==='source-only-requires-evidence-review').candidate.lane},
  sourceTimeCases:1,coverageAuditCases:2},cases};
fs.writeFileSync(path.join(__dirname,'same-input-comparison.json'),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({baselineCommit:base,cases:cases.length,summary:output.summary,investmentPerformanceVerified:false},null,2));
