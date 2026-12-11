'use strict';
// One existing pure research diagnostic; retain only the predeclared factor.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const folder=__dirname,root=path.resolve(folder,'../../..'),sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const planBytes=fs.readFileSync(path.join(folder,'plan.json')),plan=JSON.parse(planBytes);
const archive='docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz';
const packed=fs.readFileSync(path.join(root,archive));
assert.equal(sha(packed),'5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8');
const raw=zlib.gunzipSync(packed);assert.equal(sha(raw),plan.sourceArchiveSha256);
const event=JSON.parse(raw),bars=event.data.bars,asOf=1796043998199;
assert.equal(event.data.symbol,'600000');assert.equal(event.data.provider,'tencent');assert.equal(event.data.priceBasis,'unadjusted');assert.equal(bars.length,120);
const auditBytes=fs.readFileSync(path.join(folder,'source-audit.json')),audit=JSON.parse(auditBytes);
assert.equal(audit.checks.volumeMappingDifferences,0);assert.equal(audit.units.volume,'shares');
for(const file of audit.files){const bytes=fs.readFileSync(path.join(root,file.path));assert.equal(bytes.length,file.bytes);assert.equal(sha(bytes),file.sha256);}
const {dailyModelClock}=require(path.join(root,'V6_BO/src/strategy/model-evidence-clock'));
assert.ok(bars.every(b=>dailyModelClock(b,Infinity,false)<=asOf));
const moduleFile='V6_BO/src/strategy/quality-volume-reversal-research.js';
const {evaluateQualityMomentumResearch}=require(path.join(root,moduleFile));
const diagnostic=evaluateQualityMomentumResearch({symbol:event.data.symbol,bars},{marketRisk:'unknown'});
const metric=diagnostic.factors.find(x=>x.id===plan.factorId);
assert.ok(metric&&metric.status==='derived-historical'&&Number.isFinite(metric.value));
assert.equal(diagnostic.canTrade,false);assert.equal(diagnostic.autoPromotion,false);assert.equal(diagnostic.weightsChanged,false);
const window=bars.slice(-21);assert.equal(window[0].date,plan.expectedReferenceDate);assert.equal(window.at(-1).date,plan.expectedLastDate);
const logs=window.slice(1).map(b=>Math.log1p(b.volume)),meanLog=logs.reduce((a,b)=>a+b,0)/logs.length;
const points=window.slice(1).map((bar,i)=>({referenceDate:window[i].date,date:bar.date,returnPctPoints:100*(bar.close/window[i].close-1),centeredLogVolume:logs[i]-meanLog}));
assert.equal(points.length,plan.expectedPairs);
const result={schemaVersion:1,researchId:plan.researchId,name:'封存单股量价同期关联',plan,planSha256:sha(planBytes),
 source:{archive,archiveSha256:sha(raw),compressedSha256:sha(packed),runId:event.hash,symbol:'600000',provider:'tencent',priceBasis:'unadjusted',
  receivedAt:event.recordedAt,sourceTimestamp:null,supplierFinalityConfirmed:false,volumeUnit:'shares',volumeMappingSource:'source-audit.json',sourceAuditSha256:sha(auditBytes)},
 clocks:{originalResearchCutoff:asOf,calculatedOn:new Date().toISOString().slice(0,10),retrospective:true,historicallyDailyAvailable:false},
 coverage:{providedBars:120,calculatorAdmissionBars:120,windowBars:21,providedDatePairs:20,referenceDate:window[0].date,from:points[0].date,to:points.at(-1).date,
  expectedPairs:20,excludedPairs:0,missingExchangeSessions:null,exchangeCoverageCertified:false,independentMatureEffectSamples:0},
 metric:{...metric,unit:'dimensionless',decimalPlaces:5,comparison:0,meaning:'相邻价格变化与同日对数成交股数的同期线性关联，不是前向因子IC'},
 points,method:{module:moduleFile,moduleSha256:sha(fs.readFileSync(path.join(root,moduleFile))),factorVersion:'existing-module-sha256',
  existingConsumer:'research-explanation-projection.js qualityFactors',currentConsumer:'offline RESULTS.md/scatter, not formal deployed view',
  diagnosticCallCount:1,strategyReplayCount:0,strategyVerdictsRetained:false,otherInternalDiagnosticsNotEvaluatedForPerformance:true},
 uncertainty:{confidenceInterval:null,pValue:null,sampleIndependenceEstablished:false,reason:'20对单股同期观察；未验证时间依赖/稳定性与样本外效果，不机械套独立样本推断'},
 limits:['股份单位来自原适配器/收据映射，未独立认证交易所事实。','仅同股单源最后20个提供日期对，非全市场或12月现状。',
  '整包11月30日取得，不代表每天历史可知；未复权收盘不是含分红总收益。','成交量不表示主动买卖方向、净流入、机构身份或因果机制。','相关系数不等于预测能力、策略胜率或独立信息增量。'],
 researchOnly:true,canTrade:false,canNotify:false,weightsChanged:false,autoPromotion:false,sourceIndependentlyAuthenticated:false,networkCalls:0};
fs.writeFileSync(path.join(folder,'result.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({researchId:result.researchId,metric:result.metric,coverage:result.coverage},null,2));
