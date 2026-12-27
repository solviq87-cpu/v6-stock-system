// Recompute a retained same-second price match through the current MD08 projectors.
// Only the two quote clocks, prices, source names and receipt times are original.
// The one-symbol batch, publication time and alias combinations are controlled.
const path=require('path'), fs=require('fs'), crypto=require('crypto'), assert=require('assert/strict');
const root=path.resolve(process.argv[2]), core=path.resolve(process.argv[3]||root,'V6_BO/src/core');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const input=fs.readFileSync(path.join(root,'docs/validation/fayo-1149-focus-comparison.json'));
const doc=JSON.parse(input);
const {auditQuoteCoverage}=require(core+'/source-coverage-audit.js');
const {marketQuoteGovernance}=require(core+'/market-governance-projection.js');
const day=doc.checkedAt.slice(0,10),iso=t=>new Date(t).toISOString();
const pair=doc.sources.filter(x=>x.status==='eligible-for-comparison').map(q=>({quoteSource:q.provider,code:doc.code,quoteAt:q.quoteAt,receivedAt:q.receivedAt,tradeDate:day,price:q.observedPrice,priceBasis:'unadjusted'}));
assert.deepEqual(pair.map(q=>q.quoteSource),['tencent','sina']);
assert(pair[0].quoteAt===pair[1].quoteAt&&pair[0].price===pair[1].price&&pair[0].price>0);
assert(doc.sources.some(q=>q.provider==='eastmoney'&&q.httpStatus===302));
const canonical=pair.map(x=>({symbol:x.code,sourceId:x.quoteSource,originClock:iso(x.quoteAt),receivedAt:iso(x.receivedAt),firstKnownAt:doc.checkedAt,tradingDay:day,batchId:sha(input),unit:'CNY',adjust:x.priceBasis,state:'observed',price:x.price}));
const roster={codes:new Set([doc.code]),sha256:sha(doc.code),day,receivedAt:Date.parse(doc.checkedAt)};
function test(rows){
 const {reason,covered,duplicates,crossSourceAgreements,complete,unresolvedUpstreams,missing,canTrade}=auditQuoteCoverage({denominator:1,roster:roster.codes,rows});
 assert(!canTrade);
 return {reason,covered,duplicates,crossSourceAgreements,complete,unresolvedUpstreams,missing};
}
const [a,b]=canonical,alias={...a,sourceId:'easyquotation-tencent'};
const rows={
 asRecordedPair:test(canonical),alias:test([a,alias]),withAlias:test([a,alias,b]),reversed:test([b,alias,a]),
 conflict:test([a,b,{...alias,price:alias.price+0.01}]),
 unresolved:test([a,{...b,sourceId:'ashare'}])
};
assert.equal(rows.asRecordedPair.crossSourceAgreements,1);assert.equal(rows.alias.crossSourceAgreements,0);
assert.deepEqual(rows.withAlias,rows.reversed);assert.equal(rows.withAlias.duplicates,1);
assert.equal(rows.conflict.reason,'SOURCE_CONFLICT');assert.equal(rows.unresolved.crossSourceAgreements,0);
const publications=[];
for(const publishedAt of [Date.parse(doc.checkedAt),pair[0].quoteAt+600000,pair[0].quoteAt+600001]){
 const acquisition={publishedAt,snapshotVersion:sha(input),rosterSha256:roster.sha256,listings:{day,receivedAt:roster.receivedAt,expected:1,covered:1,missing:0},sourceComparison:{outcome:'failed'}};
 const q=marketQuoteGovernance({roster,rows:pair,acquisition});
 assert(!q.complete&&!q.verifiedIndependent&&!q.canTrade&&!q.canNotify);
 const {covered,missing,crossSourceAgreements,reason}=q.coverage;
 publications.push({age:publishedAt-pair[0].quoteAt,states:q.observationStates,reason,covered,missing,crossSourceAgreements,complete:q.complete});
}
const proposal=!!process.argv[3];
assert.equal(rows.withAlias.crossSourceAgreements,proposal?1:2);
assert.equal(rows.conflict.crossSourceAgreements,proposal?0:1);
assert.equal(publications.at(-1).states.stale,2);
assert.equal(publications.at(-1).crossSourceAgreements,proposal?0:1);
console.log(JSON.stringify({docHash:sha(input),timestamp:doc.checkedAt,code:doc.code,proposal,clocks:pair.map(q=>({source:q.quoteSource,sourceAt:iso(q.quoteAt),latencyMs:q.receivedAt-q.quoteAt})),rows,publications,scope:'Original same-price pair only. Isolated single-code roster. Trace controls use aliases, cent conflict, ambiguous lineage, publication and expiration times. Public provider independence is not established and complete, trade and notify remain false in all publication runs.'},null,2));
