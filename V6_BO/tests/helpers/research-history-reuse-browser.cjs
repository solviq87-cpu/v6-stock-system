'use strict';
// Run with isolated Playwright + Chromium. Actual native records page, edit
// session, local server, worker, sealed journal; zero external fetch and writes.
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');
const {createFixture}=require('./v6-studio-fixture');
const {seed}=require('../fayo-history-evidence-reuse.test');
const S=require('../../src/core/research-workspace-store');
const evidencePath='/api/research/evidence-workbench';
const historyLabel='同类历史样本后来怎样？';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const width of [1366,390]){
   const app=await createFixture({count:0});let context;
   try{
    const origin='http://127.0.0.1:'+app.port,root=path.join(app.tmp,'data/research-workspace'),{run,archived}=seed(root);
    context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
    const historyRequests=[],replyStatus=[],errors=[],external=[];
    await context.route('**/*',route=>{
     if(new URL(route.request().url()).origin===origin)return route.continue();
     external.push(new URL(route.request().url()).origin);return route.abort();
    });
    await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},app.token);
    const page=await context.newPage();page.setDefaultTimeout(14000);
    page.on('pageerror',error=>errors.push(error.message));
    page.on('response',response=>{const url=new URL(response.url());if(url.pathname.startsWith('/api/research/'))replyStatus.push([url.pathname,url.searchParams.get('mode'),response.status()]);});
    page.on('request',request=>{
     const url=new URL(request.url());
     if(url.pathname===evidencePath)historyRequests.push({method:request.method(),query:Object.fromEntries(url.searchParams)});
    });
    await page.goto(origin+(width===390?'/m':'/')+'#/lab/records',{waitUntil:'domcontentloaded'});
    const read=page.getByRole('button',{name:'读取研究档案',exact:true});
    const manualRead=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/research/workspace');
    await read.click();await manualRead;
    // A manual read can render over the prior panel. Test clicks on its settled
    // selected version, not on controls from the view being superseded.
    await page.waitForFunction(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent==='读取研究档案');
     return !!b&&!b.disabled&&[...document.querySelectorAll('[role=status]')].some(x=>x.textContent.startsWith('已读取'));});
    await read.focus();
    const button=page.getByRole('button',{name:historyLabel,exact:true});
    await button.click();
    try{await page.getByText(/这是条件分组描述，不是五维相似匹配/).waitFor();}
    catch(error){throw Error(JSON.stringify({width,replyStatus,errors,historyRequests,readout:(await page.locator('.fy-record-detail').innerText()).slice(-7000)}),{cause:error});}
    assert.equal(historyRequests.length,1,'one history click must occupy one worker request, not two competing reads: '+JSON.stringify(historyRequests.map(x=>x.query.mode)));
    const first=historyRequests[0];assert.equal(first.method,'GET');
    assert.equal(first.query.mode,'evidence-gaps');assert.equal(first.query.include,'similar');
    assert.equal(first.query.runId,run.hash);assert.equal(first.query.symbol,run.data.symbol);
    await page.getByText('原判断截点',{exact:true}).waitFor();await page.getByText('查看截点',{exact:true}).waitFor();
    const readout=page.locator('[data-research-comparable-samples]');
    await readout.getByText('fourteen / 5 日 · descriptive-only',{exact:true}).click();
    assert.match(await readout.innerText(),/已知|成熟结果/);
    assert.match(await readout.innerText(),/匹配研究数\s*2/);
    assert.match(await readout.innerText(),/五维 neighbours/);
    const geometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(geometry.scroll<=geometry.width+2);
    // Hold a real JSON reply after the worker returns, change the user's
    // question, then release it. The old history content must not reappear.
    let held,release,done,markHeld,markDone;held=new Promise(r=>{markHeld=r;});done=new Promise(r=>{markDone=r;});
    const gate=new Promise(r=>{release=r;});const pattern=/\/api\/research\/evidence-workbench\?.*include=similar/;
    await page.route(pattern,async route=>{try{const response=await route.fetch();markHeld(response.status());await gate;await route.fulfill({response});}
     catch{markHeld(null);}finally{markDone();}});
    const bounded=promise=>Promise.race([promise,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('isolated response gate timeout')),8000);timer.unref();})]);
    try{
     await button.click();assert.equal(await bounded(held),200);
     await page.getByRole('button',{name:'为什么入选？',exact:true}).click();
     await page.getByText(/以下仅为该封存版本有证据支持/).waitFor();
     release();await bounded(done);assert.equal(await readout.count(),0);
     assert.match(await page.locator('.fy-record-detail').innerText(),/原判断截点/);
    }finally{release();}
    assert.equal(historyRequests.filter(x=>x.query.mode==='similar').length,0);
    assert.ok(historyRequests.every(x=>x.method==='GET'));assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    assert.equal(JSON.stringify(S.readEvents(root)),archived);
    console.log(JSON.stringify({width,historyRequestsPerClick:1,archivedMatched:2,server:'real loopback worker',fiveDimensional:'pending',lateReplyDiscarded:true,archiveUnchanged:true,external:0}));
   }finally{await context?.close();await app.close();}
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
