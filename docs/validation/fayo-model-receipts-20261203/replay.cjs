'use strict';

const assert = require('node:assert/strict');
const { spawnSync, execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const [baseline, candidate, receipts] = process.argv.slice(2).map(p => path.resolve(p));
if (!receipts) throw Error('请指定原提交工作树、候选工作树、四股私有原始行情回执目录');
const prior = require(path.join(candidate, 'docs/validation/fayo-stage3/peer-study/report.json'));
const {fetchPublicStockHistory} = require(path.join(candidate, 'V6_BO/src/core/public-stock-history'));
const revision = root => execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding:'utf8'}).trim();

async function frozenInputs() {
  const sources = [], stocks = [];
  for (const item of [...prior.source].sort((a,b)=>a.code.localeCompare(b.code))) {
    const r = JSON.parse(fs.readFileSync(path.join(receipts, item.code + '.json')));
    const raw = Buffer.from(r.rawEvidence.data, 'base64');
    assert.equal(digest(raw), item.rawSha256);
    assert.equal(r.retrievedAt, item.retrievedAt);
    const replay = await fetchPublicStockHistory({symbol:item.code, provider:'tencent', historyDays:120},
      {now:r.retrievedAt, requestJson:async url=>{
        assert.equal(url, item.endpoint);
        return {raw};
      }});
    assert.deepEqual(replay.stock, r.stock);
    assert.equal(replay.stock.bars.length,120);
    assert.ok(replay.stock.bars.every(b=>b.knownAt===r.retrievedAt&&!Object.hasOwn(b,'availableAt')));
    stocks.push(replay.stock);
    sources.push({code:item.code,originalSha256:digest(raw),firstReceivedAt:new Date(r.retrievedAt).toISOString(),
      from:item.firstDate,through:item.lastDate,sourceTimestamp:r.sourceTimestamp});
  }
  return {sources,stocks};
}

function execute(root,input) {
  const result=spawnSync(process.execPath,['V6_BO/tools/research-runner.js','models',input],{
    cwd:root,encoding:'utf8',maxBuffer:128*1024*1024,timeout:180000});
  if(result.error)throw result.error;
  return result;
}

(async()=>{
  const {sources,stocks}=await frozenInputs();
  const request={stocks,source:'imported',splitDay:90,end:119,models:['ridge']};
  const bytes=JSON.stringify(request);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-model-receipts-'));
  try {
    const file=path.join(dir,'input.json');fs.writeFileSync(file,bytes,{mode:0o600});
    const before=execute(baseline,file),after=execute(candidate,file);
    assert.equal(before.status,0,before.stderr);
    assert.equal(after.status,1);
    assert.equal(after.stdout.trim(),'');
    assert.match(after.stderr,/实际训练 0\/112 行、0 日，评估 4\/120 行/);
    const previous=JSON.parse(before.stdout);
    assert.equal(previous.trainingRows,112);
    assert.equal(previous.protocol.rawAvailability.legacyUndeclaredBars,480);
    assert.equal(previous.sampleAudit.evaluation.accepted,120);
    // Compute the feasible row counts directly from end-of-session clock and
    // label visibility for the archived four-stock universe.
    const eligible={train:0,test:0},considered={train:0,test:0};
    for(const s of stocks)for(let i=60;i<=request.end;i++){
      const phase=i>=request.splitDay?'test':i+2<request.splitDay?'train':null;
      if(!phase)continue;
      considered[phase]++;
      const t=Date.parse(s.bars[i].date+'T23:59:59.999+08:00');
      const labelCutoff=Date.parse(s.bars[request.splitDay].date+'T00:00:00+08:00');
      if(s.bars.slice(i-60,i+1).every(b=>b.knownAt<=t)&&
        (phase==='test'||s.bars.slice(i+1,i+3).every(b=>b.knownAt<labelCutoff)))eligible[phase]++;
    }
    assert.deepEqual(eligible,{train:0,test:4});
    const ledger=previous.protocol.backtest;
    const report={
      beforeRevision:revision(baseline),candidateRevision:revision(candidate),
      baselineModelSourceSha256:digest(fs.readFileSync(path.join(baseline,'V6_BO/src/strategy/model-experiment.js'))),
      candidateModelSourceSha256:digest(fs.readFileSync(path.join(candidate,'V6_BO/src/strategy/model-experiment.js'))),
      source:'four existing unadjusted Tencent archives; fixed private source responses re-parsed without network',
      node:process.version,baselineSklearn:previous.sklearn,requestSha256:digest(bytes),sources,
      originalEntry:'node V6_BO/tools/research-runner.js models <same-file>',
      firstEvaluation:previous.firstEvaluationDate,lastTrainingLabel:previous.lastTrainingLabelDate,
      signalCutoff:previous.protocol.rawAvailability.signalCutoff,trainingLabelCutoff:previous.protocol.rawAvailability.trainingLabelCutoff,
      observedReceiptOrigin:'knownAt on each market bar',target:previous.protocol.target,considered,eligible,
      baseline:{exit:before.status,trainingRows:previous.trainingRows,trainingDays:previous.trainingDays,evaluationRows:previous.sampleAudit.evaluation.accepted,
        misclassifiedLegacyBars:previous.protocol.rawAvailability.legacyUndeclaredBars,pythonExecuted:true},
      candidate:{exit:after.status,reason:after.stderr.trim(),latestDateWithEligibleInput:stocks[0].bars.at(-1).date,
        insufficientTrainingRejected:true,approvedEconomicPerformance:false},
      costEvidence:{assumedFeeBps:ledger.feeBps,assumedSlippageBps:ledger.slippageBps,assumedSellTaxBps:ledger.sellTaxBps,
        actualFillOrFeeEvidence:false,corporateActionsVerified:false},independentValidatedEconomicSamples:0
    };
    process.stdout.write(JSON.stringify(report,null,2)+'\n');
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
