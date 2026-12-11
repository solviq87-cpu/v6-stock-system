'use strict';
// DTL80 40/36/46/75/76: archived real volumes + hypothetical requests.
// Offline descriptive constraints only: no strategies, orders, accounts or returns.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../../..'),output=__dirname;
const {readBoundedEvidenceBytes}=require(path.join(root,'V6_BO/src/core/bounded-evidence-json'));
const modelPath='V6_BO/src/core/execution-risk.js',model=require(path.join(root,modelPath));
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),digest=x=>sha(JSON.stringify(x));
const read=relative=>readBoundedEvidenceBytes(path.join(root,relative),{maxBytes:1024*1024}).raw;
const base='docs/validation/fayo-intelligence-quality-20261130/live-intake';
const protocol={version:'dtl80-capacity-descriptive-v1',participationPct:[0.1,1,5],requestedShares:[10000,100000,1000000],lotSize:100,
 quantiles:'nearest-rank: sorted[ceil(p*n)-1], p=0 uses minimum',baseline:'same requests without a participation cap; mathematical reference, not feasible execution',
 pairRule:'each provided bar except last supplies prior volume for the next provided date; exchange-session completeness not certified',
 amountDiagnostic:{requestedShares:10000,participationPct:1,minPriorTurnoverCny:1,purpose:'missing-input handling only, not a production threshold'},
 randomSeed:{status:'not-applicable',reason:'no random draws or fitting'},strategyRulesChanged:false};
