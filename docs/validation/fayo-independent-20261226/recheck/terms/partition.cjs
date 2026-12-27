// Additional MD08 isolation controls. Uses the original source clocks;
// every cross-symbol, index, date, clock shift and unit change is synthetic.
const path=require('path'),fs=require('fs'),assert=require('assert/strict'),crypto=require('crypto');
const root=path.resolve(process.argv[2]),test=path.resolve(process.argv[3]||root);
const bytes=fs.readFileSync(path.join(root,'docs/validation/fayo-1149-focus-comparison.json'));
const doc=JSON.parse(bytes),iso=n=>new Date(n).toISOString(),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const file=path.join(test,'V6_BO/src/core/source-coverage-audit.js');
const {auditQuoteCoverage}=require(file);
const [a,b]=doc.sources.filter(q=>q.status==='eligible-for-comparison').map(q=>({sourceId:q.provider,symbol:doc.code,
 originClock:iso(q.quoteAt),receivedAt:iso(q.receivedAt),firstKnownAt:doc.checkedAt,tradingDay:doc.checkedAt.slice(0,10),
 batchId:sha(bytes),unit:'CNY',adjust:'unadjusted',price:q.observedPrice,state:'observed'}));
function audit(rows){
 const roster=[...new Set(rows.map(x=>x.symbol).filter(s=>['600519','000001'].includes(s)))];
 const v=auditQuoteCoverage({denominator:roster.length,roster,rows});
 assert(!v.canTrade);
 return {rows:rows.length,covered:v.covered,invalid:v.invalid,conflicts:v.conflicts.length,agree:v.crossSourceAgreements,reason:v.reason};
}
const oneDay=f=>iso(Date.parse(f)+86400000);
const cases={
 original:audit([a,b]),twoTickers:audit([a,{...b,symbol:'000001'}]),
 twoValidPairs:audit([a,b,{...a,symbol:'000001'},{...b,symbol:'000001'}]),
 industryIndex:audit([a,{...b,symbol:'399238'}]),
 marketIndex:audit([a,{...b,symbol:'399106'}]),
 secondBatch:audit([a,{...b,batchId:'second'}]),secondClock:audit([a,{...b,originClock:iso(Date.parse(b.originClock)-1000)}]),
 nextDay:audit([a,{...b,tradingDay:'2026-12-23',originClock:oneDay(b.originClock),receivedAt:oneDay(b.receivedAt),firstKnownAt:oneDay(b.firstKnownAt)}]),
 mixedUnit:audit([a,{...b,unit:'HKD'}]),differentBasis:audit([a,{...b,adjust:'qfq'}])
};
assert.equal(cases.original.agree,1);assert.equal(cases.twoValidPairs.agree,2);
for(const [key,c] of Object.entries(cases))if(!['original','twoValidPairs'].includes(key))assert.equal(c.agree,0,key);
assert.equal(cases.industryIndex.invalid,1);assert.equal(cases.marketIndex.invalid,1);
console.log(JSON.stringify({sourceSHA:sha(bytes),moduleSHA:sha(fs.readFileSync(file)),cases,scope:'Controlled partition tests for the stock quote audit. These examples do not evaluate industry rotation. No provider claim for any changed attribute.'},null,2));
