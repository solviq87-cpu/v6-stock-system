'use strict';
// Run with the existing Playwright tooling. An optional argument selects one engine.
// All requests use the isolated studio fixture. No real notification or account action.
const assert=require('node:assert/strict');
const path=require('node:path');
const output=process.env.FAYO_TIANSHU_QA_DIR;
const {chromium,webkit}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');

const widths=[375,390,402,430,1024,1280,1440];
const engines={chromium,webkit};
const paths={chromium:process.env.CHROMIUM_PATH||process.env.V6_UI_BROWSER,webkit:process.env.V6_UI_WEBKIT};
const day='2026-11-16',quoteAt=Date.parse(day+'T15:00:01+08:00');

// Replay the same dated, partial quote contract as tianshu-live-browser-check.
// Include a five-digit point value, a confirmed zero, and missing turnover.
async function historical(route){
 const response=await route.fetch(),state=await response.json();
 Object.assign(state,{trading:false,marketClock:{trading:false,day:'2026-11-17'},
  snapshotDay:'20261116',closeSession:{day},marketRecovery:{coverage:[{
   day,kind:'market-distribution',source:'隔离样本',scope:'隔离范围',quoteAt,knownAt:quoteAt,
   adv:3021,dec:1781,flat:233,upLimit:0,downLimit:15,observed:5035,total:5035
  }]}});
 state.dashboard.indices=[['上证','1.000001',3210.55],['深证成指','0.399001',14222.58],
  ['创业板指','0.399006',2078.55],['科创50','1.000688',3021.65]].map(([name,code,price])=>({
   name,code,price,pct:0,quoteAt,tradeDate:day,quoteSource:'tencent-index',receivedAt:quoteAt,
   mode:'index-observation',quoteStatus:'unknown',missingReason:'observation-only-source'
  }));
 await route.fulfill({response,json:state});
}

async function layout(page,label){
 const issues=await page.evaluate(()=>{
  const bad=[];
  if(document.documentElement.scrollWidth>innerWidth+1)bad.push('page width');
  const selector=['.brandrow button','#capState','#capMarketState','#capUpdated','.idx-item span',
   '.breadth-cell .vl','.kpi .vl','.donut-legend .num','.card-title','.bottomnav button',
   '#poolTabs button','.fold-toggle','#kTabs button','#reviewDay','#poolClose input',
   '#poolClose button','#cardIndex button','.view.active .stamp','#searchInput','.mode-banner'];
  for(const node of document.querySelectorAll(selector.join(','))){
   const box=node.getBoundingClientRect();
   if(!box.width||!box.height)continue;
   const name=node.id||node.className||node.localName;
   if(node.clientWidth&&node.scrollWidth>node.clientWidth+1)bad.push(name+' overflows');
   if(node.matches('button,input')&&(box.width<43.9||box.height<43.9))bad.push(name+' under 44px');
   if(node.matches('input')&&parseFloat(getComputedStyle(node).fontSize)<16)bad.push(name+' under 16px');
   if(box.left< -1||box.right>innerWidth+1)bad.push(name+' outside viewport');
   if(node.matches('.brandrow button,.bottomnav button')) {
    const hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
    if(!node.contains(hit))bad.push(name+' covered');
   }
  }
  return bad;
 });
 assert.deepEqual(issues,[],label);
}

async function directory(page,mobile){
 if(mobile)await page.locator('#bottomMore').click();
 const group=page.locator((mobile?'#sideDrawer':'.desk-side')+' .dgroup:has([data-go=more])');
 const toggle=group.locator('.dgroup-head');
 if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
 await group.locator('[data-go=more]').click();
 await page.locator('#cardIndex').waitFor();
}

