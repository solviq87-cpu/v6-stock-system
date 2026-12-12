'use strict';
// Only the gated child entry launches a fresh installed browser. No engine,
// account, strategy or real observation is loaded. Only the three-route static HTTP fixture is served.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const assert=require('node:assert/strict'),http=require('node:http');
const ROOT=path.resolve(__dirname,'../../../../..');
const ORIGINAL=path.join(__dirname,'../similar-render-20261212');
const FIXTURE=path.join(ORIGINAL,'fixture.json');
const PLAYWRIGHT='/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js';
const SOURCES=['V6_BO/public/nova/similar-case-readout.mjs','V6_BO/public/nova/ui.js'];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const sourceIdentity=()=>SOURCES.map(p=>{const b=fs.readFileSync(path.join(ROOT,p));return {path:p,bytes:b.length,sha256:sha(b)};});
async function run(dir){
 assert.equal(process.env.DTL47GH_CHILD_AUTHORIZED,'review-receipt-verified');
 assert.ok(path.isAbsolute(dir));assert.equal(fs.statSync(dir).mode&0o777,0o700);
 const save=(name,bytes)=>fs.writeFileSync(path.join(dir,name),bytes,{flag:'wx',mode:0o600});
 const fixtureBytes=fs.readFileSync(FIXTURE),fixture=JSON.parse(fixtureBytes),before=sourceIdentity();
 const plan=JSON.parse(fs.readFileSync(path.join(__dirname,'plan.json')));
 const routeFiles=[path.join(__dirname,'http-document.html'),path.join(ORIGINAL,'original-similar-case-readout.mjs.txt'),path.join(ORIGINAL,'original-ui.js.txt')];
 const routes=new Map(plan.routes.map((r,i)=>{const body=fs.readFileSync(routeFiles[i]);assert.equal(sha(body),r.sha256);assert.equal(body.length,r.bytes);return [r.path,{body,type:r.contentType,sha256:r.sha256}];}));
 for(let i=0;i<SOURCES.length;i++)assert.ok(routes.get('/nova/'+path.basename(SOURCES[i])).body.equals(fs.readFileSync(path.join(ROOT,SOURCES[i]))));
 const httpRequests=[],httpRejected=[];
 const server=http.createServer((req,res)=>{const row=routes.get(req.url);const record={method:req.method,path:req.url,accepted:req.method==='GET'&&!!row};httpRequests.push(record);
  if(!record.accepted){httpRejected.push(record);res.writeHead(404,{'Cache-Control':'no-store'});res.end();return;}
  res.writeHead(200,{'Content-Type':row.type,'Content-Length':row.body.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(row.body);});
 let origin=null;
 const errors=[],requests=[],unexpectedRequests=[];let browser,context,outcome=null,error=null;
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});origin='http://127.0.0.1:'+server.address().port;
  const {chromium}=require(PLAYWRIGHT);
  browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',timeout:10000,
   args:['--no-sandbox','--single-process','--no-zygote','--in-process-gpu','--disable-dev-shm-usage','--disable-gpu','--renderer-process-limit=1','--allow-file-access-from-files']});
  context=await browser.newContext({viewport:{width:1100,height:950},timezoneId:'Asia/Shanghai',locale:'zh-CN',serviceWorkers:'block'});
  const allowed=new Set(plan.routes.map(r=>origin+r.path));
  await context.route('**/*',route=>{const url=route.request().url();requests.push(url);
   if(route.request().method()==='GET'&&allowed.has(url))return route.continue();unexpectedRequests.push(url);return route.abort();});
  const page=await context.newPage();page.setDefaultTimeout(5000);page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/',{waitUntil:'load',timeout:10000});
  outcome=await page.evaluate(async({fixture,rendererUrl})=>{
   const freeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.freeze(x);Object.values(x).forEach(freeze);}return x;};
   freeze(fixture);const inputBefore=JSON.stringify(fixture),calls=[];let transportAttempts=0;
   const {similarCaseReadout}=await import(rendererUrl),host=document.getElementById('fixture-host');
   const controller=new AbortController();
   const ctx={canEdit:true,role:'edit',signal:controller.signal,
    findStock:code=>({code,name:'人工展示标识'}),selectStock:code=>calls.push({kind:'selectStock',code}),
    api:()=>{transportAttempts++;throw Error('DISPLAY_FIXTURE_HAS_NO_API');}};
   const node=similarCaseReadout(fixture.mixed,fixture.scope,ctx,{onResearch:code=>calls.push({kind:'onResearch',code})});
   host.replaceChildren(node);for(const d of node.querySelectorAll('details'))d.open=true;
   window.__dtl47gh={fixture,node,ctx,controller,calls,host,getTransportAttempts:()=>transportAttempts};
   return {inputBefore,inputAfter:JSON.stringify(fixture),mixedText:node.innerText,mixedHtml:node.outerHTML,
    mixedArticles:node.querySelectorAll('article[data-similar-id]').length,actualBrowserUserAgent:navigator.userAgent};
  },{fixture,rendererUrl:origin+'/nova/similar-case-readout.mjs'});
  const mixed=page.locator('#fixture-host [data-similar-cases]');
  assert.equal(outcome.mixedArticles,2);
  for(const text of fixture.expected.mixedVisibleText)assert.ok(outcome.mixedText.includes(text),text);
  save('mixed-visible.txt',outcome.mixedText+'\n');save('mixed-dom.html',outcome.mixedHtml+'\n');
  save('mixed.png',await page.screenshot({fullPage:true}));
  // Exercise only original local click handlers. No server/API callback exists.
  await mixed.getByRole('button',{name:'600001 人工失败展示样本 · 查看当前证券',exact:true}).click();
  await mixed.getByRole('button',{name:'在当前截点研究该股',exact:true}).first().click();
  const guarded=await page.evaluate(()=>{
   const x=window.__dtl47gh,button=x.node.querySelector('button'),before=JSON.stringify(x.calls);
   x.controller.abort();button.click();
   return {beforeCalls:JSON.parse(before),afterCalls:x.calls,hidden:x.node.hidden,remainingChildren:x.node.childElementCount,
    inputAfter:JSON.stringify(x.fixture),transportAttempts:x.getTransportAttempts()};
  });
  assert.deepEqual(guarded.beforeCalls,[{kind:'selectStock',code:'600001'},{kind:'onResearch',code:'600001'}]);
  assert.deepEqual(guarded.afterCalls,guarded.beforeCalls);assert.equal(guarded.hidden,true);assert.equal(guarded.remainingChildren,0);
  const zero=await page.evaluate(async rendererUrl=>{
   const x=window.__dtl47gh,{similarCaseReadout}=await import(rendererUrl),ctx={canEdit:true,role:'edit',signal:new AbortController().signal};
   const node=similarCaseReadout(x.fixture.zero,x.fixture.scope,ctx);x.host.replaceChildren(node);
   return {text:node.innerText,html:node.outerHTML,articles:node.querySelectorAll('article').length};
  },origin+'/nova/similar-case-readout.mjs');
  assert.equal(zero.articles,0);for(const text of fixture.expected.zeroVisibleText)assert.ok(zero.text.includes(text),text);
  save('zero-visible.txt',zero.text+'\n');save('zero-dom.html',zero.html+'\n');
  save('zero.png',await page.screenshot({fullPage:true}));
  const viewer=await page.evaluate(async rendererUrl=>{
   const x=window.__dtl47gh,{similarCaseReadout}=await import(rendererUrl);
   const node=similarCaseReadout(x.fixture.mixed,x.fixture.scope,{canEdit:false,role:'view',signal:new AbortController().signal});
   x.host.replaceChildren(node);return {text:node.innerText,html:node.outerHTML,articles:node.querySelectorAll('article').length,
    inputAfter:JSON.stringify(x.fixture),calls:x.calls,transportAttempts:x.getTransportAttempts()};
  },origin+'/nova/similar-case-readout.mjs');
  assert.ok(viewer.text.includes('需要研究编辑权限'));assert.equal(viewer.articles,0);
  save('viewer-visible.txt',viewer.text+'\n');save('viewer-dom.html',viewer.html+'\n');
  assert.equal(viewer.inputAfter,outcome.inputBefore);assert.equal(guarded.inputAfter,outcome.inputBefore);
  assert.equal(viewer.transportAttempts,0);assert.deepEqual(viewer.calls,guarded.beforeCalls);
  assert.deepEqual(errors,[]);assert.deepEqual(unexpectedRequests,[]);assert.deepEqual(httpRejected,[]);
  outcome={...outcome,abortGuard:guarded,zero,viewer,controlGroups:4,checksPassed:true};
 }catch(e){error={name:e.name,message:e.message,stack:e.stack};}
 finally{if(context)await context.close().catch(()=>{});if(browser)await browser.close().catch(()=>{});if(server.listening)await new Promise(resolve=>server.close(resolve));}
 const after=sourceIdentity(),inputAfter=fs.readFileSync(FIXTURE),unchanged=JSON.stringify(before)===JSON.stringify(after)&&fixtureBytes.equals(inputAfter);
 const result={schemaVersion:1,originalConditions:['47.g','47.h'],classification:'artificial-display-fixture-not-engine-history-or-market-result',
  executedRenderer:'similarCaseReadout',sourceBefore:before,sourceAfter:after,sourceAndFixtureUnchanged:unchanged,
  fixtureSha256:sha(fixtureBytes),fixtureSha256After:sha(inputAfter),outcome,error,pageErrors:errors,
  pageRequests:requests,httpRequests,httpRejected,httpRoutes:plan.routes,networkBoundary:'fresh-user-netns-loopback-only-not-old-all-connect-deny',
  unexpectedRequests,canTrade:false,canNotify:false,marketCalculations:0,strategyEvaluations:0,apiCalls:outcome?.viewer?.transportAttempts??null,
  cssModified:false,formalUiChanged:false,dVisualAcceptanceClaimed:false};
 save('result.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 process.exitCode=error||!unchanged?1:0;
}
if(require.main===module){assert.equal(process.argv[2],'--reviewed-child');assert.equal(process.argv.length,4);
 run(process.argv[3]).catch(e=>{console.error(e.stack||String(e));process.exitCode=1;});}
