'use strict';
// Run directly with Node, Playwright and local Chromium in an isolated
// network namespace. The editor and market are disposable test inputs.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {submitted,openHost,now}=require('./shortline-published-zero.cjs');
async function verify(browser,partial){
 const f=submitted(partial?[3,4,3]:[3,3,3]);
 f.stocks[1].feed={quality:{expiresAt:now+60000}};
 const host=await openHost(f),origin='http://127.0.0.1:'+host.port;
 const report=[];
 try{
  for(const width of [1440,390])for(const pageKind of ['nova','main']){
   const result={width,pageKind,partial,reads:0,writes:0,offOrigin:0,errors:0};
   const page=await browser.newPage({viewport:{width,height:880},isMobile:width===390,hasTouch:width===390,
    timezoneId:'Asia/Shanghai',serviceWorkers:'block'});
   try{
    await page.addInitScript(key=>{localStorage.qd_device=key;localStorage.qd_role='edit';},host.token);
    await page.clock.install({time:now});
    await page.route('**/*',route=>{
     const req=route.request(),url=new URL(req.url());
     if(url.origin!==origin){result.offOrigin++;return route.abort();}
     if(req.method()!=='GET'){result.writes++;return route.abort();}
     if(url.pathname==='/api/shortline')result.reads++;
     return route.continue();
    });
    page.on('pageerror',()=>result.errors++);
    const reply=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/shortline',{timeout:20000});
    reply.catch(()=>{});
    if(pageKind==='nova'){
     await page.goto(origin+'/nova/index.html#/opportunities/shortline',{waitUntil:'domcontentloaded'});
    }else{
     await page.goto(origin+(width===390?'/m':'/'),{waitUntil:'domcontentloaded'});
     await page.locator('[data-go=opp]:visible').first().click({timeout:10000});
     const tab=page.locator('#poolTabs [data-pool-key="shortline"]');
     if(!await tab.isVisible()){
      const group=page.locator('#poolTabs .pool-group summary').filter({hasText:'盘中与短线'});
      if(width===390)await group.tap();else await group.click();
     }
     if(width===390)await tab.tap({timeout:8000});else await tab.click({timeout:8000});
    }
    const response=await reply;
    assert.equal(response.status(),200);
    const d=await response.json();
    assert.deepEqual(d.screening,f.read().screening);
    assert.equal(d.candidates.length,0);
    assert.equal(d.zeroHitsVerified===true,!partial);
    const state=partial?'未判定':'零命中';
    const stamp=page.locator(pageKind==='nova'?'[data-pool-outcome]':'#poolStamp').first();
    await stamp.filter({hasText:state}).waitFor({timeout:8000});
    const label=await stamp.innerText();
    if(partial)assert.doesNotMatch(label,/零命中/);
    else assert.match(label,/零命中/);
    if(pageKind==='nova'){
     const text=await page.locator('[data-shortline-batch]').innerText();
     assert.match(text,partial?/送评 3 条.*排除 2 条.*未判定 1 条/:/送评 3 条.*排除 3 条.*未判定 0 条/);
     assert.equal(await page.locator('.fy-stock-card[data-code]').count(),0);
    }else if(!partial)assert.match(await page.locator('#poolList').innerText(),/原池送评范围内零命中/);
    result.overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
    result.state=state;
    if(!partial){
     await page.clock.pauseAt(now+60000);
     assert.match(await stamp.innerText(),/零命中/);
     await page.clock.fastForward(1);
     const status=pageKind==='nova'?page.getByText(/本批短线初筛已过期/):page.locator('#poolStamp').filter({hasText:'已过期'});
     await status.first().waitFor({timeout:4000});
     result.expired=true;
    }
    assert.equal(result.errors+result.writes+result.offOrigin,0);assert.equal(result.overflow,false);
    report.push(result);
   }catch(error){
    const signals=await page.evaluate(()=>({
     route:location.pathname,stamp:document.querySelector('#poolStamp')?.textContent?.slice(0,20),
     state:document.querySelector('[data-pool-outcome]')?.dataset.poolOutcome,
     tabs:document.querySelectorAll('#poolTabs [data-pool]').length,
     online:navigator.onLine,locked:/请先验证/.test(document.body.innerText)
    }));
    console.error(JSON.stringify({result,signals}));throw error;
   }finally{await page.close();}
  }
 }finally{await host.close();}
 return report;
}
async function main(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{
  const verified=await verify(browser,false),unjudged=await verify(browser,true);
  console.log(JSON.stringify({controlled:true,naturalMarket:false,views:[...verified,...unjudged]}));
 }finally{await browser.close();}
}
if(require.main===module)main().catch(error=>{console.error(error.name,error.message.slice(0,180));process.exitCode=1;});
