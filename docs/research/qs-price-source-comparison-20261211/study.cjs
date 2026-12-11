'use strict';
// Compare already archived versions, without importing them into a trading gate.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../..'),read=p=>fs.readFileSync(path.join(root,p)),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const folder=__dirname,planBytes=fs.readFileSync(path.join(folder,'plan.json')),plan=JSON.parse(planBytes);
const sinaPath='docs/validation/fayo-strategy-comparison-20261128/history.json';
const sinaReceiptPath='docs/validation/fayo-strategy-comparison-20261128/source-receipt.json';
assert.equal(sha(read(sinaPath)),'f63d4657effefad28c0dbd4a864bf93dbde65c31df82b449edea9d464d203ba5');
assert.equal(sha(read(sinaReceiptPath)),'042fd41c068be02d11110510239b1e507fc8385e65c13619867fb760dd490e5a');
const sina=JSON.parse(read(sinaPath)),sr=JSON.parse(read(sinaReceiptPath));
const packed=read('docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz');
assert.equal(sha(packed),'5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8');
const raw=zlib.gunzipSync(packed);assert.equal(sha(raw),'2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67');
const tencent=JSON.parse(raw),s=sina.stocks[0].bars,t=tencent.data.bars;
assert.equal(sina.provider,'sina');assert.equal(sina.stocks[0].symbol,'600000');assert.equal(tencent.data.symbol,'600000');
assert.equal(sina.priceBasis,'unadjusted');assert.equal(tencent.data.priceBasis,'unadjusted');assert.equal(sr.units.price,'CNY');
const {validateHistoricalBars}=require(path.join(root,'V6_BO/src/strategy/feed-quality'));
for(const bars of [s,t]){assert.equal(bars.length,120);assert.equal(validateHistoricalBars(bars,{requireDates:true}).usable,true);assert.equal(new Set(bars.map(b=>b.date)).size,120);}
const sm=new Map(s.map(b=>[b.date,b])),tm=new Map(t.map(b=>[b.date,b]));
const dates=[...sm.keys()].filter(d=>tm.has(d)).sort();assert.equal(dates.length,119);assert.equal(dates[0],'2026-06-05');assert.equal(dates.at(-1),'2026-11-27');
const rows=dates.map(date=>({date,deltaCny:Object.fromEntries(plan.fields.map(f=>[f,tm.get(date)[f]-sm.get(date)[f]])),absoluteRelativePct:Object.fromEntries(plan.fields.map(f=>[f,100*Math.abs(tm.get(date)[f]-sm.get(date)[f])/sm.get(date)[f]]))}));
const quantile=(xs,p)=>{const a=[...xs].sort((a,b)=>a-b),at=(a.length-1)*p,lo=Math.floor(at),w=at-lo;return a[lo]*(1-w)+a[Math.ceil(at)]*w;};
const summary=plan.fields.map(field=>{const diffs=rows.map(r=>r.deltaCny[field]),absolute=diffs.map(Math.abs),rel=rows.map(r=>r.absoluteRelativePct[field]);
 return {field,comparedDates:119,equalDates:diffs.filter(d=>d===0).length,differentDates:diffs.filter(d=>d!==0).length,
  tencentHigher:diffs.filter(d=>d>0).length,tencentLower:diffs.filter(d=>d<0).length,
  absoluteDifferenceCny:{median:quantile(absolute,.5),p95:quantile(absolute,.95),max:Math.max(...absolute)},
  absoluteRelativePct:{median:quantile(rel,.5),p95:quantile(rel,.95),max:Math.max(...rel)},
  largestDifferenceReference:rows.find(r=>Math.abs(r.deltaCny[field])===Math.max(...absolute)).date};});
const auditBytes=fs.readFileSync(path.join(folder,'source-audit.json'));
const result={schemaVersion:1,researchId:plan.researchId,name:'同股历史OHLC封存版本比较',plan,planSha256:sha(planBytes),sourceAuditSha256:sha(auditBytes),
 sources:{sina:{path:sinaPath,sha256:sha(read(sinaPath)),receiptPath:sinaReceiptPath,receiptSha256:sha(read(sinaReceiptPath)),rawSha256:sina.rawHash,receivedAt:sina.retrievedAt,from:s[0].date,to:s.at(-1).date},
  tencent:{archiveSha256:sha(raw),runId:tencent.hash,receivedAt:tencent.data.bars[0].knownAt,analysisRecordedAt:tencent.recordedAt,from:t[0].date,to:t.at(-1).date},
  symbol:'600000',priceUnit:'CNY',priceBasis:'unadjusted',sourceTimestamp:null,supplierFinalityConfirmed:false,simultaneousSnapshots:false},
 clocks:{calculatedOn:new Date().toISOString().slice(0,10),retrospective:true,historicallyDailyAvailable:false},
 coverage:{sinaProvided:120,tencentProvided:120,expectedCommonDates:119,actualCommonDates:119,effectiveCommonDates:119,fieldComparisons:476,
  sinaOnlyDates:[...sm.keys()].filter(d=>!tm.has(d)),tencentOnlyDates:[...tm.keys()].filter(d=>!sm.has(d)),excludedMalformedRows:0,
  missingComparedValues:0,missingExchangeSessions:null,independentMatureEffectSamples:0},summary,rows,
 uncertainty:{confidenceInterval:null,reason:'固定两个封存版本的完整交集描述，未抽样推断供应商正确性；独立性/定稿/修订/公司行为/时点未知'},
 existingConsumer:'market-feed-consensus comparison exists but these snapshots are not qualified imported feeds; no gate downgrade or certification',
 currentConsumer:'offline Chinese RESULTS.md/charts only, not production or continuous updates',
 duplicateAvoidance:{volume:'reuse DTL CAPACITY.md/capacity-result.json.volumeSourceComparison; not recalculated',amount:'missing in both; not fabricated'},
 researchOnly:true,sourceIndependentlyAuthenticated:false,feedIndependenceCertified:false,canTrade:false,canNotify:false,weightsChanged:false,autoPromotion:false,networkCalls:0};
fs.writeFileSync(path.join(folder,'result.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({researchId:result.researchId,coverage:result.coverage,summary},null,2));
