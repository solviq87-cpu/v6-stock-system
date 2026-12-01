// Drive the actual private queue and fsync/publication path against a loopback
// replay. Each measurement runs in a fresh Node process and temporary archive.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {execFileSync} = require('node:child_process');
const {performance} = require('node:perf_hooks');

const baseline = '2f07d70dcbd153dbacdbeb6911e6ec217c3dc586';
const repo = path.resolve(__dirname, '../..');
const queuePath = 'V6_BO/src/core/stock-observation-queue.js';
const at = Date.parse('2026-12-01T02:00:00Z');
const quote = {quoteSource:'isolated-replay', quoteAt:at-5000, receivedAt:at, price:10};
const hash = raw => crypto.createHash('sha256').update(raw).digest('hex');
const rounded = value => +value.toFixed(3);
function distribution(values) {
  if (!values.length) return {n:0};
  const sorted = values.slice().sort((a,b) => a-b);
  const q = p => rounded(sorted[Math.ceil(p * sorted.length) - 1]);
  return {n:sorted.length, p50:q(.50), p95:q(.95), p99:q(.99), max:q(1)};
}
function diskBytes(dir) {
  return fs.readdirSync(dir, {withFileTypes:true}).reduce((sum,entry) => {
    const file = path.join(dir,entry.name);
    return sum + (entry.isDirectory() ? diskBytes(file) : fs.statSync(file).size);
  },0);
}
async function run(mode) {
  assert.ok(['baseline','candidate'].includes(mode));
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-queue-perf-'));
  const archive = path.join(temp,'queue');
  const source = mode === 'baseline'
    ? execFileSync('git',['show',baseline+':'+queuePath],{cwd:repo})
    : fs.readFileSync(path.join(repo,queuePath));
  const file = path.join(temp,'queue.cjs');
  fs.writeFileSync(file,source);
  const queue = require(file);
  const seen = new Set(), receipts = new Map();
  let calls = 0, retryable = 0, rxBytes = 0, txBytes = 0;
  const response = JSON.stringify({status:'captured',observation:{revision:1,observationHash:hash('fixture-observation')},
    history:{provider:'loopback-fixture',rawHash:hash('fixture-history'),observedAt:at}});
  const server = http.createServer((req,res) => {
    const code = req.url.slice(1);
    assert.match(code,/^6000[0-9]{2}$/);
    const failed = !seen.has(code) && Number(code)%10 === 0;
    seen.add(code);
    calls++;
    if(failed) retryable++;
    res.sendDate = false;
    res.writeHead(failed?503:200,{'Content-Type':'application/json','Connection':'close'});
    res.end(failed?'{}':response);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const port = server.address().port;
  const symbols = Array.from({length:96},(_,i)=>String(600000+i));
  try {
    // Public intake with deterministic hash-linked timestamps. Seeding is
    // excluded from wall/CPU, and each run starts with the same archive bytes.
    const realNow = Date.now;
    try {
      Date.now=()=>at;
      for(const symbol of symbols) assert.ok(queue.enqueueStockObservation(archive,{symbol,decisionAt:at,trigger:'push-attempt',quote}).queued);
      assert.ok(queue.enqueueStockObservation(archive,{symbol:symbols[0],decisionAt:at,trigger:'push-attempt',quote}).reused);
    } finally { Date.now=realNow; }
    const beforeDisk = diskBytes(archive), beforeRss=process.memoryUsage().rss;
    let recordReads=0, recordBytes=0, elapsedStart, replayAt=at;
    const startAge=[], batches={single:[],eight:[]}, loopLag=[], depths=[96], freshCounts={within15s:0,outside15s:0};
    const originalRead = fs.readFileSync;
    fs.readFileSync=function(file,...args) {
      const data=originalRead.call(this,file,...args);
      if(typeof file==='number'){recordReads++;recordBytes+=Buffer.byteLength(data);}
      return data;
    };
    const capture = item => new Promise((resolve,reject)=>{
      const age = replayAt + (performance.now()-elapsedStart) - item.quote.quoteAt;
      startAge.push(age);
      freshCounts[age<=15000?'within15s':'outside15s']++;
      const request=http.get({hostname:'127.0.0.1',port,path:'/'+item.symbol,agent:false},res=>{
        const socket=res.socket;
        let body='';
        res.setEncoding('utf8');
        res.on('data',chunk=>{body+=chunk;});
        res.on('error',reject);
        res.on('end',()=>{
          rxBytes+=socket.bytesRead;txBytes+=socket.bytesWritten;
          if(res.statusCode===503)return resolve({status:'unavailable'});
          if(res.statusCode!==200)return reject(Error('unexpected local response'));
          resolve(JSON.parse(body));
        });
      });
      request.on('error',reject);
    });
    const usage = process.cpuUsage();
    const diskStart=process.resourceUsage();
    let lastTick=performance.now();
    const heartbeat=setInterval(()=>{
      const t=performance.now();loopLag.push(Math.max(0,t-lastTick-5));lastTick=t;
    },5);
    elapsedStart=performance.now();
    async function batch(maxJobs) {
      const start=performance.now();
      const result=await queue.processStockObservationQueue(archive,{maxJobs,capture,now:()=>replayAt});
      batches[maxJobs===1?'single':'eight'].push(performance.now()-start);
      for(const row of result.results)receipts.set(row.id,row.status);
      depths.push(96-[...receipts.values()].filter(s=>s==='completed').length);
      return result.processed;
    }
    try {
      for(let i=0;i<56;i++)assert.equal(await batch(1),1);
      for(let i=0;i<5;i++)assert.equal(await batch(8),8);
      assert.equal(await batch(1),0);
      replayAt=at+60000; // controlled backoff advance, never reported as wall time
      assert.equal(await batch(8),8); assert.equal(await batch(8),2);
    }finally{clearInterval(heartbeat);fs.readFileSync=originalRead;}
    const elapsedMs=performance.now()-elapsedStart, cpu=process.cpuUsage(usage), diskEnd=process.resourceUsage();
    const end = queue.readStockObservationQueue(archive,{now:replayAt});
    assert.equal(end.counts.completed,96);assert.equal(end.counts.attempts,106);assert.equal(end.counts.pending,0);
    return {mode,sourceSha256:hash(source),inputSha256:hash(JSON.stringify({symbols,at,quote,response})),startArchiveBytes:beforeDisk,
      elapsedMs:rounded(elapsedMs),cpuMs:rounded((cpu.user+cpu.system)/1000),startRssBytes:beforeRss,endRssBytes:process.memoryUsage().rss,
      peakLifetimeRssKiB:diskEnd.maxRSS,recordReads,recordBytes,diskPayloadGrowthBytes:diskBytes(archive)-beforeDisk,
      fsInputBlocks:diskEnd.fsRead-diskStart.fsRead,fsOutputBlocks:diskEnd.fsWrite-diskStart.fsWrite,
      localHttpRequests:calls,localHttp503:retryable,localHttp200:calls-retryable,rxBytes,txBytes,externalRequests:0,
      batchMs:{single:distribution(batches.single),eight:distribution(batches.eight)},
      eventLoopLagMs:distribution(loopLag),quoteAgeAtDispatchMs:distribution(startAge),freshCounts,
      pendingDepth:{before:depths[0],afterFirstPass:depths[62],end:depths.at(-1),maximum:Math.max(...depths)},
      finalCounts:end.counts,finalReplayDigest:hash(JSON.stringify(end.completed))};
  } finally {
    server.close(); await once(server,'close');
    fs.rmSync(temp,{recursive:true,force:true});
  }
}
if (process.argv[2]) {
  run(process.argv[2]).then(result=>console.log(JSON.stringify(result))).catch(e=>{console.error(e);process.exitCode=1;});
} else {
  const startedAt=new Date().toISOString(), runs=[];
  for(const mode of ['baseline','candidate','candidate','baseline','baseline','candidate']){
    runs.push(JSON.parse(execFileSync(process.execPath,[__filename,mode],{encoding:'utf8'})));
  }
  assert.equal(new Set(runs.map(r=>r.inputSha256)).size,1);
  assert.equal(new Set(runs.map(r=>r.finalReplayDigest)).size,1);
  console.log(JSON.stringify({baseline,startedAt,finishedAt:new Date().toISOString(),node:process.version,platform:os.platform(),
    cpu:os.cpus()[0]?.model,parallelism:os.availableParallelism(),runs},null,2));
}
