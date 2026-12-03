'use strict';
const path=require('node:path'),os=require('node:os'),fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const roots=[process.argv[2],path.resolve(__dirname,'..')];
if(!roots[0]||!path.isAbsolute(roots[0]))throw Error('Supply the absolute V6_BO directory of the baseline checkout.');
function publication(root){
 const {createMarketSnapshotRuntime}=require(path.join(root,'src/server/market-snapshot-runtime'));
 const studyPath=path.join(root,'src/server/opportunity-study.js'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'visual-perf-')),file=path.join(dir,'stocks_snapshot.json');
 let now=Date.parse('2026-12-02T10:20:00+08:00'),candidates=[];
 const sidecar=path.join(dir,'private','study.json'),study=fs.existsSync(studyPath)?require(studyPath).createOpportunityStudy({root:path.join(dir,'evidence'),file:sidecar,clock:()=>now,canWrite:()=>true}):null;
 const run=[],count=3000,runtime=createMarketSnapshotRuntime({file,now:()=>now,publish:(quotes,at)=>study?.publish({quotes,now:at,full:true,candidates})});
 try{
  const cpu=process.cpuUsage();
  for(let i=0;i<8;i++){
   now+=91000;
   const rows=Array.from({length:count},(_,n)=>({code:String(600000+n),name:'合成样本'+n,sector:'合成行业'+n%40,price:10,pct:(n%19-7)*.15+i*.001,quoteAt:now-80,receivedAt:now-20,quoteSource:'eastmoney',quoteMode:'live',canNotify:true,canTrade:true}));
   candidates=rows.slice(0,30).map(q=>({...q,bazi:{total:60+i},baziDims:{trend:60+i}}));
   const t=performance.now();assert.ok(runtime.save(rows));run.push(performance.now()-t);
  }
  return {rowsPerBatch:count,sectorCount:40,scoreCandidates:30,samplesMs:run,cpuMicros:process.cpuUsage(cpu),universeBytes:fs.statSync(file).size,additionalArchiveBytes:fs.existsSync(sidecar)?fs.statSync(sidecar).size:0};
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
async function bench(){
 const originFixtures=[],br=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const results=roots.map(root=>({publication:publication(root),home:[]}));
  for(const root of roots)originFixtures.push(await require(path.join(root,'tests/helpers/v6-studio-fixture')).createFixture({count:0}));
  for(let i=0;i<3;i++)for(const width of [1440,390])for(const which of (i%2?[1,0]:[0,1])){
   const fixture=originFixtures[which],ctx=await br.newContext({viewport:{width,height:900},serviceWorkers:'block'}),origin='http://127.0.0.1:'+fixture.port;
   try{
    await ctx.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await ctx.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},fixture.token);
    const page=await ctx.newPage(),t=performance.now();await page.goto(origin+(width===390?'/m':'/'));
    await page.getByRole('region',{name:'盘中新机会',exact:true}).waitFor();
    const ms=performance.now()-t,resources=await page.evaluate(()=>performance.getEntriesByType('resource').map(r=>({name:r.name,bytes:r.encodedBodySize})));
    assert.ok(!resources.some(r=>r.name.includes('lightweight-charts.standalone')));
    results[which].home.push({width,ms,encodedCompletedResourceBytes:resources.reduce((a,r)=>a+r.bytes,0)});
   }finally{await ctx.close();}
  }
  console.log(JSON.stringify({scope:'same local Chromium, native authenticated home, new browser context per run, service workers blocked; synthetic identical market publications',baseline:results[0],candidate:results[1]},null,2));
 }finally{await br.close();for(const f of originFixtures)await f.close();}
}
bench().catch(e=>{console.error(e);process.exitCode=1;});
