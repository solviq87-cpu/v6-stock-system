'use strict';
// Optional arguments [chromium|webkit] [width]. Add --charts for the separate
// search, chart and return journey with the original stock fixture.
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
 // The current server dates its dashboard separately from the envelope.
 // This fixture replays one historical publication, including its dashboard.
 state.dashboard.snapshotDay=state.snapshotDay;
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

const charts=process.argv.includes('--charts');
// Only after verifying that missing minute intervals clear the previous chart,
// replay a full isolated trading day in this test tab. These records carry an
// explicit test source and never enter any market store.
async function replayMinutes(page,day){
 const knownAt=Date.parse(day+'T15:01:00+08:00'),code='600000';
 await page.clock.setFixedTime(new Date(knownAt+60000));
 const minuteBars=[570,780].flatMap(start=>Array.from({length:24},(_,i)=>{
  const minute=start+(i+1)*5,stamp=new Date(minute*60000).toISOString().slice(11,16);
  const open=10+i/100,close=open+(i%2?0.04:-0.03);
  return {date:day+' '+stamp,code,role:'stock',period:'5m',source:'隔离图表样本',
   volumeUnit:'shares',priceBasis:'unadjusted',knownAt,open,high:open+0.06,low:open-0.05,close,volume:100};
 }));
 const origin=new URL(page.url()).origin;
 await page.route(url=>url.origin===origin&&url.pathname==='/api/kline'&&
  url.searchParams.get('code')===code&&url.searchParams.get('day')===day&&
  url.searchParams.get('period')==='minute',r=>r.request().method()==='GET'?
   r.fulfill({json:{ok:true,code,day,status:'observed',minuteBars,canTrade:false,canNotify:false}}):r.fallback());
}
async function stockPeriods(p,name,mobile){
  const q=s=>p.locator(s);
  await q('#searchBtn').click();await q('#searchInput').fill('600000');
  await q('#searchResults [data-stock]').first().click();
  await q('#view-stock').waitFor();await p.waitForFunction(()=>document.querySelector('#stockName').innerText.includes('600000')||document.querySelector('#chartReadout').innerText.includes('最新一根'));
  const reads={},replay={};
  async function check(period,sample=false){
   await q('#kTabs [data-k="'+period+'"]').click();
   await p.waitForFunction(()=>{const t=document.querySelector('#chartReadout').innerText;return t&&!t.includes('正在读取')});
   const drawn=sample||['day','week','month','year'].includes(period);
   if(sample){
    const candles=q('#kline [data-candle]'),step=parseInt(period,10);
    assert.match(await q('#chartReadout').innerText(),/隔离图表样本/);
    assert.equal(await candles.count(),240/step);
    if(mobile)await candles.last().tap();
    else await candles.last().click();
    const selected=await q('#chartReadout').innerText();
    assert.match(selected,/15:00 .*收 10[.]27 元/);
    assert.ok(selected.includes('成交量 '+step*20+' 股'),selected);
    assert.ok(!selected.includes('最新一根'),selected);
   }
   if(drawn)await p.waitForFunction(()=>{const s=document.querySelector('#kline');return s.childElementCount&&Math.abs(s.clientWidth-s.viewBox.baseVal.width)<=1;});
   await q('#chartReadout').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
   const info=await p.evaluate(()=>{
    const r=document.querySelector('#chartReadout').getBoundingClientRect(),style=getComputedStyle(document.documentElement);
    const svg=document.querySelector('#kline'),rect=svg.getBoundingClientRect();
    const ticks=[...svg.querySelectorAll(':scope>text')].map(t=>{const b=t.getBoundingClientRect();return {x:b.left-rect.left,y:b.top-rect.top,w:b.width,h:b.height,px:parseFloat(getComputedStyle(t).fontSize)*t.getScreenCTM().a}});
    const bad=ticks.filter((t,i)=>t.x< -1||t.x+t.w>rect.width+1||t.y< -1||t.y+t.h>rect.height+1||t.px<11.85||
      ticks.slice(i+1).some(o=>Math.min(t.x+t.w,o.x+o.w)>Math.max(t.x,o.x)+1&&Math.min(t.y+t.h,o.y+o.h)>Math.max(t.y,o.y)+1));
    return {ticks:ticks.length,bad,kb:style.getPropertyValue('--kb-inset').trim(),header:document.querySelector('.topbar').getBoundingClientRect().bottom,top:r.top,bottom:r.bottom,viewport:innerHeight,
     readout:document.querySelector('#chartReadout').innerText,overflow:document.documentElement.scrollWidth-innerWidth};
   });
   if(sample)info.candles=await q('#kline [data-candle]').count();
   (sample?replay:reads)[period]=info;
   assert.deepEqual(info.bad,[],name+' '+period+' '+JSON.stringify(info));
   if(drawn)assert.ok(info.ticks>=6);
   else {assert.equal(info.ticks,0);assert.match(info.readout,/缺少完整.*分钟区间/)}

   if(mobile){assert.equal(info.kb,'0px');assert.ok(info.top>=info.header&&info.bottom<info.viewport,JSON.stringify(info))}
   assert.ok(info.overflow<=1);
   if(output&&['day','5m'].includes(period))await p.screenshot({path:path.join(output,name+'-'+period+(sample?'-sample':'')+'.png')});
  }
  const minutes=['5m','15m','30m','60m'];
  for(const period of ['day','week','month','year',...minutes])await check(period);
  const day=reads.day.readout.match(/\d{4}-\d{2}-\d{2}/)[0];
  await replayMinutes(p,day);
  for(const period of minutes)await check(period,true);
  await q('#stockBack').click();await q('#view-home').waitFor();
  return {reads,replay,returned:true};
}