async function catalog(page,mobile){
 const link=selector=>page.locator(selector);
 await directory(page,mobile);
 const hubs=await link('#hubGrid .hub-card').evaluateAll(items=>items.map(el=>el.dataset.go));
 assert.equal(new Set(hubs).size,9);
 for(const target of hubs){
  await link('#hubGrid [data-go='+target+']').click();
  await link('#view-'+target).waitFor();
  await layout(page,'window '+target);
  await directory(page,mobile);
 }
 const cards=await link('#cardIndex [data-catalog]').evaluateAll(items=>items.map(el=>el.dataset.catalog));
 assert.deepEqual(cards,[...Array(40)].map((_,i)=>'C'+String(i+1).padStart(2,'0')));
 const opened=[];
 for(const id of cards){
  const button=link('[data-catalog='+id+']');
  const view=await button.getAttribute('data-go'),anchor=await button.getAttribute('data-anchor');
  await button.click();
  if(id==='C01'){
   await link('#refreshDrawer').waitFor();
   await link('#drawerClose').click();
  }else{
   await link('#view-'+view).waitFor();
   if(id==='C05')await link('#searchInput').waitFor();
   if(anchor)await link('#'+anchor).waitFor();
   // Read the existing board, daily learning, review and radar details only.
   if(['C17','C23','C37','C38'].includes(id)){
    const read=link('[data-card-load='+id+']');
    await read.click();
    await page.waitForFunction(id=>document.getElementById('cardData-'+id).innerText.trim()&&
     !document.querySelector('[data-card-load='+id+']').disabled,id);
    await layout(page,id);
   }
  }
  await layout(page,'catalog '+id);
  opened.push(id);
  await directory(page,mobile);
 }
 await link('#hubGrid [data-go=opp]').click();
 const pools=await link('#poolTabs [data-pool-key]').evaluateAll(items=>items.map(el=>el.dataset.poolKey));
 assert.equal(new Set(pools).size,22);
 const statuses={};
 for(const key of pools){
  const tab=link('[data-pool-key='+key+']');
  if(!await tab.isVisible())await link('.pool-group:has([data-pool-key='+key+']) summary').click();
  await tab.click();
  await page.waitForFunction(key=>document.querySelector('[data-pool-key='+key+'].active[aria-selected=true]')&&
   document.getElementById('poolStamp').textContent!=='读取中',key);
  statuses[key]=await link('#poolStamp').innerText();
  if(key==='matches'){
   await link('#poolClose .fy-match-history summary').first().click();
   await link('#poolClose input[type=date]').fill(day);
   await link('#poolClose .fy-match-actions button').first().click();
   await link('#poolClose .fy-match-history [role=status]').filter({hasText:/\S/}).waitFor();
  }
  await layout(page,'pool '+key);
 }
 return {hubs,cards:opened,pools:statuses};
}

