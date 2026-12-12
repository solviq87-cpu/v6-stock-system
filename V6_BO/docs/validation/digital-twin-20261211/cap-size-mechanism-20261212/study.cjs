'use strict';
// Non-adopted, explicitly synthetic DTL40 input-domain research. No import-time business.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'../../../../..');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const json=x=>JSON.stringify(x);
function group(privateDir){
 const {capacityScenarios}=require(path.join(ROOT,'V6_BO/src/core/advanced-portfolio-evidence.js'));
 const {executionCapacity}=require(path.join(ROOT,'V6_BO/src/core/execution-risk.js'));
 const {normalizeSizeEvidence}=require(path.join(ROOT,'V6_BO/src/core/factor-size-style-evidence.js'));
 const f=JSON.parse(fs.readFileSync(path.join(__dirname,'fixture.json'),'utf8'));
 const result={schemaVersion:1,methodId:f.methodId,classification:f.classification,synthetic:true,providerCertified:false,
  status:'running',originalTaskId:'40.a',experimentGroupCount:1,realHistoricalSamples:0,actualOrders:0,trainingCalls:0,
  newFees:0,canTrade:false,writesAccount:false,assumptionLabelOnly:true,originalModelConsumesSize:false,
  realStockSizeEffect:'not-identifiable',futureRealDataState:'needs-data',rows:[],comparisons:[],
  fixtureSha256:sha(fs.readFileSync(path.join(__dirname,'fixture.json'))),failure:null};
 const moneyKeys=['estimatedFee','estimatedMarketImpact','estimatedCost','cashBufferRequired'];
 try{
  assert.equal(f.synthetic,true);assert.equal(f.priorTemplate.synthetic,true);assert.equal(f.sizeEvidenceTemplate.synthetic,true);
  assert.equal(f.liquidityScenarios.length,3);assert.equal(f.outerAssumptionArms.length,3);
  for(const scenario of f.liquidityScenarios){
   const originals=[];
   for(const arm of f.outerAssumptionArms){
    const prior={...f.priorTemplate,volume:scenario.volume,amount:scenario.amount};
    const input={...f.fixed,prior,asOf:f.asOf};
    // No cap/state labels enter either original capacity function. Original synthetic flags remain.
    const output=capacityScenarios(input);
    const direct=executionCapacity({volumeUnit:'shares'},prior,scenario.expected.desiredShares,f.fixed.lotSize,{maxParticipationPct:f.fixed.maxParticipationPct});
    const evidence={...f.sizeEvidenceTemplate,evidenceId:`dtl40-${scenario.id}-${arm.id}`,valueYuan:arm.assumedTotalMarketCapYuan};
    const normalized=normalizeSizeEvidence(evidence,{symbol:f.symbol,tradeDate:evidence.tradeDate,signalAt:f.asOf,provider:evidence.source,datasetId:evidence.datasetId});
    const row={scenarioId:scenario.id,assumptionArm:arm,assumptionLabelOnly:true,synthetic:true,
     originalInput:input,originalInputSha256:sha(json(input)),originalOutput:output,
     originalOutputSha256:sha(json(output)),executionCapacityInput:{requested:scenario.expected.desiredShares,lotSize:f.fixed.lotSize,maxParticipationPct:f.fixed.maxParticipationPct},
     executionCapacityOutput:direct,sizeEvidence:evidence,sizeNormalization:normalized,
     estimatedSharesMeaning:'unverified hypothetical quantity upper bound; no execution/affordability certification'};
    result.rows.push(row); // Preserve actual values before any assertion can fail.
    assert.equal(output.status,'estimated-unverified');assert.equal(output.canTrade,false);assert.equal(output.writesAccount,false);
    assert.equal(output.rows.length,1);const x=output.rows[0];
    assert.equal(x.desiredShares,scenario.expected.desiredShares);assert.equal(x.estimatedShares,scenario.expected.estimatedShares);
    assert.equal(direct.shares,scenario.expected.estimatedShares);assert.equal(normalized,null);
    for(const key of moneyKeys)assert.ok(Math.abs(x[key]-scenario.expected[key])<=f.numericComparison.originalRoundedMoneyAbsoluteTolerance,`${scenario.id}/${key}: actual=${x[key]}, expected=${scenario.expected[key]}`);
    assert.equal(x.estimatedNetReturn,null);
    originals.push({input,output,direct});
   }
   const comparisons={scenarioId:scenario.id,arms:3,sizeLabelOnlyEqual:false,marketLabelOnlyEqual:false};
   result.comparisons.push(comparisons);
   assert.deepEqual(originals[0],originals[1]);comparisons.sizeLabelOnlyEqual=true;
   assert.deepEqual(originals[0],originals[2]);comparisons.marketLabelOnlyEqual=true;
  }
  result.status='completed-limited-mechanism-only';
  result.scopeLimits=['Outer labels are not model inputs; equality cannot establish that real size/market state has no effect.',
   'Artificial cap is rejected by the original normalizer; no original PIT partition/certified provider has been manufactured.',
   'capacityScenarios capitalLevels are order budgets, not stock size. Liquidity co-scaling cannot identify an independent size effect.',
   'Prior historical API role is constructed. Original capacity accepts preserved synthetic flags; this is not vendor data or a production eligibility assertion.',
   'No feeEstimator is supplied; high quantity estimate requires 5500 extra cash buffer, so quantity completion is not affordable actual fill.',
   'No fresh T+1/limit/suspension/exit study or PnL/statistical advantage claim. Original40.a whole-condition not pre-signed.'];
 }catch(e){result.status='failed-preserved';result.failure={name:e.name,message:e.message,stack:e.stack};}
 result.loadedPublicModules=Object.keys(require.cache).filter(p=>p.startsWith(ROOT+path.sep)).sort().map(p=>({path:path.relative(ROOT,p),bytes:fs.statSync(p).size,sha256:sha(fs.readFileSync(p))}));
 const b=Buffer.from(JSON.stringify(result,null,2)+'\n');fs.writeFileSync(path.join(privateDir,'result.json'),b,{flag:'wx',mode:0o600});
 process.stdout.write(b);process.exitCode=result.failure?1:0;
}
if(require.main===module){
 if(process.argv.length!==4||process.argv[2]!=='--child-only'||process.env.DTL40_CHILD_AUTHORIZED!=='exact-review-receipt-verified')throw Error('No business entry without separately approved bounded launcher');
 group(process.argv[3]);
}
