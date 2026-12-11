'use strict';
// Original public single-security archive only. No acquisition or replay runner.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../..'),sourceDir=path.join(root,'docs/validation/fayo-intelligence-quality-20261130/live-intake');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const compressed=fs.readFileSync(path.join(sourceDir,'archive/000001.json.gz'));
assert.equal(sha(compressed),'5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8');
const raw=zlib.gunzipSync(compressed);
assert.equal(sha(raw),'2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67');
const event=JSON.parse(raw),view=JSON.parse(fs.readFileSync(path.join(sourceDir,'consumer-receipt.json'),'utf8'));
assert.equal(event.kind,'analysis');assert.equal(event.hash,view.runId);assert.equal(event.data.bars.length,120);
const moduleFile=path.join(root,'V6_BO/src/core/ohlc-volatility-research.js');
const implementation=require(path.join(root,'V6_BO/src/core/evolution-diagnostic-version')).diagnosticImplementationFingerprint();
const {ohlcVolatilityResearch}=require(moduleFile),asOf=view.asOf;
const result=ohlcVolatilityResearch(event.data.bars,{asOf,priceBasis:event.data.priceBasis,source:view.provider,symbol:view.symbol});
assert.equal(result.status,'descriptive-only');assert.equal(result.sample.returnObservations,119);
assert.equal(result.pointInTimeCertified,false);assert.equal(result.samplePurpose,'source-observation-unverified');
assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
// A later full window must not contaminate a supplied earlier prefix.
const prefix=event.data.bars.slice(0,60),before=ohlcVolatilityResearch(prefix,{asOf,priceBasis:event.data.priceBasis,source:view.provider,symbol:view.symbol});
ohlcVolatilityResearch(event.data.bars,{asOf,priceBasis:event.data.priceBasis,source:view.provider,symbol:view.symbol});
assert.deepEqual(ohlcVolatilityResearch(prefix,{asOf,priceBasis:event.data.priceBasis,source:view.provider,symbol:view.symbol}),before);
const output={schemaVersion:1,researchId:'QS-REAL-OHLC-01',purpose:'同一已归档日线窗口的波动估计口径比较，不验证策略或市场规律',
 source:{symbol:view.symbol,provider:view.provider,status:view.sourceStatus,runId:event.hash,archiveSha256:sha(raw),
  archivePath:'docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz',
  receivedAt:event.recordedAt,sourceTimestamp:null,supplierFinalityConfirmed:false},
 clocks:{originalResearchCutoff:asOf,calculatedOn:new Date().toISOString().slice(0,10),retrospective:true,historicalSignalTimeCertified:false},
 method:{formulaVersion:result.formulaVersion,formulaFingerprint:result.formulaFingerprint,implementationSha256:sha(fs.readFileSync(moduleFile)),
  diagnosticImplementationFingerprint:implementation,priceBasis:result.priceBasis,unit:result.unit,formulas:result.formulas},
 coverage:{providedBars:120,admittedBars:120,excludedBars:0,missingExchangeSessions:null,calendarCoverageCertified:false,
  firstBarIsReference:true,returnObservations:119,independentMatureEffectSamples:0,scope:'单股原归档窗口，不是全市场或2026年12月样本'},
 sample:result.sample,estimates:result.estimates,decomposition:result.decomposition,pathRisk:result.pathRisk,
 comparisons:{benchmark:'同一原始窗口的收盘到收盘样本方差；不是市场指数或策略收益基准',independentEffectVerified:false},
 explanation:{conclusion:'同一组日线可以得到不同波动估计；它们衡量的价格变化范围和假设不同，不能据此挑选最优预测器。',
  support:'使用相同119个相邻观测并保留原始取得时点；隔夜与日内平方变化及交叉项按原公式对账。',
  opposition:'只有单股单窗，供应商定稿和完整交易日历未独立认证；不能外推全市场或解释机构行为。',
  unknown:'无独立成熟前向策略样本、实际成交和成本证据，不评价可获收益、因果或上涨概率。',
  followup:'取得合法且同口径的更多证券/独立时期与修订版本、交易日覆盖及外部复核后重新评价。',
  applicability:'仅对该已封存窗口作事后描述性口径比较',notApplicable:'实时行情、近期12月市场分类、订单流、策略升级及交易决策'},
 consumer:{backend:'runEvolutionDiagnostics.volatilityResearch',frontend:'public/nova/evolution-view.js',
  artifact:'REAL_OHLC.md',formalDeploymentVerified:false,continuousUpdateVerified:false},
 checks:{archiveHashVerified:true,prefixDeterministic:true,networkCalls:0,externalMessages:0},
 researchOnly:true,canTrade:false,canNotify:false,autoPromotion:false};
output.resultContract=require('./result-contract.cjs').buildResultContract(output);
// Publish aggregate derived statistics only; do not duplicate the original rows.
fs.writeFileSync(path.join(__dirname,'real-ohlc-result.json'),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({researchId:output.researchId,status:result.status,observations:119,
 annualizedVolatilityPct:Object.fromEntries(Object.entries(result.estimates).map(([k,v])=>[k,v.annualizedVolatilityPct])),
 maxDrawdownPct:result.pathRisk.maxDrawdownPct,independentMatureEffectSamples:0,networkCalls:0},null,2));
