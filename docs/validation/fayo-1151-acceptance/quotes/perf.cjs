'use strict';
// Aggregate the three unextended runs. Input folder optionally set via argv[2].
const path=require('node:path'),assert=require('node:assert/strict');
const runs=[1,2,3].map(i=>require(path.resolve(process.argv[2]||__dirname,'round'+i+'.json')));
function summarize(values){
 assert.ok(values.length&&values.every(Number.isFinite));
 const a=[...values].sort((a,b)=>a-b),n=a.length,f=x=>+x.toFixed(3);
 return {n,median:f((a[Math.floor(n/2)]+a[Math.floor((n-1)/2)])/2),p95:f(a[Math.ceil(n*.95)-1]),max:f(a.at(-1))};
}
const difference=(v,key)=>v.slice(1).map((x,i)=>x[key]-v[i][key]);
for(const r of runs){
 assert.ok(r.N===5584&&r.focusMode&&r.batch.length===56&&!r.blocked.length&&r.broadcasts.length===1);
 assert.ok(r.focus.every(v=>v.rows===22));
}
const broadcast=r=>r.broadcasts[0].ms;
const arrivals=r=>r.batch.map(b=>broadcast(r)-b[1]);
const focusGaps=r=>difference(r.focus,'receivedAt');
const statsMs={
 fullRound:summarize(runs.map(r=>r.statsMs.round)),
 firstDecisionAfterReceipt:summarize(runs.flatMap(r=>r.batch.map(b=>b[3]-b[1]))),
 batchCompletionAfterReceipt:summarize(runs.flatMap(r=>r.batch.map(b=>b[4]-b[1]))),
 toMarketBroadcast:summarize(runs.flatMap(arrivals)),
 syncCommit:summarize(runs.map(r=>r.phases.commitEndMs-r.phases.commitStartMs)),
 cacheWrite:summarize(runs.map(r=>r.phases.fullPriceCacheMs)),
 worstHeartbeatGapByRun:summarize(runs.map(r=>r.statsMs.heartbeatGap50.max)),
 focusStartGap:summarize(runs.flatMap(r=>difference(r.focus,'scheduledMs'))),
 focusReceiptGap:summarize(runs.flatMap(focusGaps)),
 focusProviderGap:summarize(runs.flatMap(r=>difference(r.focus,'quoteAt'))),
 focusAgeAtReceipt:summarize(runs.flatMap(r=>r.focus.map(x=>x.receivedAt-x.quoteAt))),
 focusScheduleToCache:summarize(runs.flatMap(r=>r.focus.map(x=>x.receivedMs-x.scheduledMs)))
};
console.log(JSON.stringify({source:'controlled only; round1-3, in-run intervals only, 22 focus rows share one stamp per batch',
 method:'median of samples and nearest rank P95; round summaries n=3 describe these runs only',statsMs,
 overOneSecondBeforeMarketBroadcast:runs.flatMap(arrivals).filter(n=>n>1000).length,
 overTenSecondsBetweenFocusResponses:runs.flatMap(focusGaps).filter(n=>n>10000).length},null,2));
