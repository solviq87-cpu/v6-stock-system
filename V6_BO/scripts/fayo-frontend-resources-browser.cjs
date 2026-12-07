'use strict';

// B36 measures the same retained research payload and interaction sequence in
// both native entry points. The HTTP server delegates to the existing isolated
// fixture; no market provider, real account or external service is contacted.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');

const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const bodySize=value=>Buffer.isBuffer(value)?value.length:typeof value==='string'?Buffer.byteLength(value):0;
const median=values=>{const sorted=[...values].sort((a,b)=>a-b);const middle=Math.floor(sorted.length/2);return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;};
const percentile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.max(0,Math.ceil(values.length*p)-1)];
const round=value=>Math.round(value*1000)/1000;
const metricNames=['Timestamp','TaskDuration','ScriptDuration','LayoutDuration','RecalcStyleDuration','JSHeapUsedSize','JSHeapTotalSize','Nodes','Documents','JSEventListeners'];

async function metrics(session){
 const result=Object.fromEntries((await session.send('Performance.getMetrics')).metrics.map(item=>[item.name,item.value]));
 for(const name of metricNames)assert.ok(Number.isFinite(result[name])&&result[name]>=0,'actual Chromium metric is available: '+name);
 return Object.fromEntries(metricNames.map(name=>[name,result[name]]));
}
const frames=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));

