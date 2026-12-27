// A single real ticker should not disrupt the declared denominator for unrelated equities.
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('node:assert/strict');
assert.deepEqual(fs.readFileSync('/proc/net/dev','utf8').trim().split('\n').slice(2).map(x=>x.split(':')[0].trim()),['lo']);
const repo=path.resolve(process.argv[2]),root=path.resolve(process.argv[3]||repo),core=root+'/V6_BO/src/core';
const R='docs/validation/fayo-product-closure-20261202/',D='docs/validation/fayo-data-capability-20261211/real-intake-20261212/';
const hash=x=>crypto.createHash('sha256').update(x).digest('hex'),digests={};
const load=x=>{const bytes=fs.readFileSync(path.join(repo,x));digests[x]=hash(bytes);return bytes;};
const json=x=>JSON.parse(load(x));
const {auditQuoteCoverage}=require(core+'/source-coverage-audit');
const {marketQuoteGovernance}=require(core+'/market-governance-projection');
const {isPublicAshareSymbol}=require(core+'/public-stock-history');
const {readOfficialObservations}=require(core+'/official-security-observations');
const {boardOf}=require(core+'/a-share-price-limit');
const {symbolExchange}=require(core+'/research-calendar-source');
const m=json(R+'roster-comparison.json'),q=json(R+'quote-recovery.json');
const roster=load(R+'exchange-members-20261202.tsv').toString().trim().split(/\r?\n/).slice(1).map(x=>x.split('\t'));
const listed=roster.map(([code])=>code),seen=roster.filter(r=>r.at(-1)==='是').map(([code])=>code);
assert.equal(listed.length,5581);assert.equal(new Set(listed).size,5581);assert.equal(seen.length,5573);
assert.equal(roster.find(r=>r[0]==='302132')[1],'创业板');
const sz=roster.filter(r=>['创业板','深市主板'].includes(r[1])).map(r=>r[0]);
const late=readOfficialObservations({directory:repo+'/'+D,asOf:json(D+'consumer.json').asOf});
assert(late.visible);
const latest=late.bundle.rows.filter(r=>r.reportedStatus==='listed');
const lists={
 all:listed,sz,other:listed.filter(c=>!sz.includes(c)),earlierQuoteCodes:seen,
 withoutException:listed.filter(c=>c!=='302132'),
 lateSZ:latest.filter(r=>r.exchange==='SZSE').map(r=>r.symbol),
 lateBSE:latest.filter(r=>r.exchange==='BSE').map(r=>r.symbol),laterShanghaiNames:late.shanghai.rows.filter(r=>r.shareClass==='ordinaryA').map(r=>r.symbol),
 adjacentCodeControl:['302133'],otherUnsupportedControl:['689009'],indexControl:['399106']
};
const coverage=(codes,rows=[])=>auditQuoteCoverage({denominator:codes.length,roster:codes,rows});
const summary=x=>Object.fromEntries(['rosterBound','denominator','covered','missing','invalid','reason','states','complete'].map(k=>[k,x[k]]));
function examine(codes){
 const x=coverage(codes);assert.equal(x.denominator,codes.length);assert(!x.canTrade&&!x.complete);
 return {unresolved:codes.filter(c=>!isPublicAshareSymbol(c)),...summary(x)};
}
const audits=Object.fromEntries(Object.entries(lists).map(([k,v])=>[k,examine(v)]));
const code='302132';
for(const k of ['all','sz','earlierQuoteCodes','lateSZ'])assert.deepEqual(audits[k].unresolved,process.argv[3]?[]:[code]);
for(const k of ['other','withoutException','lateBSE','laterShanghaiNames'])assert.deepEqual(audits[k].unresolved,[]);
for(const k of ['adjacentCodeControl','otherUnsupportedControl','indexControl'])assert.equal(audits[k].reason,'INVALID_ROSTER');
const known=m.listingReceivedAt;
const batch={day:m.day,receivedAt:known,codes:new Set(listed),sha256:m.rosterSha256};
const snap={publishedAt:q.finishedAt,snapshotVersion:digests[R+'quote-recovery.json'],rosterSha256:m.rosterSha256,
 listings:{day:m.day,receivedAt:known,expected:listed.length,covered:q.added.length,missing:listed.length-q.added.length}};
function publication(rows){
 const x=marketQuoteGovernance({rows,roster:batch,acquisition:snap});
 assert(x.rosterBound&&!x.canTrade&&!x.canNotify&&!x.complete&&!x.verifiedIndependent);
 return {outerRosterBound:x.rosterBound,scopedRows:x.scopedRows,states:x.observationStates,coverage:summary(x.coverage)};
}
const projection=publication(q.added);
assert.equal(projection.scopedRows,8);
assert.equal(projection.coverage.rosterBound,!!process.argv[3]);
const inputFile='docs/validation/fayo-1149-focus-comparison.json',pair=json(inputFile);
const clock=pair.checkedAt,day=clock.slice(0,10);
const rows=pair.sources.filter(r=>r.status==='eligible-for-comparison').map(r=>({symbol:pair.code,sourceId:r.provider,originClock:new Date(r.quoteAt).toISOString(),
 receivedAt:new Date(r.receivedAt).toISOString(),firstKnownAt:clock,tradingDay:day,batchId:digests[inputFile],unit:'CNY',adjust:'unadjusted',price:r.observedPrice,state:'observed'}));
assert.equal(rows.length,2);
const pairs={};
for(const [key,codes] of Object.entries({onlyCode:[pair.code],withOther:[pair.code,code],neighbor:[pair.code,'302133']})){
 const x=coverage(codes,rows);pairs[key]={...summary(x),crossSourceAgreements:x.crossSourceAgreements};
}
assert.equal(pairs.onlyCode.crossSourceAgreements,1);
assert.equal(pairs.withOther.crossSourceAgreements,process.argv[3]?1:0);
assert.equal(pairs.withOther.covered,process.argv[3]?1:0);
assert.equal(pairs.neighbor.crossSourceAgreements,0);
for(const dep of ['source-coverage-audit','public-stock-history','market-governance-projection','market-batch-evidence','a-share-price-limit','research-calendar-source'])
 digests[dep]=hash(fs.readFileSync(core+'/'+dep+'.js'));
console.log(JSON.stringify({digests,classification:{code,publicStock:isPublicAshareSymbol(code),exchange:symbolExchange(code),board:boardOf(code)},audits,projection,pairs,
 scope:'Roster checks without prices are denominator tests only. Projection includes the eight archived stale supplement rows, a controlled receipt digest and no claim that it was the actual published snapshot. The 12/22 matched quote pair tests the effect of adding 302132 as an unquoted name. No price or timestamp was assigned to that code. The Shanghai search list is not a full historical membership record.'},null,2));
