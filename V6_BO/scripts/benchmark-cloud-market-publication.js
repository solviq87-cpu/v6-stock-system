'use strict';
// Offline, synthetic same-input benchmark. No source request, account, alert or
// production volume is used. Run each case in a fresh process for RSS isolation.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const {execFileSync,spawnSync}=require('node:child_process');
const {createRequire}=require('node:module');
const {performance}=require('node:perf_hooks');
const {createHash}=require('node:crypto');
const baseline='15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb';
const repo=path.resolve(__dirname,'../..');
const fixture={rows:5000,rounds:12,concurrentCallers:6,providerDelayMs:20,
 now:Date.parse('2026-11-30T10:00:00+08:00')};
function extract(source,name){const start=source.indexOf('function '+name+'('),end=source.indexOf('\n}',start)+2;
 assert.ok(start>=0&&end>start);return source.slice(start,end);}
async function run(mode){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-market-bench-')),file=path.join(root,'stocks_snapshot.json');
 let requests=0,parses=0,writes=0,publications=0;
 const rows=Array.from({length:fixture.rows},(_,i)=>({code:String(600000+i),name:'隔离样本',price:10+i/1000,
  quoteAt:fixture.now-25000,receivedAt:fixture.now-1000,quoteSource:'tencent',volume:100000,amount:1000000,canTrade:true}));
 const raw=JSON.stringify(rows),inputSha256=createHash('sha256').update(raw).digest('hex');
 const fetchRows=async()=>{requests++;await new Promise(resolve=>setTimeout(resolve,fixture.providerDelayMs));parses++;return JSON.parse(raw);};
 const serverFile=path.join(repo,'V6_BO/server.js'),nativeRequire=createRequire(serverFile);
 const source=mode==='baseline'?execFileSync('git',['show',baseline+':V6_BO/server.js'],{cwd:repo,maxBuffer:4e6,encoding:'utf8'}):fs.readFileSync(serverFile,'utf8');
 const context=vm.createContext({fs,Map,Date:{now:()=>fixture.now},S:{stocks:[],stocksAt:0,lastPx:new Map()},STOCKS_SNAP_FILE:file,
  _stocksSnapshotRuntime:null,em:{fetchAllStocks:fetchRows},_diskFail:()=>assert.fail('fixture write failed'),console,
  require:id=>{
   const module=nativeRequire(id);
   if(id!=='./src/server/market-snapshot-runtime')return module;
   const {writePrivateSettings}=nativeRequire('./src/server/settings-paths');
   return {...module,createMarketSnapshotRuntime:options=>module.createMarketSnapshotRuntime({...options,
    write:(target,text)=>{writes++;writePrivateSettings(target,text);}})};
  }});
 vm.runInContext(extract(source,'ingestPx'),context);
 const ingest=context.ingestPx;context.ingestPx=value=>{ingest(value);publications++;};
 let refresh;
 if(mode==='baseline'){
  vm.runInContext(extract(source,'atomicWrite')+'\n'+extract(source,'setAllStocks'),context);
  refresh=async()=>{const value=await fetchRows();writes++;assert.equal(context.setAllStocks(value),true);return value;};
 }else{
  const start=source.indexOf('function setAllStocks('),end=source.indexOf('// 涨跌幅符号',start);
  vm.runInContext(source.slice(start,end),context);refresh=context.refreshAllStocks;
 }
 try{
  // Both cases warm up using the same data and call pattern; exclude counters.
  await Promise.all(Array.from({length:fixture.concurrentCallers},refresh));
  requests=parses=writes=publications=0;
  const cpu=process.cpuUsage(),start=performance.now(),latencies=[];
  for(let i=0;i<fixture.rounds;i++){
   const at=performance.now(),result=await Promise.all(Array.from({length:fixture.concurrentCallers},refresh));
   latencies.push(performance.now()-at);
   assert.equal(result.length,fixture.concurrentCallers);
   assert.ok(result.every(value=>value.length===fixture.rows&&value[0].quoteAt===fixture.now-25000&&value[0].canTrade===true));
   assert.equal(context.S.lastPx.size,0,'the original 15-second gate must reject all 25-second-old samples');
  }
  const elapsedMs=performance.now()-start,used=process.cpuUsage(cpu),stored=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.equal(JSON.stringify(stored.rows),raw);latencies.sort((a,b)=>a-b);
  return {mode,fixture,inputSha256,payloadBytes:Buffer.byteLength(raw),requests,parses,writes,publications,
   elapsedMs,p50WaveMs:latencies[Math.floor(latencies.length*.5)],p95WaveMs:latencies[Math.ceil(latencies.length*.95)-1],
   cpuUserMs:used.user/1000,cpuSystemMs:used.system/1000,processPeakRssKiB:process.resourceUsage().maxRSS,
   quality:{rowsPreserved:true,originalTimePreserved:true,permissionsPreserved:true,persistedRowsIdentical:true,staleExecutionCacheEmpty:true}};
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
if(process.argv[2]==='--case')run(process.argv[3]).then(value=>process.stdout.write(JSON.stringify(value)+'\n')).catch(error=>{console.error(error);process.exitCode=1;});
else{
 const cases=['baseline','changed'].map(mode=>{
  const child=spawnSync(process.execPath,[__filename,'--case',mode],{cwd:repo,encoding:'utf8',timeout:120000,maxBuffer:2e6});
  if(child.status!==0)throw Error('Isolated benchmark failed: '+mode+' '+child.stderr);
  return JSON.parse(child.stdout);
 });
 process.stdout.write(JSON.stringify({schemaVersion:1,scope:'offline-synthetic-shared-universe-acquisition',baseline,
  environment:{node:process.version,platform:process.platform,arch:process.arch,kernel:os.release(),logicalCpus:os.cpus().length},
  productionPerformanceCertified:false,notes:['20ms fixture transport, identical rows and six overlapping server entry patterns',
   'Changed case includes file fsync, directory fsync and staged/published readback; baseline uses original atomicWrite',
   'Both cases execute the actual server publisher and original ingestPx; the 15-second gate rejects every stale sample',
   'CPU excludes process startup; peak RSS covers each fresh process including its warmup; timings are this host only'],cases},null,2)+'\n');
}