async function exercise(browser,engine,fixture,width,theme){
 const mobile=width<1024,studio=charts||(width===390&&theme==='light')||(width===1280&&theme==='dark');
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
  if(!mobile){
   assert.equal(await link('#deskPeriods').isVisible(),false);
   if(!studio){
    const kpi=link('#kpiRow .kpi').first();
    assert.equal(await kpi.locator('.lb').innerText(),'机会池候选');
    assert.doesNotMatch(await kpi.innerText(),/机会池命中/);
    assert.equal((await link('#deskStampC02').innerText()).split('15:00:01').length,2);
   }
  }
  const source=link('#idxStripCard .idx-source>summary');
  await source.click();
  await link('#idxStripMeta').waitFor();
  if(!mobile)await link('#deskPeriods').waitFor();
  if(!studio)assert.match(await link('#idxStripMeta').innerText(),/tencent-index/);
  await source.click();
  // Keep a press across at least one 250ms countdown repaint. WebKit can
  // otherwise miss a click when a nested timestamp node is replaced.
  const capsule=link('#refreshCapsule');
  assert.ok(await capsule.evaluate(el=>{
   const r=el.getBoundingClientRect();
   return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el;
  }));
  await capsule.click({delay:320});
  await link('#refreshDrawer.open').waitFor({timeout:5000});
  assert.equal(await link('#refreshCapsule').getAttribute('aria-expanded'),'true');
  const header=await link('.topbar').boundingBox(),drawer=await link('#refreshDrawer').boundingBox();
  assert.ok(drawer.y>=header.y+header.height,label+' drawer top');
  if(mobile){
   const bottom=await link('.bottomnav').boundingBox();
   assert.ok(drawer.y+drawer.height<=bottom.y,label+' drawer bottom');
   assert.ok(bottom.y+bottom.height<=844-(width===390?44:10),label+' safe inset');
  }
  await link('#drawerClose').click();
  const nav=target=>link((mobile?'.bottomnav':'.desk-nav')+' [data-go='+target+']').click();
  if(mobile)await page.waitForFunction(()=>getComputedStyle(document.documentElement).getPropertyValue('--kb-inset').trim()==='0px');
  if(charts){
   const result=await stockPeriods(page,engine+'-'+width+'-'+theme,mobile);
   assert.deepEqual(errors,[],label+' chart errors');
   assert.deepEqual(writes,[],label+' chart writes');
   console.log(JSON.stringify({engine,version:browser.version(),width,theme,path:entry,...result,errors,writes}));
   return;
  }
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
  if(mobile)await page.waitForFunction(()=>getComputedStyle(document.documentElement).getPropertyValue('--kb-inset').trim()==='0px');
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
 const [target,size]=process.argv.slice(2).filter(x=>x!=='--charts');
 const selected=target?[target]:Object.keys(engines);
 if(size)assert.ok(widths.includes(Number(size)),'choose a supported viewport');
 const fixture=await createFixture({count:charts?5:3,withQuoteClock:true});
 try{
  for(const engine of selected){
   assert.ok(Object.hasOwn(engines,engine),'choose chromium or webkit');
   const browser=await engines[engine].launch({executablePath:paths[engine]||undefined});
   try{
    for(const width of widths)for(const theme of ['dark','light']){
     if(size&&width!==Number(size))continue;
     await exercise(browser,engine,fixture,width,theme);
    }
   }finally{await browser.close()}
  }
 }finally{await fixture.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
