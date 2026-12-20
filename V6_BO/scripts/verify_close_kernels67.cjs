'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {buildCloseScan,reportedHistory}=require('../src/core/close-market-scan');
const [base,root,out]=process.argv.slice(2);
const before=require(path.resolve(base,'src/strategy/historical-indicators.js'));
const after=require('../src/strategy/historical-indicators');
const history=['ths1149','scan1149'].map(dir=>path.join(root,dir));
const date='2026-12-18',t0=performance.now(),cpu=process.cpuUsage();
const scan=buildCloseScan(path.join(root,'fayo-history'),history,date,Date.now(),null,'2026-12-17');
const elapsed=()=>Math.round(performance.now()-t0);
const scanMs=elapsed(),rows=[],providers={},hash=crypto.createHash('sha256');
for(const code of scan.reportedBars.keys()){
 const entry=reportedHistory(scan,history,code);
 assert.equal(entry.quote.code,code);
 const h=entry.history;
 providers[h.src+'-'+h.adjust]=(providers[h.src+'-'+h.adjust]||0)+1;
 rows.push(h.rows);
 hash.update(JSON.stringify([code,h.rows]));
}
let ready=0,invalid=0;
const digest=crypto.createHash('sha256');
for(const bars of rows){
 const result=after.barsToIndicators(bars);
 assert.deepStrictEqual(result,before.barsToIndicators(bars));
 digest.update(JSON.stringify(result));
 if(result.ready)ready++;
 if(!result.valid)invalid++;
}
function run(lib){
 const start=performance.now();
 for(const bars of rows)lib.barsToIndicators(bars);
 return Math.round((performance.now()-start)*100)/100;
}
const oldMs=[],newMs=[];
for(let i=0;i<5;i++){
 if(i%2){newMs.push(run(after));oldMs.push(run(before));}
 else{oldMs.push(run(before));newMs.push(run(after));}
}
const data={scope:'retained daily data, closed session, not an intraday test',date,snapshotId:scan.snapshotId,
 counts:scan.counts,ruleCoverage:scan.ruleCoverage,scanMs,histories:rows.length,providers,ready,invalid,
 observations:rows.reduce((n,b)=>n+b.length,0),inputHash:hash.digest('hex'),outputHash:digest.digest('hex'),
 baseline:'92fd18aee363cc167b378bd503e5681bfdb9a249',node:process.version,oldMs,newMs,elapsedMs:elapsed(),
 cpuMicros:process.cpuUsage(cpu),peakRssKiB:process.resourceUsage().maxRSS};
fs.writeFileSync(out,JSON.stringify(data,null,2)+'\n');
console.log(data);
