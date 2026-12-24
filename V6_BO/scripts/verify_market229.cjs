'use strict';
// Validate the existing collector's snapshot without connecting to its private
// session. A dated roster comparison does not certify individual prices.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const hash=bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex');
const {snapshotVersionOf}=require('../src/server/market-snapshot-runtime');
const {readRoster,reconcile}=require('../src/server/exchange-roster');
const {auditClose,localReviewContext}=require('../src/core/local-close-breadth');
const {buildCloseScan,prescreen}=require('../src/core/close-market-scan');
const {completedHistory}=require('./prepare-scan-history');
const day='2026-12-21',prior='2026-12-18';
const [root,rosterRoot,history]=process.argv.slice(2);
const raw=fs.readFileSync(path.join(root,'stocks_snapshot.json')),input=JSON.parse(raw);
const capture=fs.readFileSync(path.join(root,day+'.json')),packet=JSON.parse(capture);
const now=Date.now();
assert.equal(snapshotVersionOf(input),input.snapshotVersion);
assert(input.at<=now&&input.rows.every(r=>r.receivedAt<=input.at&&r.tradeDate===day&&r.quoteSource==='tencent'));
const roster=readRoster(rosterRoot,day);
assert(roster);
const exchange=reconcile(roster,input.rows,day,input.at);
assert.equal(exchange.listed,input.rows.length);
assert.equal(exchange.matched,exchange.listed);
assert.equal(exchange.outside.length,0);
assert.equal(exchange.missing.length,0);
const audited=auditClose(packet.roster,input.rows,day);
for(const key of ['summary','snapshot','omitted'])assert.deepEqual(audited[key],packet[key]);
const state={marketClock:{trading:false},closeSession:{day,archiveOnlyRead:true}};
const context=localReviewContext(state,root);
assert(context);
const rows=[...context.observations()],breadth=context.breadth;
const included=rows.map(x=>x.code);
assert.equal(new Set(included).size,breadth.observed);
assert.equal(breadth.adv+breadth.dec+breadth.flat,breadth.observed);
assert.equal(exchange.listed,breadth.observed+Object.keys(audited.omitted).length);
const tick=performance.now(),p=prescreen(rows,day),ms=performance.now()-tick;
const result={day,now,scope:'retained-close-only',fullMarketVerified:false,canTrade:false,canNotify:false,
 sourceSha256:hash(raw),snapshotVersion:input.snapshotVersion,publicationAt:input.at,packetSha256:hash(capture),exchange,
 observed:breadth.observed,up:breadth.adv,down:breadth.dec,flat:breadth.flat,omitted:audited.omitted,
 prescreened:p.set.size,prescreenMs:ms,earliestQuote:Math.min(...rows.map(r=>r.quoteAt)),lastQuote:Math.max(...rows.map(r=>r.quoteAt))};
const early=JSON.parse(fs.readFileSync(path.join(root,'tx','600884.json')));
assert.equal(completedHistory(early,'600884','tx',day,now),false);
result.rejectedEarly={receivedAt:early.receivedAt,day:early.rows.at(-1).date,code:early.code,source:early.src};
if(history){
 const before=process.cpuUsage(),started=performance.now();
 const scan=buildCloseScan(root,[history],day,now,null,prior);
 const c=scan.counts;
 assert.equal(c.roster,exchange.listed);assert.equal(c.prescreened,p.set.size);
 assert.equal(c.evaluated+c.outsideBoard+c.excludedByPolicy+c.missingCapital+c.missingHistory+c.invalidHistory,c.observed);
 for(const rule of scan.ruleCoverage)assert.equal(rule.hits+rule.misses+rule.unknown,c.evaluated);
 const code='600884',k=JSON.parse(fs.readFileSync(path.join(history,code+'.json')));
 assert(completedHistory(k,code,k.src,day,now));
 result.scan={snapshotId:scan.snapshotId,knownAt:scan.knownAt,counts:c,ruleCoverage:scan.ruleCoverage,
  sources:scan.sources,settled:{code,day,provider:k.src,receivedAt:k.receivedAt,close:k.rows.at(-1).close,
   quote:rows.find(r=>r.code===code).price,amountMethod:k.amountMethod},
  elapsedMs:performance.now()-started,cpuMicroseconds:process.cpuUsage(before),peakRssKiB:process.resourceUsage().maxRSS};
}
console.log(JSON.stringify(result,null,2));