async function exercise(browser,engine,fixture,width,theme){
 const mobile=width<1024,studio=(width===390&&theme==='light')||(width===1280&&theme==='dark');
 const base='http://127.0.0.1:'+fixture.port;
 const page=await browser.newPage({viewport:{width,height:mobile?844:920},isMobile:mobile,
  hasTouch:mobile,timezoneId:'Asia/Shanghai',colorScheme:theme,serviceWorkers:'block',reducedMotion:'reduce'});
 const errors=[],writes=[],label=engine+' '+width+' '+theme;
 const link=selector=>page.locator(selector);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',req=>{if(req.method()!=='GET')writes.push(new URL(req.url()).pathname)});
 try{
  await page.addInitScript(token=>{
   localStorage.qd_device=token;localStorage.qd_role='edit';localStorage.setItem('fayo-ui-theme-v2','system');
  },fixture.token);
  await page.route('**/*',route=>{
   const req=route.request();
   if(req.method()!=='GET'||new URL(req.url()).origin!==base){
    errors.push('blocked '+req.method()+' '+new URL(req.url()).pathname);return route.abort();
   }
   return route.continue();
  });
  if(!studio)await page.route('**/api/state',historical);
  const entry=mobile?(theme==='dark'?'/m':'/mobile.html'):'/';
  await page.goto(base+entry,{waitUntil:'domcontentloaded'});
  await link('body:not(.booting) #view-home').waitFor({timeout:40000});
  assert.equal(page.url(),base+entry);
  assert.equal(await link('html').getAttribute('data-theme'),theme);
  if(width===390)await page.addStyleTag({content:':root{--bottom-padding:34px}.topbar{padding-top:44px}'});
  assert.equal(await link('#sentCounts .breadth-cell').count(),6);
  if(!studio){
   assert.match(await link('#capUpdated').innerText(),/2026-11-16 15:00:01 北京时间/);
   assert.match(await link('#pulseStamp').textContent(),/历史快照/);
   assert.match(await link('#sentCounts').textContent(),/上涨 3021.*涨停 0/);
   assert.match(await link('#homeBreadthRow').textContent(),/未取得有效成交额/);
   assert.equal(await link('#indexRow').evaluate(row=>row.scrollWidth<=row.clientWidth+1),true,label+' index strip');
  }
  await layout(page,label+' home');
  if(output)await page.screenshot({path:path.join(output,engine+'-'+width+'-'+theme+'.png')});
  const source=link('#idxStripCard .idx-source>summary');
  await source.click();
  await link('#idxStripMeta').waitFor();
  if(!studio)assert.match(await link('#idxStripMeta').innerText(),/tencent-index/);
  await source.click();
  await link('#refreshCapsule').click();
  const header=await link('.topbar').boundingBox(),drawer=await link('#refreshDrawer').boundingBox();
  assert.ok(drawer.y>=header.y+header.height,label+' drawer top');
  if(mobile){
   const bottom=await link('.bottomnav').boundingBox();
   assert.ok(drawer.y+drawer.height<=bottom.y,label+' drawer bottom');
   assert.ok(bottom.y+bottom.height<=844-(width===390?44:10),label+' safe inset');
  }
  await link('#drawerClose').click();
  const nav=target=>link((mobile?'.bottomnav':'.desk-nav')+' [data-go='+target+']').click();
  await nav('stock');
  await layout(page,label+' stock');
  await link('#searchBtn').click();
  await link('#searchInput').fill('学习日报');
  await link('#searchResults [data-anchor=card-C23]').first().click();
  const fold=link('#card-C23 .fold-toggle');
  await fold.click();
  assert.equal(await fold.getAttribute('aria-expanded'),'false');
  await fold.click();
  assert.equal(await fold.getAttribute('aria-expanded'),'true');
  await nav('review');
  await link('#reviewDay').fill(day);
  await link('#readReview').click();
  await layout(page,label+' review');
  await nav('opp');
  await layout(page,label+' opportunity');
  const result=await catalog(page,mobile);
  assert.deepEqual(errors,[],label+' page errors');
  assert.deepEqual(writes,[],label+' writes');
  console.log(JSON.stringify({engine,version:browser.version(),width,theme,path:entry,
   fixture:studio?'studio':'dated-index',...result,errors,writes}));
 }finally{
  await page.unrouteAll({behavior:'wait'});
  await page.close();
 }
}

(async()=>{
 assert.ok(!process.env.V6_ORDER_ACCOUNTS_DIR&&!process.env.V6_PAPER_ACCOUNTS_DIR);
 const selected=process.argv[2]?[process.argv[2]]:Object.keys(engines);
 if(process.argv[3])assert.ok(widths.includes(Number(process.argv[3])),'choose a supported viewport');
 const fixture=await createFixture({count:3,withQuoteClock:true});
 try{
  for(const engine of selected){
   assert.ok(Object.hasOwn(engines,engine),'choose chromium or webkit');
   const browser=await engines[engine].launch({executablePath:paths[engine]||undefined});
   try{
    for(const width of widths)for(const theme of ['dark','light']){
     if(process.argv[3]&&width!==Number(process.argv[3]))continue;
     await exercise(browser,engine,fixture,width,theme);
    }
   }finally{await browser.close()}
  }
 }finally{await fixture.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
