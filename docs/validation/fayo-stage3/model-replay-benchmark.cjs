// Pass either baseline or candidate repository root. Each invocation is a fresh process.
const path=require('node:path'), crypto=require('node:crypto'), fs=require('node:fs');
const {performance}=require('node:perf_hooks');
const root=path.resolve(process.argv[2]||'.');
const {runNativeDaily}=require(path.join(root,'V6_BO/src/core/native-strategy-daily-runner'));
const source=fs.readFileSync(path.join(root,'docs/validation/fayo-strategy-comparison-20261128/history.json'));
const history=JSON.parse(source),iterations=5;
runNativeDaily(history);
const cpu=process.cpuUsage(),start=performance.now();
let replay;
for(let i=0;i<iterations;i++)replay=runNativeDaily(history);
const elapsedMs=performance.now()-start,used=process.cpuUsage(cpu);
console.log(JSON.stringify({node:process.version,iterations,inputSha256:crypto.createHash('sha256').update(source).digest('hex'),bars:history.stocks[0].bars.length,
 security:history.stocks[0].symbol,signalAttempts:replay.signals.length,coverage:replay.coverage,
 priceRulesEvaluatedBeforeBarArrival:replay.details.filter((d,i)=>history.stocks[0].bars[i].knownAt>Date.parse(d.date+'T23:59:59.999+08:00')&&typeof d.results.fourteen.known==='number').length,
 status:'gross-market-archive-replay-unverified',elapsedMs,cpuMs:(used.user+used.system)/1000,peakRssKiB:process.resourceUsage().maxRSS}));
