'use strict';
// Run with the same Playwright installation as V6 UI Browser. No production traffic.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');

(async()=>{
 const fixture=await createFixture({count:3});
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  for(const width of [360,1440]){
   const page=await browser.newPage({viewport:{width,height:850},timezoneId:'UTC',serviceWorkers:'block'});
   const errors=[],writes=[],calls=[];
   page.on('pageerror',err=>errors.push(err.message));
   page.on('request',req=>{
    const url=new URL(req.url());
    if(!url.pathname.startsWith('/api/'))return;
    calls.push(url.pathname);
    if(req.method()!=='GET')writes.push(url.pathname);
   });
   await page.addInitScript(token=>{localStorage.qd_device=token;localStorage.qd_role='edit'},fixture.token);
   let fail=false;
   const day='2026-11-16',quoteAt=Date.parse(day+'T15:00:01+08:00');
   await page.route('**/api/state',async route=>{
    if(fail)return route.fulfill({status:503,json:{ok:false,error:'读取失败'}});
    const response=await route.fetch(),state=await response.json();
    const row={name:'隔离样本',code:'600000',price:11,pct:0,quoteAt,quoteSource:'tencent',focused:true};
    Object.assign(state,{trading:false,marketClock:{trading:false,day:'2026-11-17'},snapshotDay:'20261116',
     closeSession:{day},lianbanList:[{...row,level:2},{...row,code:'600001',level:3}],
     marketRecovery:{coverage:[{day,kind:'market-distribution',source:'隔离样本',scope:'隔离范围',quoteAt,knownAt:quoteAt,
      adv:3,dec:1,flat:2,upLimit:0,downLimit:1,observed:6,total:6}]}});
    Object.assign(state.dashboard,{rows:[row],sectors:[{name:'测试板块',pct:0}],
     indices:[{name:'上证',code:'1.000001',price:3210.55,pct:0,quoteAt,tradeDate:day,
      quoteSource:'tencent-index',receivedAt:quoteAt,mode:'index-observation',quoteStatus:'unknown',missingReason:'observation-only-source'}]});
    return route.fulfill({response,json:state});
   });
   await page.goto('http://127.0.0.1:'+fixture.port+(width===360?'/m':'/'));
   await page.waitForSelector('body:not(.booting)',{timeout:40000});
   const text=id=>page.locator(id).textContent();
   assert.match(await text('#pulseTime'),/2026-11-16 15:00:01 北京时间/);
   assert.match(await text('#pulseStamp'),/历史快照/);
   assert.match(await text('#sentCounts'),/上涨 3.*平盘 2.*涨停 0/);
   assert.equal(await text('#sentPct'),'50%');
   assert.match(await text('#homeSectorList'),/测试板块/);
   assert.match(await text('#homeStockList'),/隔离样本/);
   assert.doesNotMatch(await page.locator('#view-home').innerText(),/ready · 演示|1\.184|18\.4%/);
   assert.equal(calls.filter(x=>x==='/api/holdings').length,1);
   assert.equal(calls.filter(x=>x==='/api/state').length,1);
   assert.equal(await page.locator(width===360?'.index-cell':'#kpiRow .kpi').evaluateAll(rows=>
    rows.every(x=>x.scrollWidth<=x.clientWidth+1&&x.getBoundingClientRect().right<=innerWidth)),true);
   const sizes=await page.evaluate(async()=>{
    const result=[];
    for(const id of ['focused','relay-second','relay-next'])result.push((await TianShuAPI.opportunities(id)).data.pool.idx.length);
    return result;
   });
   assert.deepEqual(sizes,[1,1,2]);
   const refresh=()=>page.locator('#refreshNow').evaluate(button=>button.click());
   fail=true;await refresh();await page.waitForSelector('#degradeNote.show',{state:'attached'});
   assert.equal(await text('#pulsePeriod'),'15');
   fail=false;await refresh();await page.waitForSelector('#degradeNote.show',{state:'detached'});
   assert.equal(await text('#pulsePeriod'),'5');
   assert.match(await text('#pulseStamp'),/历史快照/);
   assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
   await page.close();
   console.log('TianShu live isolated HTTP and Chromium passed',width);
  }
 }finally{await browser?.close();await fixture.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
