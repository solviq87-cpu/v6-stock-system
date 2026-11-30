'use strict';
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),{execFileSync}=require('node:child_process'),assert=require('node:assert/strict');
// Resolve this checkout from the committed evidence directory; optional override is explicit.
const repo=path.resolve(process.env.FAYO_REPO_ROOT||path.join(__dirname,'../../../..'));
const bo=path.join(repo,'V6_BO'),base='15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb';
function original(relative,substitutions={}){const file=path.join(bo,relative),mod=new Module(file,module);mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));
 const load=mod.require.bind(mod);mod.require=id=>Object.hasOwn(substitutions,id)?substitutions[id]:load(id);
 mod._compile(execFileSync('git',['show',base+':V6_BO/'+relative],{cwd:repo,encoding:'utf8'}),file);return mod.exports;}
const oldMarket=original('src/core/market-regime.js'),oldMulti=original('src/core/multi-strategy-engine.js',{'./market-regime':oldMarket});
const oldService=original('src/strategy/strategy-service.js',{'../core/multi-strategy-engine':oldMulti});
const oldScan=original('src/strategy/universe-scanner.js',{'./strategy-service':oldService});
const current=require(path.join(bo,'src/strategy/scan-with-rationale')),D=require(path.join(bo,'src/core/research-workspace-decision'));
const bars=[];for(let i=0;bars.length<46;i++){const d=new Date(Date.UTC(2026,0,5+i));if([0,6].includes(d.getUTCDay()))continue;const v=10+bars.length*.055;
 bars.push({date:d.toISOString().slice(0,10),open:v,high:v+.2,low:v-.2,close:v+.06,volume:1000000,amount:11000000});}
const now=Date.parse(bars.at(-1).date+'T15:10:00+08:00'),stock={symbol:'600001',code:'600001',name:'合成策略身份核对',bars,close:bars.at(-1).close,feed:{source:'imported',timestamp:now},
 trendScore:75,relativeStrengthScore:70,maAlignmentScore:70,momentumScore:65,closeStrengthScore:65,turnoverQualityScore:60,breakoutScore:68,volumeScore:62,positionScore:65,
 fundFlowScore:70,liquidityScore:70,riskScore:25,oversoldScore:20,reversalScore:20};
const input={now,stocks:[stock,{...structuredClone(stock),code:'600002',symbol:'600002',isST:true}],
 market:{breadthScore:68,indexTrendScore:72,marketVolumeScore:65,riskScore:30,volatilityScore:42,sentimentScore:70}};
const frozen=structuredClone(input),before=oldScan.scanUniverse(input),after=current.scanUniverseWithRationale(input),screen=D.screeningRecord(after,{asOf:now,provenance:'synthetic-metadata-comparison'});
const scoring=out=>({total:out.total,eligible:out.eligible,rejected:out.rejected,items:out.items.map(x=>({symbol:x.symbol,score:x.score,tradable:x.tradable,blockedBySafety:x.blockedBySafety,
  pass:x.strategy?.pass,regime:x.strategy?.regime?.regime,weights:x.strategy?.regime?.weights,legacyScore:x.strategy?.legacyScore,topDrivers:x.strategy?.topDrivers,riskFilter:x.strategy?.riskFilter}))});
assert.deepEqual(scoring(after),scoring(before));assert.deepEqual(input,frozen);
const metadata=after.items.map(x=>({symbol:x.symbol,version:x.strategy.version,configHash:x.strategy.configHash,rationaleVersion:x.rationale.strategyVersion,
 rationaleConfigHash:x.rationale.strategyConfigHash,saved:screen.rows.find(r=>r.symbol===x.symbol).researchContext}));
for(const row of metadata){assert.equal(row.version,'1.0.0');assert.equal(row.configHash,row.rationaleConfigHash);assert.equal(row.configHash,row.saved.strategyConfigHash);
 assert.equal(row.saved.horizon,null);assert.equal(row.saved.expiresAt,null);assert.equal(row.saved.signalId,null);}
fs.writeFileSync(path.join(__dirname,'pack-metadata-baseline.json'),JSON.stringify({baselineCommit:base,synthetic:true,investmentPerformanceVerified:false,
 scope:'fixed original scanner/scoring modules with unchanged adjacent dependencies; 2 supplied securities, one ST refusal',input:frozen,
 baseline:scoring(before),candidate:scoring(after),originalScoresOrderRiskUnchanged:true,metadata},null,2)+'\n');
console.log(JSON.stringify({sameInputSecurities:2,originalScoresOrderRiskUnchanged:true,version:metadata[0].version,configHash:metadata[0].configHash,noInventedHorizon:true,investmentPerformanceVerified:false}));
