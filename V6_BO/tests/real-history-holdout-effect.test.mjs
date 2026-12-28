import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const REPO=path.resolve(ROOT,'..');
const EVIDENCE=path.join(REPO,'docs/validation/fayo-wb121-real-history-holdout-20261225.json');
const INPUT='docs/validation/fayo-wb121-holdout-real-input-20261225.json';
const RUNNER=path.join(ROOT,'tools/research-runner.js');
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));

// This test protects the real-history evidence chain only. The actual effect
// validation is the real CLI run recorded in the evidence file, not these gates.
test('WB-121 真实历史输入与证据文件逐链一致、无模拟来源',()=>{
 const ev=read(EVIDENCE),input=read(path.join(REPO,INPUT));
 assert.equal(ev.mode,'real-history-out-of-sample-effect-validation');
 assert.equal(ev.dataset.inputFile,INPUT);
 assert.equal(ev.dataset.inputSha256,sha(path.join(REPO,INPUT)));
 assert.equal(ev.dataset.tradeDates,400);
 assert.equal(ev.dataset.splitDay,280);
 assert.equal(ev.dataset.outOfSampleSessions,120);
 assert.equal(ev.dataset.nominalUnits,720);
 assert.equal(ev.dataset.completeReviewUniverse,714);
 assert.equal(ev.dataset.lastDayUnitsWithoutNextSession,6);
 assert.equal(input.tradeDates.length,400);
 assert.equal(input.stocks.length,6);
 assert.equal(input.priceAdjustment.provider,input.provider);
 for(const s of input.stocks)assert.equal(s.bars.length,400);
 // strict gate: no simulated/fixture/synthetic provenance anywhere in input
 assert.doesNotMatch(JSON.stringify({source:input.source,provider:input.provider,
  priceAdjustment:input.priceAdjustment,stocks:input.stocks.map(s=>({source:s.source,provider:s.provider,priceBasis:s.priceBasis}))}),
  /mock|simulat|fixture|synthetic|dummy|fabricat|stub|test[-_ ]?sample/i);
 assert.equal(ev.dataSources.forbiddenSourceDeclaration.includes('无 mock'),true);
});

test('WB-121 CLI 真实执行：descriptive-only 且六类指标与实际数据同形',()=>{
 const ev=read(EVIDENCE);
 assert.equal(ev.method.realCliExecuted,true);
 assert.equal(ev.orchestrationReport.cliMatchesInProcess,true);
 const r=spawnSync(process.execPath,[RUNNER,'launch-gap-holdout',path.join(REPO,INPUT)],
  {encoding:'utf8',timeout:180000,maxBuffer:32*1024*1024});
 assert.equal(r.status,0,r.stderr);
 const out=JSON.parse(r.stdout);
 assert.equal(out.mode,'launch-gap-holdout-validation');
 assert.equal(out.status,'descriptive-only');
 assert.equal(out.researchOnly,true);
 assert.equal(out.canTrade,false);
 assert.equal(out.canNotify,false);
 assert.equal(out.weightsChanged,false);
 assert.equal(out.prospective,false);
 assert.equal(out.datasetFingerprint,ev.orchestrationReport.datasetFingerprint);
 assert.equal(out.dataset.stocks,6);
 assert.equal(out.dataset.tradeDates,400);
 assert.equal(out.dataset.splitDay,280);
 const keys=['discoveryClock','confusionMatrix','breakoutFailureRate',
  'lowOpenBeyond3And5Pct','maxAdverseExcursion','tradingCostAndTradability'];
 assert.deepEqual(Object.keys(out.metrics),keys);
 for(const k of keys)assert.equal(out.metrics[k].status,ev.orchestrationReport.metrics[k].status,k);
});

test('WB-121 误报/漏报、低开分档、不利波动与成本均来自真实回测数值',()=>{
 const ev=read(EVIDENCE),a=ev.actualEffect;
 const c=a.confusion;
 assert.equal(c.denominator,ev.dataset.confusionDenominator);
 assert.equal(c.truePositive+c.falsePositive+c.falseNegative+c.trueNegative,c.denominator);
 assert.equal(c.falsePositiveRate,+(c.falsePositive/(c.falsePositive+c.trueNegative)).toFixed(4));
 assert.equal(c.missedPositiveRate,+(c.falseNegative/(c.truePositive+c.falseNegative)).toFixed(4));
 assert.equal(a.nextDayLowOpenRisk.evaluatedUnits,c.denominator);
 assert.ok(a.nextDayLowOpenRisk.beyond3PctObserved>=a.nextDayLowOpenRisk.beyond5PctObserved);
 assert.equal(a.nextDayLowOpenRisk.levels.high,a.nextDayLowOpenRisk.vetoTriggered);
 assert.ok(a.maxAdverseExcursion.worstObservedPct<0);
 assert.equal(a.tradingCostAndTradability.roundTripCostBps,41);
 assert.equal(a.tradingCostAndTradability.costStress.scenarios.length,4);
 assert.equal(a.tradingCostAndTradability.costStress.scenarios[0].name,'baseline');
 assert.equal(a.tradingCostAndTradability.blockedSessions+a.tradingCostAndTradability.tradableObservations,
  ev.dataset.completeReviewUniverse);
});

test('WB-121 关联测试 5 项失败为既有门、本批引入 0 项',()=>{
 const ev=read(EVIDENCE),f=ev.fiveFailureClassification;
 assert.equal(f.batchIntroduced,0);
 assert.equal(f.existing,5);
 assert.equal(f.details.length,5);
 assert.equal(f.details.filter(x=>x.classification==='既有合并基线漂移自指门').length,3);
 assert.equal(f.details.filter(x=>x.classification==='既有 Windows 环境门').length,2);
 assert.equal(f.localReproduction.frozen,'196/193/3');
 assert.equal(f.localReproduction.adjacent,'161/159/2');
 assert.equal(f.localReproduction.associated45,'45/45/0');
});
