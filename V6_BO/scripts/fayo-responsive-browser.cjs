'use strict';
// Original authenticated Nova assets and isolated server. No external requests,
// device credentials, production data or notification dispatch.
const {chromium,webkit}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const out=process.env.FAYO_RESPONSIVE_DIR;
const actions=process.argv.includes('--actions');
const widths=[375,390,402,430,1024,1280,1440];
const pages=['pulse/market-overview','pulse/stock','pulse/chart','pulse/sectors','assets/risk','assets/holdings',
 'inbox/all','lab/learning','pulse/review','inbox/push'];
async function geometry(page,route){
 await page.locator('main[data-fy-current-route="'+route+'"]').waitFor();
 await page.locator('main [data-pending-route]').waitFor({state:'detached'});
 await page.evaluate(()=>document.fonts.ready);
 assert.equal(await page.locator('main').getByText('该工作空间暂时未能打开',{exact:true}).count(),0,route);
 const errors=await page.evaluate(()=>{
  const issues=[],root=document.documentElement;
  if(root.scrollWidth>innerWidth+1)issues.push('page '+root.scrollWidth);
  const selector=['.fy-header button','.fy-topbar-status span','.fy-workspace-heading h1',
   '.fy-workspace-actions button','.fy-workspace-nav button','.fy-dock button','main :is(h1,h2,h3,summary)',
   '.fy-radar-history button','.fy-pool-nav button','.fy-radar-history input'];
  for(const e of document.querySelectorAll(selector.join(','))){
   const r=e.getBoundingClientRect(),s=getComputedStyle(e);
   if(!r.width||!r.height||!e.clientWidth)continue;
   const label=e.innerText?.slice(0,32)||e.getAttribute('aria-label');
   if(e.scrollWidth>e.clientWidth+2&&!['auto','scroll'].includes(s.overflowX)||
      e.scrollHeight>e.clientHeight+2&&['clip','hidden'].includes(s.overflowY))
    issues.push([label,'overflow',e.clientWidth,e.scrollWidth,e.clientHeight,e.scrollHeight]);
   if(e.matches('.fy-workspace-actions button')&&r.height>54)issues.push([label,'wrapped']);
   if(e.closest('.fy-header,.fy-workspace-heading,.fy-dock')&&(r.left< -1||r.right>innerWidth+1))issues.push([label,'outside']);
   if(innerWidth<820&&e.matches('.fy-header button,.fy-workspace-actions button,.fy-dock button,.fy-radar-history button,.fy-workspace-nav button')&&r.height<43.9)
    issues.push([label,'touch',r.height]);
  }
  return issues;
 });
 assert.deepEqual(errors,[],route+' '+JSON.stringify(errors));
}
// Exercise the header and recovery paths separately from the full directory.
// The only accepted write is a favorite change on this temporary fixture,
// immediately followed by the opposite change through the same control.
async function headerActions(p,mobile,state){
 const button=name=>p.getByRole('button',{name,exact:true});
 const identity=p.getByRole('dialog',{name:'身份与访问'});
 await button('账户与授权').click();
 await identity.waitFor();
 await identity.getByRole('button',{name:'关闭',exact:true}).click();
 await identity.waitFor({state:'detached'});
 if(mobile){
  const menu=p.getByRole('dialog',{name:'全部中心'});
  await button('收起或展开导航').click();
  await menu.getByRole('button',{name:'关闭'}).click();
  await menu.waitFor({state:'hidden'});
 }
 const favorite=p.locator('.fy-workspace-actions>button[aria-pressed]');
 const original=await favorite.getAttribute('aria-pressed');
 assert.ok(['true','false'].includes(original));
 for(const pressed of [String(original!=='true'),original]){
  const response=p.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/config');
  await favorite.click();
  assert.ok((await response).ok());
  await p.locator('.fy-workspace-actions>button[aria-pressed="'+pressed+'"]:enabled').waitFor();
  assert.equal(await favorite.innerText(),pressed==='true'?'已收藏':'收藏工作区');
  await geometry(p,'pulse/overview');
 }
 const refresh=button('刷新云端数据'),updated=p.locator('.fy-topbar-updated');
 // Restoring the temporary favorite can cause a successful state SSE read.
 // Drain only replies already accepted before injecting the failure. The
 // failed request must never be compared with a superseded success stamp.
 state.fail=true;
 await Promise.all([...state.inFlight]);
 await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 const lastRead=await updated.innerText();
 assert.match(lastRead,/^读取 \d{2}:\d{2}:\d{2}$/);
 const refused=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/state'&&r.status()===503);
 await refresh.click();
 assert.equal((await refused).status(),503);
 await p.locator('.fy-topbar-market[data-state=offline]').waitFor();
 assert.equal(await updated.innerText(),lastRead);
 await geometry(p,'pulse/overview');
 if(out&&state.name.endsWith('375-light'))await p.screenshot({path:path.join(out,state.name+'-offline.png')});
 state.fail=false;
 await refresh.click();
 await p.locator('.fy-topbar-market:not([data-state=offline])').waitFor();
 await geometry(p,'pulse/overview');
 const success=p.locator('.fy-toast').filter({hasText:'已读取云端状态'});
 await success.waitFor();
 await button('资讯与通知').click();
 await geometry(p,'inbox/all');
 assert.ok(!await success.isVisible(),'read confirmation disappeared on navigation');
 const filter=p.getByLabel('筛选资讯');
 await filter.fill('隔离资讯样本');
 await p.locator('.fy-news-feed .fy-news-item').filter({hasText:'隔离资讯样本'}).waitFor();
 await filter.fill('无匹配项ABC');
 await p.locator('.fy-news-feed').getByText('当前没有匹配的资讯',{exact:true}).waitFor();
 await filter.clear();
 await button('查看投递记录').click();
 await geometry(p,'inbox/push');
 await p.goBack();
 await geometry(p,'inbox/all');
 await p.evaluate(()=>location.hash='#/lab/learning');
 await geometry(p,'lab/learning');
 await button('已有学习进度').click();
 const select=p.getByLabel('学习日报日期切换');
 assert.deepEqual(await select.locator('option').allTextContents(),['2026-12-28','2026-12-25']);
 const daily=select.locator('xpath=../..');
 for(const [day,match,other] of [['2026-12-25','样本乙','样本甲'],['2026-12-28','样本甲','样本乙']]){
  await select.selectOption(day);
  const text=await daily.innerText();
  assert.ok(text.includes(match)&&!text.includes(other)&&!text.includes('无效日期样本'),text);
  assert.ok(text.includes('完整日报尚未提供'));
 }
 await geometry(p,'lab/learning');
 if(out&&state.name.endsWith('390-dark')){
  await select.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
  await p.screenshot({path:path.join(out,state.name+'-daily.png')});
 }
 // Re-enter with no dated history. A blank date must not mean no learning.
 state.emptyHistory=true;
 await button('资讯与通知').click();
 await geometry(p,'inbox/all');
 await refresh.click();
 await success.waitFor();
 await p.goBack();
 await geometry(p,'lab/learning');
 await button('已有学习进度').click();
 await select.waitFor();
 assert.equal(await select.isDisabled(),true);
 assert.equal(await select.innerText(),'暂无可选日期');
 assert.match(await daily.innerText(),/未取得带有效日期的学习记录/);
 if(out&&state.name.endsWith('390-dark')){
  await select.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
  await p.screenshot({path:path.join(out,state.name+'-no-dates.png')});
 }
 return {identityClosed:true,menuClosed:mobile||undefined,favoriteRestored:true,retainedReadOn503:true,
  successDismissedOnNavigation:true,missingDatesDisabled:true,
  refreshRecovered:true,newsFilter:['matched','empty','cleared'],deliveryBack:true,learningDates:['2026-12-25','2026-12-28']};
}
async function run(browser,fixture,engine,width,scheme){
 const mobile=width<820,origin='http://127.0.0.1:'+fixture.port;
 const c=await browser.newContext({viewport:{width,height:880},isMobile:mobile,hasTouch:mobile,
  colorScheme:scheme,serviceWorkers:'block',reducedMotion:'reduce'});
 const name=engine+'-'+width+'-'+scheme,errors=[],external=[];
 try{
  const state={name,fail:false,inFlight:new Set()};
  await c.route('**/*',async r=>{
   const url=new URL(r.request().url());
   if(actions&&url.origin===origin){
    const request=r.request();
    if(request.method()!=='GET'){
     if(request.method()==='POST'&&url.pathname==='/api/config'&&
        Object.keys(request.postDataJSON()).sort().join(',')==='expectedRevision,favoriteWorkspaces')return r.continue();
     errors.push('unexpected write '+url.pathname);
     return r.abort();
    }
    if(url.pathname==='/api/state'){
     if(state.fail)return r.fulfill({status:503,json:{error:'隔离读取失败'}});
     const delivered=p.waitForEvent('requestfinished',{predicate:req=>req===request});
     state.inFlight.add(delivered);
     delivered.then(()=>state.inFlight.delete(delivered),()=>{});
     const response=await r.fetch(),data=await response.json();
     data.learnHistory=state.emptyHistory?[]:[{date:'20261228',item:'样本甲'},{date:'2026-12-25',item:'样本乙'},{date:'2026-02-30',item:'无效日期样本'}];
     data.goodNews={items:[{title:'隔离资讯样本',source:'临时测试',codes:['600000']}]};
     return r.fulfill({response,json:data});
    }
   }
   if(url.pathname==='/api/review-digest'&&r.request().method()==='POST'){
    errors.push('unexpected digest submission');return r.abort();
   }
   if(url.origin===origin)return r.continue();
   external.push(new URL(r.request().url()).origin);return r.abort();
  });
  await c.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit')},fixture.token);
  const p=await c.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(e.message));
  await p.goto(origin+'/nova/index.html#/pulse/overview');
  const radar=p.locator('.fy-radar-preview').first();
  await radar.waitFor();
  await p.locator('.fy-theme-select').selectOption(scheme);
  await p.waitForFunction(s=>document.documentElement.dataset.fyTheme===s,scheme);
  await geometry(p,'pulse/overview');
  const header=p.locator('.fy-live-work-card>.fy-brief-board>header');
  const title=header.getByRole('heading',{name:'后台正式决策与多策略共振'});
  await title.waitFor();
  assert.ok(await title.evaluate(e=>e.clientHeight<=parseFloat(getComputedStyle(e).lineHeight)+1),'decision title fits');
  const decisionTime=await header.locator('.fy-decision-time-summary').innerText();
  if(decisionTime.includes('决策时点待核验'))assert.doesNotMatch(decisionTime,/0 \/ 3 只/);
  if(out)await p.screenshot({path:path.join(out,name+'.png')});
  if(mobile){
   const hit=await p.evaluate(()=>{
    const style=document.documentElement.style;
    style.setProperty('--fy-safe-top','47px');style.setProperty('--fy-safe-bottom','34px');
    const ok=[...document.querySelectorAll(".fy-header button,.fy-dock button")].filter(e=>e.getClientRects().length).every(e=>{
     const r=e.getBoundingClientRect();
     return r.top>=47&&r.bottom<=innerHeight-34+1&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    });
    style.removeProperty('--fy-safe-top');style.removeProperty('--fy-safe-bottom');return ok;
   });
   assert.ok(hit,'safe-area targets');
  }
  const status=p.locator('.fy-topbar-status');
  await status.click();await p.locator('.fy-topbar-countdown').waitFor();
  assert.match(await p.locator('.fy-topbar-diagnostics').innerText(),/行情观察时间/);
  await status.click();
  if(actions){
   const results=await headerActions(p,mobile,state);
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   return {name,version:browser.version(),results,errors,external};
  }
  await p.getByRole('button',{name:'搜索股票与功能',exact:true}).click();
  const search=p.getByRole('dialog',{name:'全局搜索'});
  await search.locator('input').fill('板块');
  await search.getByRole('button',{name:/板块/}).first().click();
  await geometry(p,'pulse/sectors');
  await p.goBack();await radar.waitFor();
  const fold=radar.locator(':scope>summary');
  if(await radar.evaluate(e=>e.open))await fold.click();
  await fold.click();
  const date=radar.getByLabel('雷达历史日期');
  await radar.getByRole('button',{name:'查询历史机会'}).click();
  await radar.getByText(/请先选择历史日期/).waitFor();
  await date.fill('2026-12-02');assert.equal(await date.inputValue(),'2026-12-02');
  await radar.getByRole('button',{name:'返回当日机会'}).click();assert.equal(await date.inputValue(),'');
  const passive=radar.locator('details[data-fy-professional]').first();
  for(const [mode,open] of [['专业模式',true],['普通模式',false]]){
   await p.getByRole('button',{name:mode,exact:true}).click();
   assert.equal(await passive.evaluate(e=>e.open),open);
  }
  await p.locator(mobile?'.fy-dock [data-product=picks]':'.fy-product-sidebar [data-product=picks]').first().click();
  const directory=p.locator('.fy-pool-nav').first();
  await directory.waitFor();
  const pools=await directory.locator('.fy-signal-pool-links strong').allTextContents();
  assert.equal(new Set(pools).size,22);
  const visited=[];
  for(const label of pools){
   if(!await directory.isVisible())await p.locator('[data-workspace-route="opportunities/ranked"]').click();
   const filter=directory.getByRole('searchbox');
   await filter.fill(label);
   const target=directory.getByRole('button').filter({has:p.getByText(label,{exact:true})}).first();
   const prev=await p.evaluate(()=>location.hash);
   assert.ok(await target.isVisible(),label);
   if(await target.getAttribute('aria-current')!=='page'){
    await target.click();
    await p.waitForFunction(hash=>location.hash!==hash,prev);
   }
   const route=await p.evaluate(()=>location.hash.slice(2));
   await geometry(p,route);
   visited.push(route);
  }
  assert.equal(new Set(visited).size,22);
  for(const route of pages){
   await p.evaluate(r=>{location.hash='#/'+r},route);
   await geometry(p,route);
   if(route==='lab/learning'){
    await p.getByRole('button',{name:'已有学习进度',exact:true}).click();
    const day=p.getByLabel('学习日报日期切换');
    await day.waitFor();
    if(await day.isDisabled())assert.equal(await day.innerText(),'暂无可选日期');
    else await day.selectOption({index:0});
    await geometry(p,route);
   }
   if(route==='pulse/review'){
    await p.locator('[data-review-digest-generate]').click();
    const confirm=p.locator('[data-review-digest-confirm]');
    await confirm.getByRole('button',{name:'取消',exact:true}).click();
    await confirm.waitFor({state:'hidden'});
   }
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  return {name,version:browser.version(),pools:visited,pages,errors,external,
   interactions:['status disclosure','sector search and back','radar fold and date','reading modes',
    'pool filter and switch','learning records','review confirmation cancelled'],
   simulatedSafeArea:mobile};
 }finally{await c.close()}
}
(async()=>{
 if(out)fs.mkdirSync(out,{recursive:true});
 const fixture=await createFixture({count:12}),report=[];
 try{
  for(const [engine,type,executablePath] of [['chromium',chromium,process.env.V6_UI_BROWSER||'/usr/bin/chromium'],['webkit',webkit,process.env.V6_UI_WEBKIT]]){
   if(process.argv.includes('--chromium')&&engine!=='chromium')continue;
   const b=await type.launch({executablePath});
   try{
    for(const width of widths)for(const scheme of ['light','dark']){
     console.log(engine,width,scheme);
     report.push(await run(b,fixture,engine,width,scheme));
     if(out)fs.writeFileSync(path.join(out,actions?'actions.json':'report.json'),JSON.stringify(report,null,2));
    }
   }finally{await b.close()}
  }
 }finally{await fixture.close()}
 console.log('Passed',report.length,'isolated browser profiles');
})().catch(e=>{console.error(e);process.exitCode=1});
