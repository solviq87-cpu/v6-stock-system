'use strict';
// Thin four-stock adapter of the original six-definition risk study.
// Never require the old top-level risk-pattern-window.cjs: it would run 600000.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'../../../../..'),HERE=__dirname;
const {readBoundedJsonEvidence,readBoundedEvidenceBytes}=require(path.join(ROOT,'V6_BO/src/core/bounded-evidence-json'));
const {verifyHistoryReceipt}=require(path.join(ROOT,'V6_BO/src/core/history-receipt-projection'));
const {validateSourceCommit}=require(path.join(ROOT,'V6_BO/docs/validation/digital-twin-20261211/daily-archive-study.cjs'));
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const H=[1,3,5,10,20],STATES=['matched','not_matched','insufficient_data'];
const SPEC=[['candle/dark-cloud',5,'bearish'],['pattern/shooting-star',7,'bearish'],['volume/upper-shadow',20,'bearish'],['pattern/breakdown20-volume',21,'bearish'],['pattern/heavy-distribution',21,'bearish'],['pattern/support-stabilization',21,'bullish']];
const LIBRARY_IDS={'shooting_star':'pattern/shooting-star','breakdown20_volume':'pattern/breakdown20-volume','heavy_distribution':'pattern/heavy-distribution','support_stabilization':'pattern/support-stabilization'};
function guard(plan,sourceCommit,approvedPlanSha){
 validateSourceCommit(sourceCommit); // Existing current-HEAD/full public-corpus guard, not a market computation.
 const planPath=path.relative(ROOT,path.join(HERE,'plan.json')).split(path.sep).join('/');
 for(const r of [...plan.sources,...plan.tools,{path:planPath,sha256:approvedPlanSha}]){
  const file=path.join(ROOT,r.path),raw=readBoundedEvidenceBytes(file,{maxBytes:2*1024*1024}).raw;
  assert.equal(sha(raw),r.sha256,'prepared source/tool changed: '+r.path);
  const historical=execFileSync('git',['show',sourceCommit+':'+r.path],{cwd:ROOT,maxBuffer:2*1024*1024,stdio:['ignore','pipe','ignore']});
  assert.ok(raw.equals(historical),'committed execution source differs: '+r.path);
 }
}
function stats(xs){const v=[...xs].sort((a,b)=>a-b),n=v.length;return {n,up:v.filter(x=>x>0).length,down:v.filter(x=>x<0).length,flat:v.filter(x=>x===0).length,meanPct:n?v.reduce((s,x)=>s+x,0)/n:null,medianPct:n?(n%2?v[(n-1)/2]:(v[n/2-1]+v[n/2])/2):null,minPct:n?v[0]:null,maxPct:n?v.at(-1):null};}
async function main([symbol,inputFile,labelFile,output,sourceCommit,approvedPlanSha]){
 assert.equal(arguments[0].length,6,'symbol input labels new-output committed-source approved-plan-sha required');
 assert.match(approvedPlanSha,/^[a-f0-9]{64}$/);
 const capturedPlan=readBoundedJsonEvidence(path.join(HERE,'plan.json'),{maxBytes:1024*1024});assert.equal(sha(capturedPlan.raw),approvedPlanSha);const plan=capturedPlan.data;
 const pin=plan.inputs.find(x=>x.symbol===symbol);assert.ok(pin,'only four predeclared non600000 stocks allowed');guard(plan,sourceCommit,approvedPlanSha);
 const start=Date.now(),input=readBoundedJsonEvidence(inputFile,{maxBytes:30*1024*1024}),label=readBoundedJsonEvidence(labelFile,{maxBytes:30*1024*1024});
 assert.equal(sha(input.raw),pin.inputReceiptSha256);assert.equal(sha(label.raw),pin.labelResultSha256);
 const d=input.data,prior=label.data,bars=d.stock?.bars;
 assert.equal(d.stock.symbol,symbol);assert.equal(d.provider,'tencent');assert.equal(d.status,'observed-unverified');assert.equal(d.priceBasis,'unadjusted');assert.equal(d.researchOnly,true);assert.equal(d.canTrade,false);assert.equal(d.canNotify,false);
 assert.equal(d.retrievedAt,pin.firstKnownAt);assert.ok(start>=d.retrievedAt);assert.equal(d.rawHash,pin.rawSha256);
 assert.equal(bars.length,500);assert.equal(prior.rows.length,500);assert.equal(prior.plan.symbol,symbol);assert.equal(prior.plan.inputReceiptSha256,pin.inputReceiptSha256);assert.equal(prior.plan.providerRawSha256,pin.rawSha256);assert.equal(prior.plan.firstKnownAt,pin.firstKnownAt);assert.equal(prior.plan.sourceCommit,plan.labelSourceCommit);assert.deepEqual(prior.plan.horizons,H);
 // Same qualification as the already completed label-input study. Do not turn
 // zero-volume/invalid OHLC input into a successful not_matched observation.
 for(let i=0;i<bars.length;i++){
  const b=bars[i];assert.equal(b.knownAt,d.retrievedAt);assert.equal(prior.rows[i].date,b.date);assert.equal(prior.rows[i].sourceFirstKnownAt,b.knownAt);
  assert.ok(Number.isSafeInteger(b.volume)&&b.volume>0,'old qualified label input requires positive shares');
  assert.ok([b.open,b.high,b.low,b.close].every(x=>Number.isFinite(x)&&x>0)&&b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close),'invalid original OHLC');
  assert.deepEqual(prior.rows[i].labels.map(l=>l.horizon),H);
  for(const l of prior.rows[i].labels){
   assert.ok(['available-provided-observation','beyond-provided-window'].includes(l.state));
   if(l.state==='available-provided-observation')assert.ok(Number.isFinite(l.priceChangePct)&&typeof l.targetDate==='string');
   else{assert.equal(l.priceChangePct,null);assert.equal(l.targetDate,null);}
  }
 }
 await verifyHistoryReceipt(input.raw,{maxBytes:30*1024*1024}); // Local raw adapter replay only; no supplier/HTTP request.
 assert.ok(path.isAbsolute(output));const parent=fs.lstatSync(path.dirname(output));assert.ok(parent.isDirectory()&&!parent.isSymbolicLink());assert.equal(parent.mode&0o777,0o700);
 fs.mkdirSync(output,{mode:0o700}); // O_EXCL directory boundary; never overwrite an old case.
 const save=(n,v)=>fs.writeFileSync(path.join(output,n),typeof v==='string'?v:JSON.stringify(v,null,2)+'\n',{flag:'wx',mode:0o600});
 save('case-plan.json',{schemaVersion:1,symbol,sourceCommit,preparedPlanSha256:sha(fs.readFileSync(path.join(HERE,'plan.json'))),inputReceiptSha256:pin.inputReceiptSha256,labelResultSha256:pin.labelResultSha256,firstKnownAt:pin.firstKnownAt,spec:SPEC,horizons:H,priceLabelsRecomputed:0,oldFivePatternStudyDriverCalls:0,oldFivePatternTargetFunctionsAdditionallyCalled:0});
 const beforeBars=sha(JSON.stringify(bars)),beforeLabels=sha(JSON.stringify(prior.rows.map(r=>r.labels)));
 const A=require(path.join(ROOT,'V6_BO/analysis')),P=require(path.join(ROOT,'V6_BO/src/strategy/a-share-patterns'));
 const rows=bars.map((b,i)=>{
  const prefix=bars.slice(0,i+1),patterns=P.detectPatterns({symbol,bars:prefix}),candle=A.candlePatternOf(prefix),volume=A.volPricePattern(prefix);
  assert.ok(candle===null||candle&&Array.isArray(candle.names));assert.ok(volume===null||volume&&typeof volume==='object');
  const check=id=>{const c=patterns.checks.find(x=>x.id===id);return c?{state:c.status,requiredBars:c.requiredBars,libraryCheckId:c.id}:{state:'insufficient_data',requiredBars:SPEC.find(x=>x[0]===LIBRARY_IDS[id])[1],libraryCheckId:id,globalGateReason:patterns.reason};};
  const states=[{state:candle?candle.names.includes('乌云盖顶')?'matched':'not_matched':'insufficient_data',requiredBars:5,libraryCheckId:'乌云盖顶'},check('shooting_star'),{state:volume?volume.kind==='试盘'?'matched':'not_matched':'insufficient_data',requiredBars:20,libraryCheckId:'试盘'},check('breakdown20_volume'),check('heavy_distribution'),check('support_stabilization')];
  assert.ok(states.every(x=>STATES.includes(x.state)),'original state outside three-state contract');
  return {date:b.date,prefixLength:prefix.length,sourceFirstKnownAt:b.knownAt,prefixFingerprint:sha(JSON.stringify(prefix)),predicateStates:states.map((s,j)=>({id:SPEC[j][0],...s})),originalFunctionGate:{detectPatternsUsable:patterns.usable,reason:patterns.reason??null,candleReturned:candle!==null,volumeReturned:volume!==null},originalFunctionOutputFingerprints:{detectPatterns:sha(JSON.stringify(patterns)),candle:sha(JSON.stringify(candle)),volume:sha(JSON.stringify(volume))},reusedFiveLabels:{sourceRowDate:prior.rows[i].date,sha256:sha(JSON.stringify(prior.rows[i].labels)),count:5}};
 });
 const summaries=SPEC.map(([id,min,side])=>{
  const stateAt=i=>rows[i].predicateStates.find(x=>x.id===id).state,counts=Object.fromEntries(STATES.map(s=>[s,rows.filter((_,i)=>stateAt(i)===s).length]));
  const horizons=H.map(h=>({horizon:h,byState:Object.fromEntries(STATES.map(state=>{
   const selected=rows.map((r,i)=>({r,i})).filter(x=>stateAt(x.i)===state),labels=selected.map(x=>prior.rows[x.i].labels.find(l=>l.horizon===h)),labelStates={};for(const l of labels)labelStates[l.state]=(labelStates[l.state]||0)+1;
   return [state,{formationRows:selected.length,labelStates,...stats(labels.filter(l=>l.state==='available-provided-observation').map(l=>l.priceChangePct))}];
  }))}));
  const examples=rows.map((r,i)=>({r,i,label:prior.rows[i].labels.find(l=>l.horizon===5)})).filter(x=>stateAt(x.i)==='matched'&&x.label.state==='available-provided-observation'&&(side==='bearish'?x.label.priceChangePct>0:x.label.priceChangePct<0)).slice(0,3).map(x=>({date:x.r.date,horizon:5,priceChangePct:x.label.priceChangePct,labelState:x.label.state,meaning:side==='bearish'?'原风险形态满足后仍上涨；反方向价格观察，不认证预测错误':'原支撑形态满足后仍下跌；不利价格观察，不是已执行交易损失'}));
  return {id,side,minimumBars:min,counts,matchedDates:rows.filter((r,i)=>stateAt(i)==='matched').map(r=>r.date),horizons,oppositeDirectionT5Examples:examples};
 });
 const labelStates={};for(const row of prior.rows)for(const l of row.labels)labelStates[l.state]=(labelStates[l.state]||0)+1;
 assert.equal(labelStates['available-provided-observation'],2461);assert.equal(labelStates['beyond-provided-window'],39);
 assert.equal(sha(JSON.stringify(bars)),beforeBars,'original function mutated input bars');assert.equal(sha(JSON.stringify(prior.rows.map(r=>r.labels))),beforeLabels,'reused labels mutated');
 guard(plan,sourceCommit,approvedPlanSha);assert.equal(sha(readBoundedEvidenceBytes(inputFile,{maxBytes:30*1024*1024}).raw),pin.inputReceiptSha256);assert.equal(sha(readBoundedEvidenceBytes(labelFile,{maxBytes:30*1024*1024}).raw),pin.labelResultSha256);
 const result={schemaVersion:1,classification:'post-receipt-six-existing-risk-OHLCV-definitions-labels-reused-not-intraday-or-PIT-decision',sourceCommit,source:{provider:d.provider,symbol,priceBasis:d.priceBasis,firstKnownAt:d.retrievedAt,inputReceiptSha256:pin.inputReceiptSha256,rawSha256:pin.rawSha256,from:bars[0].date,through:bars.at(-1).date,supplierFinalityConfirmed:false,usagePermission:'private-research permission-pending'},input:{bars:500,securities:1,nameProvided:false,stAndLimitsVerified:false,amount:'unknown-original-null'},rows,summaries,labelReuse:{sourceCommit:plan.labelSourceCommit,sourceResultSha256:pin.labelResultSha256,arithmeticReceiptSha256:pin.labelArithmeticReceiptSha256,uniqueLabelSlots:2500,uniqueLabelStateCounts:labelStates,priceLabelsRecomputed:0,oldFivePatternStudyDriverCalls:0,oldFivePatternTargetFunctionsAdditionallyCalled:0},unavailable:{intradayPathAndReversal:'日线OHLC不包含实际日内时间顺序',auctionFailure:'没有原竞价回放',fundingDivergence:'没有合格资金同窗',priceLimitsAndSt:'历史状态/PIT名册与公司行为未认证'},observedAt:Date.now(),inputAndLabelMemoryUnchanged:true,newPriceLabelCalculations:0,newMarketAcquisitions:0,modelTrainingRuns:0,formalStrategyParametersChanged:false,independentPredicateVerification:false,independentMatureFormalEffectSamples:0,canTrade:false,canNotify:false};
 save('result.json',result);
 const names=['乌云盖顶','上涨后射击之星','放量上影试盘','放量跌破20日支撑','高量派发','支撑企稳'];let md=`# 证券${symbol}：原六种风险/支撑形态首次扩样\n\n500根原日线，${bars[0].date}至${bars.at(-1).date}。原firstKnownAt=${d.retrievedAt}保留；属于收件后数学描述，不是历史当时判断、实战收益或真实全市场风险。\n\n|原定义|满足|不满足|资料不足|\n|---|---:|---:|---:|\n`;
 summaries.forEach((s,i)=>{md+=`|${names[i]}|${s.counts.matched}|${s.counts.not_matched}|${s.counts.insufficient_data}|\n`;});
 md+='\n五期限直接复用93bb原结果，2461个可观察价变/39超窗null不重算；六种条件重复使用同一标签，不是新增独立样本。零、小样本、负价变、原null/无效门禁和反方向例保留。历史证券状态/公司行为/资金/分钟路径/用途许可仍未知，未训练、优化、通知或下单。\n';save('README.md',md);
 console.log(JSON.stringify({symbol,sourceCommit,counts:summaries.map(x=>({id:x.id,...x.counts})),labelReuse:result.labelReuse,canTrade:false,canNotify:false}));
}
if(require.main===module){Promise.resolve(main(process.argv.slice(2))).catch(e=>{console.error(e.stack||String(e));process.exitCode=1;});}
module.exports={main,stats};
