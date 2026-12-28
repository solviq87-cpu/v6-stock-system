#!/usr/bin/env node
'use strict';
// #168 SYS42. Run from V6_BO using Node 22, Playwright, Chromium, local access only, isolated veth, no default route.
// The real local user and all original producer files live in disposable fixture directories.
// Hold the second successful HTTP response, erase the browser token in another tab, then revoke
// that fixture. A revoked cursor must return 403. Late bytes must not repopulate the view.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const file=path.resolve('tests/strategy-match-history.test.js'),src=fs.readFileSync(file,'utf8'),end=src.indexOf("\ntest('");
assert.ok(end>0);
const {context,day}=Function('require',src.slice(0,end)+'\nreturn {context,day}')(require('node:module').createRequire(file));
const {createFixture}=req('./tests/helpers/v6-studio-fixture'),{chromium}=req('playwright');
const report={isolated:true,synthetic:true,reads:0,external:0,writes:0,errors:0,denied:0,surfaces:[]};
let step='init';
async function exercise(width,route){
 const clean=[],x=context({after:f=>clean.push(f)}),release=Promise.withResolvers(),pending=[];
 let browser,server;
 try{
  x.publish(day,103);
  server=await createFixture({count:3});
  const origin='http://127.0.0.1:'+server.port;
  req('./tests/helpers/copy-private-fixture.cjs').copyPrivateFixture(x.roots.historyRoot,path.join(server.tmp,'data','strategy-matches'));
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  {
   step=route+'-'+width;
   const ctx=await browser.newContext({viewport:{width,height:850},timezoneId:'UTC',serviceWorkers:'block'});
   const page=await ctx.newPage(),peer=await ctx.newPage();page.setDefaultTimeout(15000);
   await peer.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<title>Session</title>'}));
   await peer.goto(origin+'/session-control');
   await page.addInitScript(token=>{if(!sessionStorage.seeded){localStorage.qd_device=token;localStorage.qd_role='edit';sessionStorage.seeded='1';}},server.token);
   const stats={route,width};report.surfaces.push(stats);
   const ready=Promise.withResolvers(),finished=Promise.withResolvers();
   await page.route('**/*',async r=>{
    const request=r.request(),url=new URL(request.url());
    if(url.origin!==origin){report.external++;return r.abort();}
    if(request.method()!=='GET'){report.writes++;return r.abort();}
    if(url.pathname==='/api/v6/matches'&&url.searchParams.get('scope')==='strategies'){
     report.reads++;
     if(url.searchParams.has('cursor')){
      try{
       const response=await r.fetch(),payload=await response.json();
       assert.equal(response.status(),200);assert.match(response.headers()['cache-control'],/no-store/);
       assert.equal(payload.offset,50);assert.equal(payload.items.length,50);
       ready.resolve(url.pathname+url.search);
       await release.promise;
       await r.fulfill({response}).catch(()=>{stats.cancelled=true;});
      }catch(err){ready.reject(err);}finally{finished.resolve();}
      return;
     }
    }
    return r.continue();
   });
   page.on('pageerror',()=>report.errors++);
   const history=page.locator('details.fy-match-history'),items=history.locator('[data-match-code]');
   const button=name=>history.getByRole('button',{name,exact:true});
   const date=history.locator('input[type=date]'),status=history.locator('[role=status]');
   await page.goto(origin+(route==='studio'?'/nova/index.html#/opportunities/matches':route==='home'?(width<500?'/m':'/'):'/nova/muse-live.html'),{waitUntil:'domcontentloaded'});
   if(route==='home'){
    await page.waitForSelector('body:not(.booting)');
    await page.locator('[data-go="opp"]:visible').first().click();
    const tab=page.locator('[data-pool-key="matches"]');
    await tab.waitFor({state:'attached'});
    if(!await tab.isVisible())await tab.locator('xpath=ancestor::details/summary').first().click();
    await tab.click();
   }
   step+='-open';
   await history.locator(':scope > summary').click();
   await date.fill(day);assert.equal(await page.evaluate(()=>navigator.onLine),true);await button('查询原档').click();
   await status.filter({hasText:'50 / 103 只股票'}).waitFor();
   assert.equal(await items.count(),50);
   await page.evaluate(()=>{
    window.addEventListener('storage',event=>{
     if(event.key!=='qd_device'||event.newValue!==null)return;
     sessionStorage.revoked='1';
     const count=()=>document.querySelectorAll('.fy-match-history [data-match-code]').length;
     new MutationObserver(()=>{
      sessionStorage.maxAfter=String(Math.max(count(),Number(sessionStorage.maxAfter||0)));
     }).observe(document.body,{subtree:true,childList:true});
    });
   });
   await button('读取下一批').click();
   let timer;
   const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('held response unavailable')),15000);});
   const cursor=await Promise.race([ready.promise,timeout]).finally(()=>clearTimeout(timer));
   stats.pending=await items.count();
   pending.push({page,peer,items,cursor,stats,finished});
  }
  step='other-tab';
  await Promise.all(pending.map(async p=>{
   p.stats.armed=await p.items.count();
   p.stats.removed=await p.peer.evaluate(()=>{const present=!!localStorage.qd_device;localStorage.removeItem('qd_device');return present;});
   await p.page.waitForFunction(()=>sessionStorage.revoked==='1'||(!localStorage.qd_device&&!document.querySelector('.fy-match-history [data-match-code]')));
   await p.page.waitForTimeout(250);
   p.stats.cleared=await p.items.count();
   await p.page.evaluate(()=>{sessionStorage.maxAfter='0';});
  }));
  step='revoke';
  const owners=await server.request('/api/lock/devices');
  const self=owners.body.items.find(v=>v.role==='edit'&&v.fp==='studio-fixture-admin');
  assert.ok(self);
  const revoked=await server.request('/api/lock/revoke','POST',{confirm:true,id:self.id});
  assert.equal(revoked.body.ok,true);
  for(const p of pending){
   const denied=await server.request(p.cursor,'GET',null,server.token);
   assert.equal(denied.status,403);assert.equal(denied.body.items,undefined);report.denied++;
  }
  step='late-reply';
  release.resolve();
  await Promise.all(pending.map(async p=>{
   await p.finished.promise;await p.page.waitForTimeout(400);
   p.stats.final=await p.items.count();
   p.stats.peak=await p.page.evaluate(()=>Number(sessionStorage.maxAfter||0));
  }));
 } finally{
  release.resolve();await browser?.close();await server?.close();clean.forEach(f=>f());
 }
}
async function main(){
  for(const width of [1440,390])for(const route of ['studio','home','evidence'])await exercise(width,route);
  assert.equal(report.reads,12);assert.equal(report.denied,6);
  assert.equal(report.external+report.writes+report.errors,0);
  assert.ok(report.surfaces.every(v=>v.armed===50&&v.pending===50&&v.removed&&v.cleared===0&&v.final===0&&v.peak===0));
  report.passed=true;
}
main().catch(e=>{report.failedAt=step;report.reason=e.name;report.line=e.stack?.match(/matches_revoked\.cjs:\d+/)?.[0];process.exitCode=1;})
 .finally(()=>console.log(JSON.stringify(report)));
