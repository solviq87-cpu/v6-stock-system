'use strict';
// Actual installed Service Worker over loopback, with real current static files.
// This test server has no financial data, credentials, account writes or trading API.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(process.env.FAYO_REVIEW_ROOT||'/workspace/fayo-m-unified-review');
const publicRoot=path.join(root,'V6_BO/public'),out=path.resolve(__dirname,'actual-sw');
fs.mkdirSync(out,{recursive:true});
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const requests=[];
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');requests.push({path:url.pathname,method:req.method});
 if(url.pathname.startsWith('/api/')){res.writeHead(401,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({ok:false,locked:true,needAuth:true,error:'Isolated Service Worker verification: no account or data source configured'}));return;}
 const route=['/','/m'].includes(url.pathname)?'/nova/index.html':url.pathname;
 let file;try{file=path.resolve(publicRoot,'.'+decodeURIComponent(route));}catch{res.writeHead(400);res.end();return;}
 if(!file.startsWith(publicRoot+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end('Not found');return;}
 const ext=path.extname(file);res.writeHead(200,{'content-type':({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml'})[ext]||'application/octet-stream'});res.end(fs.readFileSync(file));
});
let browser;
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-background-networking','--disable-component-update','--disable-sync']});
 const context=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'allow'}),external=[];
 await context.route('**/*',route=>{if(new URL(route.request().url()).origin!==origin){external.push(route.request().url());return route.abort();}return route.continue();});
 const page=await context.newPage();await page.goto(origin,{waitUntil:'domcontentloaded'});
 await page.evaluate(async()=>{await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;});
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:15000});
 const stored=await page.evaluate(async()=>{
  const names=(await caches.keys()).filter(n=>n.startsWith('quant-dashboard-m-'));const rows=[];
  for(const name of names)for(const request of await (await caches.open(name)).keys())rows.push(new URL(request.url).pathname+new URL(request.url).search);
  return {names,rows};
 });
 assert.equal(stored.names.length,1);assert.ok(stored.rows.length>=43);
 assert.equal(new Set(stored.rows).size,stored.rows.length);
 assert.ok(stored.rows.every(p=>!/^\/(?:api|srcpkg)\//.test(p)&&!/[?&](?:token|auth|secret|credential|password|sharecode)=/i.test(p)));
 const modules=['/nova/home-session.mjs','/nova/home-pick-readout.mjs'];
 const read=urls=>page.evaluate(async paths=>{const rows=[];for(const p of paths){const r=await fetch(p);rows.push({path:p,status:r.status,text:await r.text(),cacheControl:r.headers.get('cache-control')});}return rows;},urls);
 await read(['/nova/home-session.mjs?secret=isolated']);
 const sensitiveCached=await page.evaluate(async()=>{for(const name of await caches.keys())if((await (await caches.open(name)).keys()).some(r=>new URL(r.url).searchParams.has('secret')))return true;return false;});
 assert.equal(sensitiveCached,false);
 await context.setOffline(true);const offlineModules=await read(modules);
 for(const row of offlineModules){assert.equal(row.status,200);assert.equal(row.text,fs.readFileSync(path.join(publicRoot,row.path),'utf8'));}
 const denied=await read(['/api/state','/nova/home-session.mjs?secret=isolated']);
 for(const row of denied){assert.equal(row.status,503);assert.equal(row.cacheControl,'no-store');}
 await page.reload({waitUntil:'domcontentloaded'});await page.locator('.fy-gate').waitFor({state:'visible',timeout:10000});
 await page.screenshot({path:path.join(out,'isolated-offline-gate-390.png')});await page.setViewportSize({width:1366,height:900});await page.screenshot({path:path.join(out,'isolated-offline-gate-1366.png')});
 assert.equal(external.length,0);
 const result={scope:'Actual Chromium Service Worker install/activation/cache/offline module reads over a static loopback test server; no financial data or real authentication',passed:true,cache:stored,offlineModules:offlineModules.map(r=>({path:r.path,status:r.status,sha256:digest(r.text)})),privateAndSecretOffline:denied.map(({path,status,cacheControl})=>({path,status,cacheControl})),externalPageRequests:external.length,apiOnlyDenied:true,realDevice:false,mainlandNetwork:false,fullOfflineInstaller:false,sourceChanged:false};
 fs.writeFileSync(path.join(out,'receipt.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({passed:true,cachedResources:stored.rows.length,offlineModules:modules.length,privateOffline503:denied.length,realServiceWorker:true}));
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));});
