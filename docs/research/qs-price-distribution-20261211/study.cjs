'use strict';
// Reuse existing research calculators. No acquisition, strategy replay or writer.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../..'),plan=require('./plan.json');
const sourceDir=path.join(root,'docs/validation/fayo-intelligence-quality-20261130/live-intake');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const packed=fs.readFileSync(path.join(sourceDir,'archive/000001.json.gz'));
assert.equal(sha(packed),'5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8');
const raw=zlib.gunzipSync(packed);assert.equal(sha(raw),plan.sourceArchiveSha256);
const event=JSON.parse(raw),bars=event.data.bars,asOf=1796043998199;
assert.equal(bars.length,120);assert.equal(event.data.symbol,'600000');assert.equal(event.data.provider,'tencent');assert.equal(event.data.priceBasis,'unadjusted');
assert.equal(require(path.join(root,'V6_BO/src/strategy/feed-quality')).validateHistoricalBars(bars,{requireDates:true}).usable,true);
const {dailyModelClock}=require(path.join(root,'V6_BO/src/strategy/model-evidence-clock'));
assert.equal(bars.every(b=>dailyModelClock(b,Infinity,false)<=asOf),true,'original receipts must be available by cutoff');
const {returnDistribution}=require(path.join(root,'V6_BO/src/core/return-distribution'));
const {blockBootstrap}=require(path.join(root,'V6_BO/src/core/evolution-research-statistics'));
const {closeSequenceResearch}=require(path.join(root,'V6_BO/src/core/close-sequence-research'));
const {logRatio}=require(path.join(root,'V6_BO/src/core/high-low-spread-review'));
const observations=bars.slice(1).map((bar,i)=>({from:bars[i].date,to:bar.date,value:100*(bar.close-bars[i].close)/bars[i].close}));
const values=observations.map(x=>x.value);assert.ok(values.every(Number.isFinite));
const sorted=[...values].sort((a,b)=>a-b);
const quantile=p=>{const at=(sorted.length-1)*p,lo=Math.floor(at),weight=at-lo;return sorted[lo]*(1-weight)+sorted[Math.ceil(at)]*weight;};
const distribution=returnDistribution(sorted);
const bootstrap=plan.blockLengths.map(blockLength=>blockBootstrap(values,{seed:plan.seed,blockLength,replications:plan.replications,confidence:plan.confidence}));
assert.equal(bootstrap.every(x=>x.status==='evaluated'&&x.observations===119&&x.canTrade===false),true);
const bins=[x=>x<-5,x=>x>=-5&&x<-2,x=>x>=-2&&x<-1,x=>x>=-1&&x<0,x=>x===0,x=>x>0&&x<=1,x=>x>1&&x<=2,x=>x>2&&x<=5,x=>x>5];
const histogram=bins.map((accept,i)=>({interval:plan.histogramIntervals[i],count:values.filter(accept).length}));
assert.equal(histogram.reduce((n,row)=>n+row.count,0),119);
const logs=bars.slice(1).map((bar,i)=>logRatio(bar.close,bars[i].close));
const sequence=closeSequenceResearch(bars,logs,{symbol:'600000',source:'tencent',asOf});
const gates=sequence.status==='descriptive-only'?{status:sequence.status,firstAvailableAt:sequence.firstAvailableAt,calendarSha256:sequence.calendarSha256}:
 {status:sequence.status,reason:sequence.reason};
const result={schemaVersion:1,researchId:plan.researchId,name:'封存单股价格变化分布与均值不确定性',
 source:{symbol:'600000',provider:'tencent',priceBasis:'unadjusted',runId:event.hash,archiveSha256:sha(raw),receivedAt:event.recordedAt,
  from:bars[0].date,to:bars.at(-1).date,status:'source-observation-unverified',supplierFinalityConfirmed:false},
 clocks:{originalResearchCutoff:asOf,calculatedOn:new Date().toISOString().slice(0,10),retrospective:true},
 coverage:{providedBars:120,admittedBars:120,excludedBars:0,firstBarIsReference:true,providedDateAdjacencies:119,
  missingExchangeSessions:null,exchangeCoverageCertified:false,independentMatureEffectSamples:0,independenceEstablished:false},
 plan,planSha256:sha(fs.readFileSync(path.join(__dirname,'plan.json'))),
 statistics:{unit:plan.unit,meanPctPoints:bootstrap[0].estimate,quantiles:Object.fromEntries(plan.quantiles.map(p=>[String(p),quantile(p)])),
  positive:values.filter(x=>x>0).length,negative:values.filter(x=>x<0).length,unchanged:values.filter(x=>x===0).length,...distribution,histogram},
 conditionalMeanIntervals:bootstrap.map(({interval,estimate,confidence,seed,blockLength,replications,observations,method})=>({interval,estimate,confidence,seed,blockLength,replications,observations,method})),
 sequenceGate:gates,
 extremes:{lowest:[...observations].sort((a,b)=>a.value-b.value||a.to.localeCompare(b.to)).slice(0,2),highest:[...observations].sort((a,b)=>b.value-a.value||a.to.localeCompare(b.to)).slice(0,2),classification:'observed-price-changes-not-strategy-outcomes'},
 methodSources:Object.fromEntries(['return-distribution.js','evolution-research-statistics.js','close-sequence-research.js'].map(name=>[name,sha(fs.readFileSync(path.join(root,'V6_BO/src/core',name)))])),
 consumer:{existing:'runEvolutionDiagnostics.volatilityResearch.sequenceResearch and evolution-view price-path section',artifact:'RESULTS.md',formalPageContainsThisStudy:false,continuousUpdateVerified:false},
 limits:['单股、单来源、单窗口，供应商定稿/公司行为/完整日历未独立认证。','119提供日期邻接不是119个独立策略样本；正负变化不等于选股胜负。',
  '区块以提供记录位置计，循环抽样人为连接末尾与开头；近似稳定性和区块长度是假设。','95%是预设条件重采样分位，不是已验证覆盖率、未来价格区间或预测概率。',
  '未复权价格变化不是含分红总收益，不计成本/可成交，不推断因果、机构行为或全市场。','所有预声明区块结果保留，不以最窄或最正面的区间挑选结论。'],
 researchOnly:true,canTrade:false,canNotify:false,autoPromotion:false,sourceIndependentlyAuthenticated:false,networkCalls:0};
fs.writeFileSync(path.join(__dirname,'result.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({researchId:result.researchId,statistics:result.statistics,conditionalMeanIntervals:result.conditionalMeanIntervals,sequenceGate:gates},null,2));
