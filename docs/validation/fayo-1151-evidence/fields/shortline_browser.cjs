#!/usr/bin/env node
'use strict';
// #168 FD116 POOL22. Run in V6_BO with Node 22, Playwright, Chromium and
// loopback only. A controlled UI cross-check is not live-market approval.
const path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {fixture,openHost,now}=require(path.resolve('tests/helpers/fayo-1151-shortline-fixture'));
const report={controlled:true,naturalMarket:false,authorityGranted:false,views:[]};
(async()=>{
 const f=fixture(6);
 f.pool[3].boards=3;f.pool[4].riskBlocked=true;f.stocks[5].firstKnownAt=f.state.stocksAt+1;
 f.stocks[1].sourceReceipt={quality:{expiresAt:now+60000}};
 const host=await openHost(f),origin='http://127.0.0.1:'+host.port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
  for(const width of [1440,390]){
   const view={width,reads:0,writes:0,offOrigin:0,errors:0};
   report.views.push(view);
   const page=await browser.newPage({viewport:{width,height:860},isMobile:width<500,hasTouch:width<500,
    timezoneId:'Asia/Shanghai',serviceWorkers:'block'});
   await page.addInitScript(key=>{localStorage.qd_device=key;localStorage.qd_role='edit';},host.token);
   await page.clock.install({time:now});
   await page.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==origin){view.offOrigin++;return route.abort();}
    if(req.method()!=='GET'){view.writes++;return route.abort();}
    if(u.pathname==='/api/shortline')view.reads++;
    return route.continue();
   });
   page.on('pageerror',()=>view.errors++);
   const reply=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/shortline',{timeout:10000});
   await page.goto(origin+'/nova/index.html'+'#/opportunities/shortline',{waitUntil:'domcontentloaded'});
   const response=await reply.catch(async error=>{
    view.status=await page.evaluate(()=>({online:navigator.onLine,route:location.hash.split('?')[0].slice(0,32),
      owner:!!localStorage.qd_device,auth:/请先验证/.test(document.body.innerText),offline:/离线/.test(document.body.innerText),
      shortline:/短线速览/.test(document.body.innerText),failure:/读取未完成|加载失败/.test(document.body.innerText)}));
    throw error;
   });
   assert.equal(response.status(),200);
   const result=await response.json();
   assert.deepEqual(result.candidates,f.read().candidates);
   await page.locator('[data-shortline-batch]').waitFor({timeout:8000});
   const facts=await page.locator('[data-shortline-batch]').innerText();
   assert.match(facts,/符合 3 条.*排除 1 条.*未判定 2 条/);
   const cards=page.locator('.fy-stock-card[data-code]');
   assert.equal(await cards.count(),3);
   const codes=await cards.evaluateAll(nodes=>nodes.map(node=>node.dataset.code));
   assert.deepEqual(codes,result.candidates.map(r=>r.code));
   for(const row of result.candidates){
    const text=await page.locator('.fy-stock-card[data-code="'+row.code+'"]').innerText();
    assert.ok(text.includes(row.name)&&text.includes(row.code));
    assert.ok(text.includes('精选原池第 '+row.originalRank+' 条')&&text.includes('仅供研究'));
    assert.match(text,/原报价.*实收.*入选/);
   }
   view.fieldMatches=codes.length;
   view.overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
   await page.clock.pauseAt(now+60000);
   view.atCutoff=await cards.count();
   await page.clock.fastForward(1);
   view.afterCutoff=await cards.count();
   view.expired=await page.getByText(/本批短线初筛已过期/).count()>0;
   assert.equal(view.atCutoff,3);assert.equal(view.afterCutoff,0);assert.equal(view.expired,true);
   assert.equal(view.overflow,false);assert.equal(view.errors+view.writes+view.offOrigin,0);
   await page.close();
  }
 }finally{await browser?.close();await host.close();console.log(JSON.stringify(report));}
})().catch(error=>{console.error(error.name,error.code||'',String(error.message).slice(0,140));process.exitCode=1;});