function inputs(){
 const index=JSON.parse(read(base+'/ARCHIVE_INDEX.json')),entry=index.items.find(x=>x.path==='archive/000001.json.gz');
 const compressed=read(base+'/'+entry.path);assert.equal(sha(compressed),entry.compressedSha256);
 const raw=zlib.gunzipSync(compressed,{maxOutputLength:entry.originalBytes+1});assert.equal(raw.length,entry.originalBytes);assert.equal(sha(raw),entry.sha256);
 const event=JSON.parse(raw),receipt=JSON.parse(read(base+'/receipt.json')),consumer=JSON.parse(read(base+'/consumer-receipt.json'));
 const packet=read(base+'/history-response.json');assert.equal(sha(packet),receipt.history.rawHash);assert.equal(sha(packet),index.items.find(x=>x.path==='history-response.json').sha256);
 assert.equal(event.hash,consumer.runId);assert.equal(event.kind,'analysis');assert.equal(event.data.symbol,'600000');assert.equal(event.data.provider,'tencent');
 assert.equal(event.data.priceBasis,'unadjusted');assert.equal(event.data.bars.length,120);assert.equal(receipt.history.units.volume,'shares');assert.equal(receipt.history.units.volumeMultiplier,100);
 const rows=JSON.parse(packet).data.sh600000.day,byDate=new Map(rows.map(r=>[r[0],r]));assert.equal(rows.length,120);
 for(const bar of event.data.bars){
  const r=byDate.get(bar.date);assert.ok(r);assert.equal(bar.volume,Number(r[5])*100);assert.ok(Number.isSafeInteger(bar.volume)&&bar.volume>=0);
  assert.equal(bar.knownAt,receipt.history.retrievedAt);assert.equal(Object.hasOwn(bar,'amount'),false);
  for(const [key,i] of [['open',1],['close',2],['high',3],['low',4]])assert.equal(bar[key],Number(r[i]));
 }
 const sinaPath='docs/validation/fayo-strategy-comparison-20261128/source-receipt.json',sinaBytes=read(sinaPath),sina=JSON.parse(sinaBytes);
 assert.equal(sina.units.volume,'shares');assert.equal(sina.units.volumeMultiplier,1);assert.equal(sina.stock.symbol,'600000');assert.equal(sina.priceBasis,'unadjusted');
 const sinaRaw=Buffer.from(sina.rawEvidence.data,'base64');assert.equal(sha(sinaRaw),sina.rawHash);assert.equal(sha(sinaRaw),sina.rawEvidence.sha256);
 const sinaRows=JSON.parse(sinaRaw).result.data,sinaMap=new Map(sina.stock.bars.map(b=>[b.date,b]));
 for(const r of sinaRows){const b=sinaMap.get(r.day);assert.ok(b);assert.equal(b.volume,Number(r.volume));assert.equal(b.knownAt,sina.retrievedAt);}
 return {event,receipt,sina,sinaMap,sourceFiles:[
  {path:base+'/'+entry.path,sha256:sha(compressed),uncompressedSha256:sha(raw)},
  {path:base+'/history-response.json',sha256:sha(packet)},
  {path:base+'/receipt.json',sha256:sha(read(base+'/receipt.json'))},
  {path:base+'/consumer-receipt.json',sha256:sha(read(base+'/consumer-receipt.json'))},
  {path:sinaPath,sha256:sha(sinaBytes),rawResponseSha256:sha(sinaRaw)}]};
}
function quantiles(values){const a=[...values].sort((a,b)=>a-b),at=p=>a[Math.max(0,Math.ceil(p*a.length)-1)];return {min:a[0],p25:at(.25),median:at(.5),p75:at(.75),max:a.at(-1)};}
function analyze(input){
 const bars=input.event.data.bars,pairs=bars.slice(0,-1).map((prior,i)=>({prior,nextDate:bars[i+1].date})),stock={volumeUnit:input.receipt.history.units.volume};
 const cells=[],precision=[];
 for(const pct of protocol.participationPct)for(const requested of protocol.requestedShares){
  const series=pairs.map(({prior,nextDate})=>{const out=model.executionCapacity(stock,prior,requested,protocol.lotSize,{maxParticipationPct:pct});assert.ok(out.reason===null||out.reason==='前日流动性参与率限制');return {priorDate:prior.date,referenceDate:nextDate,allowedShares:out.shares,reason:out.reason};});
  const totalAllowedShares=series.reduce((n,r)=>n+r.allowedShares,0),full=series.filter(r=>r.allowedShares===requested).length;
  cells.push({participationPct:pct,requestedShares:requested,pairs:series.length,fullModelRequests:full,limitedModelRequests:series.length-full,zeroModelCapacity:series.filter(r=>r.allowedShares===0).length,totalAllowedShares,allowedShareQuantiles:quantiles(series.map(r=>r.allowedShares)),seriesFingerprint:digest(series)});
  const alternate=pairs.map(({prior,nextDate},i)=>{const b=input.sinaMap.get(prior.date);assert.ok(b);const out=model.executionCapacity({volumeUnit:input.sina.units.volume},b,requested,protocol.lotSize,{maxParticipationPct:pct});return {priorDate:prior.date,referenceDate:nextDate,allowedShares:out.shares,reason:out.reason};});
  const deltas=series.map((r,i)=>r.allowedShares-alternate[i].allowedShares);
  precision.push({participationPct:pct,requestedShares:requested,comparedPairs:series.length,differentAllowedShares:deltas.filter(d=>d!==0).length,tencentHigher:deltas.filter(d=>d>0).length,tencentLower:deltas.filter(d=>d<0).length,maxAbsoluteDifferenceShares:Math.max(...deltas.map(Math.abs)),sinaSeriesFingerprint:digest(alternate)});
 }
 const amount=pairs.map(({prior})=>model.executionCapacity(stock,prior,protocol.amountDiagnostic.requestedShares,protocol.lotSize,{maxParticipationPct:1,minPriorTurnover:1}));
 assert.ok(amount.every(r=>r.shares===0&&r.reason==='前日成交额不足或未知'));
 const volumeDeltas=pairs.map(({prior})=>prior.volume-input.sinaMap.get(prior.date).volume);
 const baseline=protocol.requestedShares.map(requested=>({requestedShares:requested,pairs:pairs.length,totalAllowedShares:pairs.reduce((n,{prior})=>n+model.executionCapacity(stock,prior,requested,100,{}).shares,0),status:'uncapped-model-reference-not-execution-evidence'}));
 return {pairs,cells,baseline,precision,volumeSourceComparison:{comparedDates:pairs.length,unequalVolumes:volumeDeltas.filter(d=>d!==0).length,absoluteDifferenceShares:quantiles(volumeDeltas.map(Math.abs)),causalAttribution:'unknown; two vendors and quantization differ; not an independence or accuracy certificate'},
 amountGate:{state:'missing',providedAmountRows:0,rowsWithUnknownAmount:pairs.length,observedTurnoverCny:null,primitiveZeroShares:pairs.length,interpretation:'source omits amount; zero primitive allowance is missing evidence, not observed zero turnover or a market-risk failure'}};
}
function makeResult(input,a){
 const implementationSha256=sha(read(modelPath)),studySha256=sha(fs.readFileSync(__filename));
 const source={symbol:'600000',provider:'tencent',status:input.event.data.sourceStatus,runId:input.event.hash,sourceFiles:input.sourceFiles,
  firstKnownAt:input.receipt.history.retrievedAt,analysisRecordedAt:input.event.recordedAt,originalResearchCutoff:input.event.data.asOf,supplierTimestamp:null,supplierFinalityConfirmed:false,
  priceBasis:input.event.data.priceBasis,from:input.event.data.bars[0].date,through:input.event.data.bars.at(-1).date,units:input.receipt.history.units,license:{status:'unknown-not-certified',basis:'existing user-authorized local archived public-source research; this study makes no new acquisition and republishes derived aggregates only',commercialOrContinuousUseAuthorized:null},
  secondary:{provider:'sina',firstKnownAt:input.sina.retrievedAt,sourceTimestamp:null,priceBasis:input.sina.priceBasis,providedBars:input.sina.stock.bars.length,from:input.sina.stock.bars[0].date,through:input.sina.stock.bars.at(-1).date,units:input.sina.units,supplierFinalityConfirmed:false}};
 const sample={providedBars:120,usedPriorBars:119,adjacentProvidedDatePairs:119,priorFrom:a.pairs[0].prior.date,priorThrough:a.pairs.at(-1).prior.date,referenceFrom:a.pairs[0].nextDate,referenceThrough:a.pairs.at(-1).nextDate,securities:1,exchangeSessionsExpected:null,sessionCoverageCertified:false,independentMatureEffectSamples:0,decemberBars:0};
 const method={version:protocol.version,implementationPath:modelPath,implementationSha256,studySha256,formula:'allowed=min(requested,floor(priorVolumeShares * participationPct / 100 / lotSize) * lotSize)',scope:'original executionCapacity function, one constraint only; no price simulation or return calculation'};
 const payload={protocol,source,sample,method,cells:a.cells,baseline:a.baseline,sourcePrecisionComparison:a.precision,volumeSourceComparison:a.volumeSourceComparison,amountGate:a.amountGate};
 const conclusion='历史成交量的模型参与率约束会随假设委托规模改变允许股数；这不是实际成交率、策略机会或收益。';
 const contract=[
  ['名称','observed','原80条容量条件推演：单股真实归档日线与假设委托'],['目的','observed','量化原参与率约束的敏感性，不判断策略胜负'],['研究对象','observed','600000单股、119个已有日期邻接对'],['数据来源','observed',source],['统计期间','observed',sample],['更新时间','observed',{sourceFirstKnownAt:source.firstKnownAt,calculatedAt:new Date().toISOString()}],
  ['样本范围','observed','只含所给单股窗口，不代表全市场/12月/极端行情全集'],['应有样本数','missing','缺独立完整交易日及停牌/退市覆盖证明；不把120当应有数'],['实际样本数','observed',{bars:120,pairs:119}],['有效样本数','observed','119对通过本次数值/单位核对；不是119个独立成交效果样本'],['排除样本','observed',{numericExcludedPairs:0,notProvidedSecurities:null}],['缺失数据','missing',{amount:'原档无amount',book:'无盘口队列',historicalMaster:'未认证',license:'未认证持续用途'}],
  ['研究方法','observed',method],['计算口径','observed',protocol],['对照基准','observed','同一请求的无参与率上限数学参照；另保新浪同日期来源敏感性，不是真实可执行基准'],['公式及版本','observed',method],['当前结果','observed',a.cells],['历史分布','observed','仅本窗口允许股数的nearest-rank分位；无策略收益分布'],['统计不确定性','sample-insufficient','单股单窗、供应商精度/修订未知；无概率校准或独立效果区间'],['支持证据','observed','原包/档案/收据hash、原函数；独立Python回执须绑定本结果正文摘要后另验'],['反对证据','observed','无当日盘口；前日成交量不能保证次日成交；跨源差异不等于某一源错误'],['未知部分','missing','真实可成交、完整历史状态、真实佣金滑点、授权持续使用'],
  ['成功案例','not-applicable','没有事前策略成功标准或成熟账户效果'],['失败案例','not-applicable','受限模型请求不是失败交易；原数据不足不删除'],['通俗结论','observed',conclusion],['适用场景','observed','归档后复核数量约束、订单规模敏感性与数据单位审查'],['不适用场景','not-applicable','历史实盘战绩、当前市场风险、策略排名/晋级、买卖建议'],['已知局限','observed','真实日线+假设委托的事后条件推演；原knownAt保留，不能回填成历史决策可知'],['后续验证','unrun','获取合法独立多证券/多时期及真实执行状态/金额、明确许可后沿原入口复评'],['修订记录','observed','Git历史与输入/实现/结果/独立回执摘要绑定；不覆盖原始源档案']
 ].map(([name,state,value],i)=>({field:i+1,name,state,value}));
 return {schemaVersion:1,researchId:'DTL80-40-capacity',classification:'real-archived-volumes-plus-hypothetical-requests-retrospective-constraint-study',resultFingerprint:digest(payload),...payload,
 calculatedAt:new Date().toISOString(),environment:{node:process.version,platform:process.platform,arch:process.arch},displayContract:{version:'qs-research-result-contract-v1',adaptation:'dtl80-capacity-descriptive-v1',sourceContract:'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7613735314',independentVerification:{state:'external-receipt-required-not-inline-certification',receipt:'capacity-independent.json',requireResultBodySha256Match:true},stateMeanings:{observed:'已实际计算或观察的描述性结果',zero:'真实零计数须限定本输入口径',missing:'缺失', 'sample-insufficient':'样本不足',immature:'未成熟',unrun:'未运行',failed:'失败','not-applicable':'不适用'},fields:contract},
 canTrade:false,canNotify:false,canTrain:false,rankingAuthorized:false,executionCertified:false,verifiedLive:false,productionWeightsChanged:false};
}
function render(){
 const resultBytes=fs.readFileSync(path.join(output,'capacity-result.json')),result=JSON.parse(resultBytes),receipt=JSON.parse(fs.readFileSync(path.join(output,'capacity-independent.json')));
 assert.equal(receipt.resultSha256,sha(resultBytes));assert.equal(receipt.resultFingerprint,result.resultFingerprint);assert.equal(receipt.status,'matched');assert.equal(receipt.mismatches.length,0);
 assert.equal(result.method.studySha256,sha(fs.readFileSync(__filename)));assert.equal(result.method.implementationSha256,sha(read(modelPath)));assert.equal(receipt.independentScriptSha256,sha(fs.readFileSync(path.join(output,'verify-capacity.py'))));
 const table=result.cells.map(c=>`|${c.participationPct}%|${(c.requestedShares/10000).toLocaleString('zh-CN')}万股|${c.fullModelRequests}|${c.limitedModelRequests}|${c.allowedShareQuantiles.median.toLocaleString('zh-CN')}股|`).join('\n');
 const changed=result.sourcePrecisionComparison.reduce((n,c)=>n+c.differentAllowedShares,0);
 const md=`# 真实日线中的数量约束：委托放大后，模型允许量如何变化？\n\n${result.sample.priorFrom}至${result.sample.referenceThrough}的600000单股归档，120根日线组成119个已有日期邻接对。下表复用原参与率约束，**真实公开来源归档数值＋假设委托，仅作事后条件推演**；足额和受限都是模型数量结果，不是实际成交、股票推荐、胜率或收益。\n\n|假设参与率|每次假设请求|模型足额对数/119|模型受限对数/119|模型允许量中位数|\n|---|---:|---:|---:|---:|\n${table}\n\n100股按本研究假设作为一手；参与率分别为0.1%、1%、5%，请求固定为1万、10万、100万股。每对只把上一条原日线成交量传给原executionCapacity，不使用下一条成交量。未提供独立完整日历证据，因此“邻接对”不冒称完整连续交易日。原收据时间均保留，没有把事后取得的历史改为当时已知。\n\n**金额缺失与风险失败分开。** 原档119个前序日线都没有amount。额外金额输入检查因此为“缺失/未知”，不是观察到零成交额，也不是119次市场风险失败。无参与率上限仅是数学参照：每个假设请求全部允许，不代表真实可成交。\n\n**来源精度也保留反证。** 原腾讯包以手提供成交量，原适配器×100转股；新浪原档以股提供。按同119个前序日期对照，9组共${changed}个约束结果不同；原成交量有${result.volumeSourceComparison.unequalVolumes}个日期数值不同，差异计数、分位和序列摘要保存在结构化结果。不能把差异都归因于单位，也不能据一致认证独立来源。\n\n本研究原始来源是腾讯2026-11-30已封存公开研究事件；首次取得${new Date(result.source.firstKnownAt).toISOString()}，不是今天采集，也没有12月日线。原包、事件、收据、单位与实现摘要见[结构化结果](capacity-result.json)。原来源许可、供应商定稿、公司行为、历史证券名册和全市场覆盖未独立认证；本次没有增加采集或复制原行情行。\n\n独立Python从原档以精确整数比例计算全部容量、计数、分位和序列摘要，与JS原函数输出一致（${receipt.checkedModelRows}行主约束、${receipt.checkedSourceComparisonRows}行来源对照）；[回执](capacity-independent.json)绑定本次结果正文SHA256。此复核证明给定输入的算式一致，不认证供应商事实或真实成交。单股单窗、无盘口/排队/当日冲击，不能外推市场规律。成功/失败交易案例与随机种子均不适用；独立成熟效果样本0。\n\n可复现（仓库根目录，现有Node和Python标准库，无新增依赖）：\n\n\`\`\`sh\nnode V6_BO/docs/validation/digital-twin-20261211/capacity-study.cjs\npython3 V6_BO/docs/validation/digital-twin-20261211/verify-capacity.py\nnode V6_BO/docs/validation/digital-twin-20261211/capacity-study.cjs --render\n\`\`\`\n\n30字段适用合同、未知/不适用原因、支持与反对证据、适用范围及后验条件均在结构化结果的displayContract中，供D沿原展示入口复用；本页没有新建工作台或正式接线。后续只在取得合法独立多证券/时期、真实金额/状态与执行证据后复评，不改变正式参数或策略。不部署、不外发、不交易、零新增费用。\n`;
 fs.writeFileSync(path.join(output,'CAPACITY.md'),md);return {rendered:'CAPACITY.md',resultFingerprint:result.resultFingerprint};
}
if(require.main===module){try{if(process.argv.length===3&&process.argv[2]==='--render')console.log(JSON.stringify(render()));else{assert.equal(process.argv.length,2);const data=inputs(),result=makeResult(data,analyze(data));fs.writeFileSync(path.join(output,'capacity-result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({resultFingerprint:result.resultFingerprint,pairs:result.sample.adjacentProvidedDatePairs,cells:result.cells.length}));}}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={inputs,analyze,makeResult,render};
