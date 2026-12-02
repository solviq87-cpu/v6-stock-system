'use strict';
// Compare exact source revisions with equal concurrent GET bursts. The only observation
// hook invokes the existing client and returns equality and version, never configuration.
const assert=require('node:assert/strict');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');
const {createFixture}=require(path.resolve('V6_BO/tests/helpers/v6-studio-fixture'));
(async()=>{
 const server=await createFixture({count:0}),waves=[];
 let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  const page=await context.newPage();page.setDefaultTimeout(10000);
  const control=`
window.__qaConfigBurst=async(n)=>{
 const start=performance.now();const results=await Promise.all(Array.from({length:n},()=>api('/api/config',{method:'GET'})));
 const duration=performance.now()-start;
 const first=JSON.stringify(results[0]);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(first));
 const responseSha256=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 return {durationMs:duration,responseSha256,identical:results.every(r=>JSON.stringify(r)===first),
  revision:results[0].revision,serverOk:results[0].ok};
};`;
  await page.route(/\/nova\/app\.js(?:\?|$)/,async route=>{
   const res=await route.fetch();await route.fulfill({response:res,body:await res.text()+control});
  });
  const base='http://127.0.0.1:'+server.port;
  await page.goto(base+'/#/pulse/overview');
  await page.locator('.fy-gate input[name=password]').fill(server.password);
  await page.getByRole('button',{name:'进入绯曜',exact:true}).click();
  await page.getByRole('button',{name:'刷新云端数据',exact:true}).waitFor();
  // Wait for the native favorites read on entry to finish before the measured window.
  const warm=await page.evaluate(()=>window.__qaConfigBurst(1));
  assert.equal(warm.serverOk,true);
  await page.waitForTimeout(250);
  let observed=null;
  page.on('request',req=>{
   if(observed&&req.method()==='GET'&&req.url()===base+'/api/config')observed.push(req);
  });
  for(let wave=0;wave<4;wave++){
   const reads=[];observed=reads;
   const result=await page.evaluate(()=>window.__qaConfigBurst(20));
   observed=null;
   assert.equal(result.serverOk,true);assert.equal(result.identical,true);assert.equal(result.revision,warm.revision);assert.equal(result.responseSha256,warm.responseSha256);
   const sizes=await Promise.all(reads.map(async req=>{await (await req.response()).finished();return req.sizes();}));
   assert.ok(reads.length>=1);
   waves.push({...result,callers:20,httpRequests:reads.length,
    httpBodyBytes:sizes.reduce((n,s)=>n+s.responseBodySize,0),
    httpRequestHeaderBytes:sizes.reduce((n,s)=>n+s.requestHeadersSize,0)});
  }
  assert.equal((await server.request('/api/config')).body.revision,warm.revision);
  await context.close();
  console.log(JSON.stringify({head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
   node:process.version,browser:browser.version(),scope:'same-route-local-fixture-controlled-concurrent-GET',measuredWrites:0,waves}));
 }finally{await browser?.close();await server.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