async function runFrontendResourceComparison({browser,fixture,output}){
 const snapshot=fixture.state();
 snapshot.snapshotSchemaVersion=1;
 snapshot.sessionRole='edit';
 snapshot.marketClock={day:'2026-11-13',trading:false};
 const snapshotBytes=Buffer.from(JSON.stringify(snapshot));
 const snapshotSha256=digest(snapshotBytes);
 const fallback=fixture.server.listeners('request')[0];
 const wire=[];
 const held=new Set();
 let holdState=false,activeState=0,maxActiveState=0;
 const server=http.createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const row={method:req.method,path:pathname,responseBytes:0};wire.push(row);
  const responseHash=crypto.createHash('sha256');let hashed=false;
  const observe=chunk=>{if(Buffer.isBuffer(chunk)||typeof chunk==='string'){row.responseBytes+=bodySize(chunk);responseHash.update(chunk);}};
  const finishHash=()=>{if(!hashed){hashed=true;row.responseSha256=responseHash.digest('hex');row.responseComplete=res.writableFinished;}};
  res.once('finish',finishHash);res.once('close',finishHash);
  const write=res.write.bind(res),end=res.end.bind(res);
  res.write=(chunk,...args)=>{observe(chunk);return write(chunk,...args);};
  res.end=(chunk,...args)=>{observe(chunk);return end(chunk,...args);};
  if(pathname!=='/api/state')return fallback(req,res);
  activeState++;maxActiveState=Math.max(maxActiveState,activeState);
  let finished=false;
  const finish=()=>{if(!finished){finished=true;activeState--;held.delete(res);}};
  res.once('finish',finish);res.once('close',finish);
  res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
  if(holdState)held.add(res);else res.end(snapshotBytes);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const observations=[];
 const order=[390,1440,1440,390];
 const release=()=>{holdState=false;for(const response of [...held])response.end(snapshotBytes);};
 try{
  for(const [run,width] of order.entries()){
   const context=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:1,serviceWorkers:'block'});
   const errors=[],external=[];
   try{
    await context.route('**/*',route=>{
     const url=new URL(route.request().url());
     if(url.origin===origin)return route.continue();
     external.push(url.origin);return route.abort();
    });
    await context.addInitScript(()=>{
     localStorage.setItem('qd_device','fayo-synthetic-session');localStorage.setItem('qd_role','edit');
     window.b36LongTasks=[];
     new PerformanceObserver(list=>{for(const item of list.getEntries())window.b36LongTasks.push({start:item.startTime,duration:item.duration});}).observe({type:'longtask',buffered:true});
    });
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
    const cdp=await context.newCDPSession(page);await cdp.send('Performance.enable');
    const startMetric=await metrics(cdp),wireStart=wire.length;
    const started=performance.now();
    await page.goto(origin+(width===390?'/m':'/')+'#/opportunities/quant');
    await page.waitForFunction(()=>document.querySelectorAll('.fy-pool-board .fy-stock-card').length===8);
    await frames(page);
    const coldReadyMs=performance.now()-started;
    const readyMetric=await metrics(cdp);
    const baselineText=await page.locator('.fy-pool-board').innerText();
    assert.match(await page.locator('.fy-snapshot').innerText(),/2026[-/]11[-/]13/,'old source date remains explicit');
    const readyWire=wire.length,latencies=[],samples=[readyMetric];
    for(let action=0;action<5;action++){
     const received=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/state');
     const actionStart=performance.now();
     await page.getByRole('button',{name:'刷新云端数据',exact:true}).click();
     const response=await received;assert.equal(response.status(),200);await response.finished();
     assert.equal(digest(await response.body()),snapshotSha256,'each viewport/action receives the identical payload bytes');
     await frames(page);
     await page.waitForFunction(()=>document.querySelectorAll('.fy-pool-board .fy-stock-card').length===8);
     assert.equal(await page.locator('.fy-pool-board').innerText(),baselineText,'refresh retains identical research results');
     latencies.push(round(performance.now()-actionStart));samples.push(await metrics(cdp));
    }
    const manualWireEnd=wire.length;
    assert.equal(wire.slice(readyWire,manualWireEnd).filter(row=>row.path==='/api/state').length,5,'five completed manual refreshes perform five physical state reads');

    // Reconnection events arrive while one genuine HTTP response is held.
    // Assert the original queue's shared read bound, not a timing/CPU target.
    const burstStart=wire.length;holdState=true;maxActiveState=activeState;
    await page.evaluate(()=>{for(let i=0;i<40;i++)window.dispatchEvent(new Event('online'));});
    const deadline=performance.now()+5000;
    while(held.size===0&&performance.now()<deadline)await sleep(10);
    assert.equal(held.size,1,'recovery enters exactly one physical held state read');
    await page.evaluate(()=>{for(let i=0;i<40;i++)window.dispatchEvent(new Event('online'));});
    await frames(page);assert.equal(held.size,1,'in-flight recovery remains single flight');
    const recoveryStart=performance.now();release();
    await sleep(1100);await frames(page);
    const recoveryReads=wire.slice(burstStart).filter(row=>row.path==='/api/state').length;
    assert.ok(recoveryReads>=1&&recoveryReads<=2,'80 recovery events use at most the active read and one dirty follow-up');
    assert.equal(maxActiveState,1,'physical state requests never overlap');
    assert.equal(activeState,0,'recovery work drains');
    assert.equal(await page.locator('.fy-pool-board').innerText(),baselineText,'coalescing retains the same result');
    assert.match(await page.locator('.fy-snapshot').innerText(),/2026[-/]11[-/]13/,'recovery never restamps the quote date');
    const endMetric=await metrics(cdp);samples.push(endMetric);
    const pageResources=await page.evaluate(()=>({
     resources:performance.getEntriesByType('resource').map(item=>({path:new URL(item.name).pathname,type:item.initiatorType,encodedBodySize:item.encodedBodySize,decodedBodySize:item.decodedBodySize,transferSize:item.transferSize,duration:item.duration})),
     longTasks:window.b36LongTasks,
     overflow:document.documentElement.scrollWidth>innerWidth+1
    }));
    const localWire=wire.slice(wireStart);
    const sourceResources=localWire.filter(row=>row.path.startsWith('/nova/')&&/\.(?:js|mjs|css)$/.test(row.path)).map(row=>{
     assert.equal(row.responseComplete,true,'measured source response completed: '+row.path);
     return {path:row.path,sha256:row.responseSha256};
    }).sort((a,b)=>a.path.localeCompare(b.path));
    assert.ok(sourceResources.some(row=>row.path==='/nova/app.js')&&sourceResources.some(row=>row.path==='/nova/fayo.css'),'the actual native application and stylesheet were measured');
    if(observations.length)assert.deepEqual(sourceResources,observations[0].sourceResources,'both viewports and repeated runs must load identical implementation bytes');
    const byPath={};for(const row of localWire)byPath[row.path]=(byPath[row.path]||0)+1;
    assert.equal(pageResources.overflow,false,'both native layouts remain within their viewport');
    assert.deepEqual(errors,[],'the measured page has no runtime errors');assert.deepEqual(external,[],'no external fetch is attempted');
    observations.push({run:run+1,width,height:900,snapshotSha256,rows:8,manualActions:5,reconnectEvents:80,
     coldReadyMs:round(coldReadyMs),manualResponseMs:latencies,recoveryObservationMs:round(performance.now()-recoveryStart),
     physicalHttp:{requests:localWire.length,byPath,responseBodyBytes:localWire.reduce((sum,row)=>sum+row.responseBytes,0),manualStateReads:5,recoveryStateReads:recoveryReads,maxConcurrentStateReads:maxActiveState},
     browser:{taskSeconds:round(endMetric.TaskDuration-startMetric.TaskDuration),scriptSeconds:round(endMetric.ScriptDuration-startMetric.ScriptDuration),layoutSeconds:round(endMetric.LayoutDuration-startMetric.LayoutDuration),styleSeconds:round(endMetric.RecalcStyleDuration-startMetric.RecalcStyleDuration),
      coldTaskSeconds:round(readyMetric.TaskDuration-startMetric.TaskDuration),sampledHeapPeakBytes:Math.max(...samples.map(sample=>sample.JSHeapUsedSize)),readyHeapBytes:readyMetric.JSHeapUsedSize,finalHeapBytes:endMetric.JSHeapUsedSize,readyNodes:readyMetric.Nodes,finalNodes:endMetric.Nodes,longTasks:pageResources.longTasks},
     sourceResources,resourceTimings:pageResources.resources,hostLoadAverage:os.loadavg(),pageErrors:errors.length,externalRequests:external.length});
   }finally{release();await context.close();}
  }
 }finally{release();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 assert.equal(new Set(observations.map(row=>row.snapshotSha256)).size,1,'all comparisons share one exact response identity');
 const summary=[390,1440].map(width=>{
  const rows=observations.filter(row=>row.width===width),latencies=rows.flatMap(row=>row.manualResponseMs);
  return {width,runs:rows.length,coldReadyMedianMs:round(median(rows.map(row=>row.coldReadyMs))),manualSamples:latencies.length,manualP50Ms:round(median(latencies)),manualP95Ms:round(percentile(latencies,.95)),
   browserTaskMedianSeconds:round(median(rows.map(row=>row.browser.taskSeconds))),sampledHeapPeakBytes:Math.max(...rows.map(row=>row.browser.sampledHeapPeakBytes)),
   physicalRequests:rows.map(row=>row.physicalHttp.requests),recoveryStateReads:rows.map(row=>row.physicalHttp.recoveryStateReads)};
 });
 const report={schemaVersion:1,originalTaskId:'B36',scope:'same synthetic retained research payload and actions, actual native / and /m Chromium pages and localhost HTTP; no physical-device, live-market or production-SLA claim',
  browserVersion:browser.version(),nodeVersion:process.version,platform:process.platform,architecture:process.arch,cpuCount:os.availableParallelism(),viewportOrder:order,snapshotSha256,snapshotBytes:snapshotBytes.length,
  cpuMeaning:'Chromium Performance-domain cumulative task/script/layout/style seconds; not whole-host CPU percentage',heapMeaning:'peak of explicit JSHeapUsedSize samples, not whole-browser RSS or continuous peak',networkMeaning:'physical fixture HTTP requests and response body bytes; no TLS/header accounting or external provider calls',
  timingMeaning:'navigation-to-ready and completed action-to-render observations on this machine; no new performance threshold or production improvement percentage',summary,observations};
 fs.mkdirSync(output,{recursive:true});fs.writeFileSync(path.join(output,'b36-frontend-resource-comparison.json'),JSON.stringify(report,null,2));
 console.log('B36 actual same-load frontend resource comparison '+JSON.stringify({snapshotSha256,summary,browserVersion:report.browserVersion,physicalRequestsBounded:true,externalRequests:0}));
 return report;
}

if(require.main===module){
 const {chromium}=require('playwright'),fixture=require('./fayo-browser-check');
 (async()=>{let browser;try{browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});await runFrontendResourceComparison({browser,fixture,output:process.env.FAYO_QA_DIR||fixture.output});}finally{await browser?.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
}
module.exports={runFrontendResourceComparison};
