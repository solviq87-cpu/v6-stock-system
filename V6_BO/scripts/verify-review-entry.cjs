'use strict';
// Synthetic decisions and events only. Exercise real worker, journal, HTTP and
// both default product routes. No response replacement or live notifications.
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const {freezeBoard,dailyReview}=require('../src/core/daily-pick-review');
const {appendEvent}=require('../src/core/research-workspace-store');
const {chromium}=require('playwright');
const path=require('node:path'),assert=require('node:assert/strict');
const day='2026-11-20',at=Date.parse(day+'T10:10:00+08:00'),target='2026-11-23',after=Date.parse(target+'T16:10:00+08:00');
const authorize=()=>true;
function board(now=at){
 const decisionId='a'.repeat(64);
 return {authority:'fayo-decision-center',schemaVersion:1,day,calculatedAt:now,sessionOpen:true,ruleVersion:'native-test-rule',
  scan:{status:'finished',validQuotes:2,examined:2},weather:{status:'green',canConsider:true},reasons:[],reviewControls:[
   {code:'600021',role:'blocked',reason:'test only',exclusionKind:'quote-gate',price:10,
    source:'tencent',priceBasis:'unadjusted',quoteAt:now-500,receivedAt:now-200}],
  cards:[{code:'600000',authority:'fayo-decision-center',day,decisionId,reason:'原量价',priceBasis:'unadjusted',
   plan:{decisionId,buyLow:9.8,buyHigh:10,target:12,stop:9},quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:now-500,receivedAt:now-200},
   resonanceStrategies:[{id:'volume',label:'量价'}],conclusion:{evidence:[]}}]};
}
function observe(root,bar,now=after,symbol='600000'){
 const b={date:target,open:9,high:12,low:8,close:9.5,volume:9000,knownAt:after-3000,corporateAction:false,corporateActionKnownAt:after-4000,...bar};
 return appendEvent(root,'analysis',{asOf:now-2000,symbol,provider:'tencent',observationHash:'f'.repeat(64),priceBasis:'unadjusted',bars:[b]},
  {requestId:'source_'+symbol+'_'+now,now});
}
async function run(){
 const f=await createFixture({count:0});
 const root=path.join(f.tmp,'data/daily-pick-research'),workspaceRoot=path.join(f.tmp,'data/research-workspace');
 const cfg={day,root,workspaceRoot,authorize};
 let browser;
 try{
  const freeze=freezeBoard(root,board(),{now:at,authorize});
  observe(workspaceRoot,{close:10});
  observe(workspaceRoot,{close:9},after,'600021');
  dailyReview({...cfg,save:true,now:after+1000});
  const endpoint='/api/decision-center/pick-review?day='+day;
  assert.equal((await f.request(endpoint,'GET',null,f.viewerToken)).body.result,undefined);
  const origin='http://127.0.0.1:'+f.port;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const views=[],errors=[],pages=[];
  for(const [route,width] of [['/',1440],['/m',390]]){
   const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:900},hasTouch:width===390});
   page.setDefaultTimeout(10000);
   page.on('pageerror',e=>errors.push(e.name));
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await page.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},f.token);
   await page.goto(origin+route,{waitUntil:'domcontentloaded'});
   await page.locator('[data-go="review"]:visible').first().click();
   await page.locator('#reviewDay').fill(day);
   pages.push({page,route,width});
  }
  for(const conflict of [false,true]){
   if(conflict){
    observe(workspaceRoot,{close:9.5},after+5000);
    observe(workspaceRoot,{close:9.5},after+5000,'600021');
   }
   for(const {page,route,width} of pages){
    const [response]=await Promise.all([page.waitForResponse(r=>r.url().startsWith(origin+endpoint)),page.locator('#readReview').click()]);
    const result=(await response.json()).result;
    const original=result.rows.find(row=>row.code==='600000');
    assert.equal(original.freezeHash,freeze.hash);
    assert.equal(original.windows.find(w=>w.days===1).changePct,0);
    assert.equal(original.reviewPaths.find(w=>w.days===1).status,conflict?'conflict':'observed');
    const row=page.locator('#reviewRows [data-review-row]').first();
    await row.getByText(conflict?'多个原始版本冲突':'+0.0%',{exact:true}).first().waitFor();
    assert.match(await row.innerText(),/600000/);
    assert.match(await row.innerText(),/10\.00/);
    assert.match(await page.locator('#reviewStats').innerText(),conflict?/0 \/ 1/:/1 \/ 1/);
    const controls=page.locator('#reviewControls');
    await controls.locator('summary').click();
    const audit=await controls.locator('div').innerText();
    assert.match(audit,/600021 · 排除 · 报价门禁/);
    assert.match(audit,conflict?/后效待核对/:/毛变动 -10.00% · 超额 未知/);
    assert.match(audit,/分类及效果未知/);
    assert.doesNotMatch(audit,/正确拒绝 [0-9]|漏选 [0-9]/);
    assert.equal(result.counts.selected,1);
    await row.click();
    assert.ok((await page.locator('#reviewDetail').innerText()).includes(freeze.hash));
    assert.ok(await page.locator('#reviewDetail').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    const detail=await page.locator('#reviewDetail').innerText();
    assert.match(detail,conflict?/T\+1 成熟 0\/1 .*待核验 1 · 上涨占比与分位数未知/:/T\+1 成熟 1\/1 .*上涨 0\/1（0.00%） · P25\/P50\/P75/);
    const horizons=Array.from(detail.matchAll(/T\+(\d+) 成熟/g),m=>Number(m[1]));
    assert.deepEqual(horizons,[1,3,5,10,20]);
    const menu=page.locator(width===390?'#sideDrawer':'.desk-side').locator('.dgroup').filter({has:page.locator('[data-anchor="card-C23"]')});
    if(width===390)await page.locator('#menuBtn').tap();
    if(await menu.locator('.dgroup-head').getAttribute('aria-expanded')!=='true')await menu.locator('.dgroup-head').click();
    await menu.locator('[data-anchor="card-C23"]').click();
    const [cardReply]=await Promise.all([page.waitForResponse(r=>r.url()===origin+endpoint),
      page.locator('[data-card-load="C23"]').click()]);
    const selected=(await cardReply.json()).result.rows.find(r=>r.role==='selected');
    assert.equal(selected.freezeHash,freeze.hash);
    const cohort=page.locator('#cardData-C23 [data-review-cohort="'+day+'"]');
    await cohort.locator('summary').click();
    const evidence=await cohort.locator('p').innerText();
    assert.ok(detail.includes(evidence),evidence);
    assert.ok(evidence.includes(freeze.hash)&&evidence.includes('600000 · 冻结价 10 元'));
    assert.ok(evidence.includes(conflict?'T+1 多个原始版本冲突':'T+1 平盘 0%'));
    assert.deepEqual(Array.from(evidence.matchAll(/T\+(\d+) /g),m=>Number(m[1])),horizons);
    assert.ok(await cohort.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.locator('[data-go="review"]:visible').first().click();
    await page.locator('#reviewDay').fill(target);
    assert.equal(await cohort.count(),0);
    assert.equal(await page.locator('#reviewRows [data-review-row]').count(),0);
    assert.equal(await page.locator('#reviewDetail').textContent(),'');
    if(conflict){
     // Only strip fields from the original read. A missing price must not become zero.
     await page.route(origin+endpoint,async route=>{
      const response=await route.fetch(),json=await response.json();
      const item=json.result.rows.find(r=>r.role==='selected');
      delete item.price;delete item.windows;
      await route.fulfill({response,json});
     },{times:1});
     await page.locator('#reviewDay').fill(day);
     await page.locator('#readReview').click();
     const incomplete=page.locator('#reviewRows [data-review-row]').first();
     await incomplete.click();
     const text=await page.locator('#reviewDetail').innerText();
     assert.ok(text.includes('冻结价 待核验'));
     assert.equal((text.match(/原档案不可用或超出复核范围/g)||[]).length,5);
     assert.ok(!text.includes('平盘 0%'));
    }
    await page.locator('#reviewDay').fill(day);
    views.push({route,width,conflict,missingPriceAndWindows:conflict,sharedEvidence:evidence,dayChangedCleared:true,audit,horizons,detailFits:true,originalZeroPreserved:true,freezeMatched:true,mature:conflict?0:1,selected:1});
   }
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({synthetic:true,externalNotifications:0,viewerDenied:true,views}));
 }finally{await browser?.close();await f.close();}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1;});
