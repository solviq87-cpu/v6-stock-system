'use strict';
// Original DTL64: in-memory fault probes of existing gates, never a new admission engine.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const args=process.argv.slice(2);assert.ok(args.length===0||(args.length===2&&args[0]==='--run-id'&&/^[a-zA-Z0-9][a-zA-Z0-9-]{0,39}$/.test(args[1])),'use --run-id new-unique-id');
const runId=args[1]||null,prefix='data-contamination'+(runId?'-'+runId:''),reportName='DATA_CONTAMINATION'+(runId?'-'+runId:'')+'.md';
for(const name of [prefix+'-result.json',reportName])assert.equal(fs.existsSync(path.join(__dirname,name)),false,'existing evidence must not be overwritten; choose a new --run-id');
const root=path.resolve(__dirname,'../../../..'),sha=x=>crypto.createHash('sha256').update(x).digest('hex'),hash=x=>sha(JSON.stringify(x));
const {readBoundedEvidenceBytes}=require(path.join(root,'V6_BO/src/core/bounded-evidence-json'));
const read=p=>readBoundedEvidenceBytes(path.join(root,p),{maxBytes:1024*1024}).raw;
const files={structure:'V6_BO/src/core/historical-validation.js',clock:'V6_BO/src/strategy/model-evidence-clock.js',basis:'V6_BO/src/core/historical-execution-price-basis.js',capacity:'V6_BO/src/core/execution-risk.js'};
const {validateDataset,assertAdmissibleHistoricalEvidence}=require(path.join(root,files.structure)),{dailyModelClock,clockFields}=require(path.join(root,files.clock)),{assertUnadjustedExecutionPriceBasis}=require(path.join(root,files.basis)),{executionCapacity}=require(path.join(root,files.capacity));
const base='docs/validation/fayo-intelligence-quality-20261130/live-intake',index=JSON.parse(read(base+'/ARCHIVE_INDEX.json')),entry=index.items.find(x=>x.path==='archive/000001.json.gz'),compressed=read(base+'/'+entry.path);
assert.equal(sha(compressed),entry.compressedSha256);const raw=zlib.gunzipSync(compressed,{maxOutputLength:entry.originalBytes+1});assert.equal(raw.length,entry.originalBytes);assert.equal(sha(raw),entry.sha256);
const event=JSON.parse(raw),receiptBytes=read(base+'/receipt.json'),receipt=JSON.parse(receiptBytes);assert.equal(event.data.bars.length,120);assert.equal(receipt.history.units.volume,'shares');assert.ok(event.data.bars.every(b=>b.knownAt===receipt.history.retrievedAt));
const original={source:'imported',provider:event.data.provider,datasetId:event.hash,asOf:event.data.bars.at(-1).date,priceBasis:'unadjusted',stocks:[{symbol:event.data.symbol,volumeUnit:'shares',bars:event.data.bars}]},cutoff=receipt.history.retrievedAt;
const protocols=[
 ['baseline','未改动归档，仅检查原门禁',()=>{}],
 ['missing-local-clock','删除首根全部时点字段',d=>{for(const k of clockFields)delete d.stocks[0].bars[0][k];}],
 ['null-local-clock','首根明确未知knownAt',d=>{d.stocks[0].bars[0].knownAt=null;}],
 ['not-yet-received','在最后提供日期收盘时检查原收件，保持时点原值',()=>{},Date.parse(original.asOf+'T15:00:00+08:00')],
 ['incomplete-bar','首根明确未闭合',d=>{d.stocks[0].bars[0].complete=false;}],
 ['unreceived-revision','首根修订晚于全部原收件',d=>{d.stocks[0].bars[0].revisedAt=cutoff+1;}],
 ['declared-lots','容量输入声明手而不是股',d=>{d.stocks[0].volumeUnit='lots';}],
 ['missing-volume-unit','删除容量输入的单位声明',d=>{delete d.stocks[0].volumeUnit;}],
 ['adjusted-execution','股票声明qfq执行价格',d=>{d.stocks[0].priceBasis='qfq';}],
 ['duplicate-security','重复相同证券',d=>{d.stocks.push(structuredClone(d.stocks[0]));}],
 ['impossible-price','首根high低于close',d=>{d.stocks[0].bars[0].high=0;}],
 ['fractional-shares','首根股数变成小数',d=>{d.stocks[0].bars[0].volume+=0.5;}],
 ['duplicate-date','第二根日期重复首根',d=>{d.stocks[0].bars[1].date=d.stocks[0].bars[0].date;}],
 ['numeric-unit-lie','所有成交量乘100但仍谎称股；检查不能凭数值认证单位',d=>{d.stocks[0].bars.forEach(b=>{b.volume*=100;});}],
 ['retracted-bar','首根撤回标记',d=>{d.stocks[0].bars[0].retracted=true;}]
];
function probe(fn,expected){try{const x=fn();return {status:'passed',value:x};}catch(e){return {status:e.name==='Error'&&expected&&expected.test(e.message)?'rejected':'unexpected-exception',errorType:e.name,message:e.message};}}
const originalFingerprint=hash(original);
const startedAt=new Date().toISOString();const cases=protocols.map(([id,description,mutate,at])=>{const d=structuredClone(original);mutate(d);const clockCutoff=at??cutoff,clocks=d.stocks[0].bars.map(b=>dailyModelClock(b));return {id,description,inputSha256:hash(d),cutoff:clockCutoff,structure:probe(()=>validateDataset(d),/^(股票代码无效或重复:|600000 第\d+条OHLCV无效|日期非递增)/),declaredEvidence:probe(()=>{assertAdmissibleHistoricalEvidence(d);return 'no-explicit-adverse-evidence';},/^历史行情冲突、失效或未闭合证据:/),executionBasis:probe(()=>assertUnadjustedExecutionPriceBasis(d),/^历史模拟成交必须使用未复权价格：/),clock:{visibleBars:clocks.filter(t=>Number.isFinite(t)&&t<=clockCutoff).length,unavailableClockBars:clocks.filter(t=>!Number.isFinite(t)).length,futureClockBars:clocks.filter(t=>Number.isFinite(t)&&t>clockCutoff).length,totalBars:clocks.length},capacity:probe(()=>executionCapacity(d.stocks[0],d.stocks[0].bars[0],100000,100,{maxParticipationPct:0.1}))};});
assert.equal(hash(original),originalFingerprint);
const unexpectedExceptions=cases.flatMap(c=>['structure','declaredEvidence','executionBasis','capacity'].filter(k=>c[k].status==='unexpected-exception').map(gate=>({case:c.id,gate,...c[gate]})));
const body={runId,unexpectedExceptions,schemaVersion:'dtl64-data-contamination-v1',originalItems:[64,5,75,78],kind:'synthetic-contamination-of-real-archive',marketExperimentCompleted:false,productionCertification:false,canTrade:false,canNotify:false,source:{provider:event.data.provider,symbol:event.data.symbol,from:event.data.bars[0].date,through:event.data.bars.at(-1).date,bars:120,firstKnownAt:cutoff,archivePath:base+'/'+entry.path,compressedSha256:sha(compressed),uncompressedSha256:sha(raw),receiptPath:base+'/receipt.json',receiptSha256:sha(receiptBytes),externalFinalityAndLicenseCertified:false},protocol:{version:'dtl64-gate-probe-v1',cases:protocols.map(([id,description])=>({id,description})),cutoffBasis:'original first receipt, except explicit old-close test',requestShares:100000,participationPct:0.1,lotSize:100,randomSeed:'not-applicable',note:'Each gate is measured separately; this diagnostic does not authorize admission, invent missing clocks, or claim all invalid data is detectable.'},implementationFiles:Object.entries(files).map(([gate,p])=>({gate,path:p,sha256:sha(read(p))})),scriptSha256:sha(fs.readFileSync(__filename)),cases};
const result={...body,resultSha256:hash(body)};fs.writeFileSync(path.join(__dirname,prefix+'-result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
const gateFailure=c=>c.structure.status==='rejected'||c.declaredEvidence.status==='rejected'||c.executionBasis.status==='rejected'||c.clock.visibleBars<c.clock.totalBars||(c.capacity.status==='passed'&&c.capacity.value.shares===0);
const faults=cases.filter(c=>c.id!=='baseline'),challenged=faults.filter(gateFailure).length;
const md=['# 数据污染：原门禁分层实测','',
'原DTL64接续05/75/78；本轮为真实归档内存副本的**合成污染实验**，不是历史市场失败率、生产事故或收益。唯一协调仍为[共享#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)。', '',
'真实底本：Tencent 600000未复权120根（2026-06-05至11-30），保留11月30日原首次收件时间。原压缩/正文哈希均核对；只改变内存副本，原档不写入。计算由原断网内核包装运行，回执见['+prefix+'-run-receipt.json]('+prefix+'-run-receipt.json)。', '',
'## 实际结果','',
'1个未改动参考加14种合成扰动，共15次。'+challenged+'/14种扰动在所测至少一层出现拒绝、当时不可用或零容量；这是这一组指定输入的观察，不能外推检测率。结构、证据、价格口径、时点和容量逐层记录，任何一层通过都不等于正式准入。', '',
'|扰动|结构|明确负面证据|执行价格口径|时点可用根数|原容量股数|','|---|---|---|---|---|---|'];
const cn=x=>x==='passed'?'通过该层':x==='rejected'?'拒绝':'未预期异常（不计保护成功）';
for(const c of cases)md.push('|'+[c.description,cn(c.structure.status),cn(c.declaredEvidence.status),cn(c.executionBasis.status),c.clock.visibleBars+'/'+c.clock.totalBars,c.capacity.status==='passed'?c.capacity.value.shares:'输入异常'].join('|')+'|');
md.push('', '## 可以得出的结论', '',
'- 未改动归档在原收件后120根时点可用；以11月30日历史收盘为决策截面，则120根都还未收到，可用为0。这是当时不可知，不是市场零信号。',
'- 结构检查不能代替时点、撤回或复权门禁；缺时点、未收到修订的首根只被时点层排除。错误单位和明确未知单位被容量层归零，含义是缺证据而不是市场无流动性。',
'- 将成交量乘100仍谎称“股”，所测四类证据/结构门禁无法仅凭数值识破，首日假设10万股委托的容量上界从74500变为100000。原容量研究的原响应哈希和单位转换核验因此是必要前提；本实验不宣称真实供应商发生了该污染。',
'- 各层原函数只回答自己的问题；未新建统一放行器，不修改策略或门禁。不把这个局部实验签为64整条、复合故障或全系统抗污染验收。', '',
'## 复现与证据', '',
'运行原隔离包装：', '', '```sh', 'env -u V6_OPTIONAL_RESEARCH_FILE python3 V6_BO/tests/helpers/deny-network-connect.py node --max-old-space-size=256 V6_BO/docs/validation/digital-twin-20261211/data-contamination-study.cjs --run-id another-unique-id','```', '',
'完整逐层返回值、输入hash、原实现hash、原底本身份和结果体指纹见['+prefix+'-result.json]('+prefix+'-result.json)；当前结果体指纹为`'+result.resultSha256+'`。这是离线诊断，无网络、正式信号、真实账户、通知或收益；不新增付费服务。','');
fs.writeFileSync(path.join(__dirname,reportName),md.join('\n'),{flag:'wx'});
console.log(JSON.stringify({startedAt,finishedAt:new Date().toISOString(),cases:cases.length,resultSha256:result.resultSha256,outcomes:cases.map(c=>({id:c.id,structure:c.structure.status,evidence:c.declaredEvidence.status,basis:c.executionBasis.status,visible:c.clock.visibleBars,capacity:c.capacity.value||c.capacity.status}))}));

if(unexpectedExceptions.length){console.error('Unexpected exceptions preserved; not counted as gate protection');process.exitCode=1;}
