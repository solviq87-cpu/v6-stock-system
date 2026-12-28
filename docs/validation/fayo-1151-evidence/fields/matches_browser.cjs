#!/usr/bin/env node
'use strict';
// Run from V6_BO with Node 22 and Chromium in a loopback-only namespace.
// Records are created only in disposable directories by original producers.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const test=path.resolve('tests/strategy-match-history.test.js'),src=fs.readFileSync(test,'utf8'),end=src.indexOf("\ntest('");
assert.ok(end>0);
const {context,experimentInput,day,last,runUnifiedStrategyProject}=Function('require',src.slice(0,end)+
 '\nreturn {context,experimentInput,day,last,runUnifiedStrategyProject}')(require('node:module').createRequire(test));
const {createFixture}=req('./tests/helpers/v6-studio-fixture'),{chromium}=req('playwright');
const report={isolated:true,synthetic:true,reads:0,external:0,writes:0,errors:0,surfaces:[]};
let step='init';
async function main(){
 const clean=[],x=context({after:f=>clean.push(f)});
 let browser,server;
 try{
  const input=experimentInput(x.roots.workspaceRoot);runUnifiedStrategyProject(input.history,input.options);
  x.publish(day);x.publish(last);
  server=await createFixture({count:3});
  const origin='http://127.0.0.1:'+server.port;
  function install(){
   for(const [from,to] of [[x.roots.historyRoot,'strategy-matches'],[x.roots.workspaceRoot,'research-workspace']])
    req('./tests/helpers/copy-private-fixture.cjs').copyPrivateFixture(from,path.join(server.tmp,'data',to));
  }
  install();
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const scoped=r=>new URL(r.url()).searchParams.get('scope')==='strategies';
  for(const width of [1440,390,320]){
   for(const route of ['studio','home','evidence']){
    step=route+'-'+width;
    const ctx=await browser.newContext({viewport:{width,height:850},timezoneId:'UTC',serviceWorkers:'block'});
    const page=await ctx.newPage();page.setDefaultTimeout(20000);
    const stats={route,width,days:0,stocks:0,signals:0,pages:0};report.surfaces.push(stats);
    await page.addInitScript(token=>{localStorage.qd_device=token;localStorage.qd_role='edit';},server.token);
    let intercept=null,reads=0;
    await page.route('**/*',async r=>{
     const req=r.request(),url=new URL(req.url());
     if(url.origin!==origin){report.external++;return r.abort();}
     if(req.method()!=='GET'){report.writes++;return r.abort();}
     if(scoped(req)){
      assert.equal(url.pathname,'/api/v6/matches');
      assert.ok([...url.searchParams.keys()].every(k=>['day','limit','scope','cursor'].includes(k)));
      reads++;report.reads++;
      if(intercept)return intercept(r);
     }
     return r.continue();
    });
    page.on('pageerror',()=>report.errors++);
    const history=page.locator('details.fy-match-history');
    const button=name=>history.getByRole('button',{name,exact:true});
    const date=history.locator('input[type=date]'),status=history.locator('[role=status]');
    const items=history.locator('[data-match-code]');
    const expectNote=note=>status.filter({hasText:note}).waitFor();
    try{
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
     assert.equal(reads,0);
     const fetchPage=async more=>{
      const response=page.waitForResponse(scoped);
      await button(more?'读取下一批':'查询原档').click();
      const res=await response;assert.equal(res.status(),200);
      assert.equal(res.headers()['cache-control'].includes('no-store'),true);
      const p=await res.json();
      if(p.status==='recorded')await expectNote((p.offset+p.items.length)+' / '+p.totalStocks+' 只股票');
      else await expectNote('无法判定命中数');
      return p;
     };
     for(const d of route==='studio'?[day,last]:[day]){
      step=route+'-'+width+'-'+d;
      await date.fill(d);assert.equal(await items.count(),0);
      const ids=new Set(),codes=new Set();let p,head;
      do{
       p=await fetchPage(!!p);
       head??=p.snapshotId;assert.equal(p.snapshotId,head);assert.equal(p.offset,codes.size);
       await items.evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
       await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-match-code]')).every(n=>n.querySelector('[data-match-signal]')));
       const ui=await items.evaluateAll(nodes=>nodes.map(n=>[n.dataset.matchCode,Array.from(n.querySelectorAll('[data-match-signal]'),e=>e.dataset.matchSignal)]));
       assert.deepEqual(ui,p.items.map(r=>[r.code,r.signals.map(s=>s.id)]));
       for(const [code,signals] of ui){
        assert.ok(!codes.has(code));codes.add(code);
        for(const id of signals){assert.ok(!ids.has(id));ids.add(id);}
       }
       if(!p.offset){
        const first=items.first().locator('[data-match-signal]').first();
        await first.locator('summary').click();await first.locator('ol').waitFor();
        assert.match(await first.innerText(),/实际条件/);
        assert.equal(await first.locator('li').count(),p.items[0].signals[0].conditions.length);
        assert.equal(await history.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1),true);
       }
       stats.pages++;
      }while(p.hasMore);
      assert.equal(p.nextCursor,null);assert.equal(codes.size,250);assert.equal(ids.size,d===day?507:506);
      assert.equal(p.totalSignals,ids.size);assert.equal(await button('读取下一批').count(),0);
      await expectNote('已读至本次原档末页');
      stats.days++;stats.stocks+=codes.size;stats.signals+=ids.size;
      const search=history.locator('input[type=search]');
      await search.fill('600000');assert.equal(await items.count(),1);
      await items.locator('summary').first().click();
      await history.locator('[data-match-signal]').first().waitFor();
      assert.equal(await history.locator('[data-match-signal]').count(),d===day?9:8);
      const proof=history.locator('[data-match-signal]').filter({hasText:'回测归档'}).first();
      await proof.locator('summary').click();await proof.locator('ol').waitFor();
      assert.ok((await proof.innerText()).includes('依据日 '+d));
      await search.fill('实际条件六');assert.equal(await items.count(),50);
     }
     step=route+'-'+width+'-missing';
     await date.fill('2020-07-03');await fetchPage(false);
     assert.equal(await items.count(),0);assert.doesNotMatch(await status.innerText(),/零命中|0 条信号/);
     if(route==='studio'){
      step+='-faults';
      await date.fill(day);await fetchPage(false);
      intercept=r=>r.fulfill({status:503,json:{ok:false,error:'unavailable'}});
      await button('读取下一批').click();await expectNote('记录已清除');assert.equal(await items.count(),0);
      intercept=null;await fetchPage(false);
      intercept=r=>r.fulfill({status:409,json:{ok:false,status:'snapshot-changed'}});
      await button('读取下一批').click();await expectNote('从第一页重新查询');assert.equal(await items.count(),0);
      intercept=null;await fetchPage(false);
      let resume,started;
      const ready=new Promise(r=>{started=r;}),late=new Promise(r=>{resume=r;});
      intercept=async r=>{const response=await r.fetch();started();await late;await r.fulfill({response}).catch(()=>{});};
      await button('读取下一批').click();await ready;
      await date.fill(last);intercept=null;resume();await fetchPage(false);
      assert.ok((await status.innerText()).startsWith(last));
      await ctx.setOffline(true);await expectNote('记录已清除');assert.equal(await items.count(),0);
      await ctx.setOffline(false);
      await fetchPage(false);
      await history.locator(':scope > summary').click();
      await items.first().waitFor({state:'detached'});
      stats.closed=true;stats.interrupted=true;
     }
    }catch(e){
     stats.diagnostic=await page.evaluate(()=>({history:!!document.querySelector('.fy-match-history'),authenticated:/所有者/.test(document.body.innerText),online:navigator.onLine,
      owner:!!localStorage.qd_device,opp:!!document.querySelector('#view-opp.active'),cold:!!document.querySelector('.booting'),
      note:document.querySelector('.fy-match-history [role=status]')?.textContent?.slice(0,90),
      dims:Array.from(document.querySelectorAll('.fy-match-history'),e=>[e.clientWidth,e.scrollWidth,e.getBoundingClientRect().right])})).catch(()=>null);
     throw e;
    }finally{await ctx.close();}
   }
  }
  assert.equal(report.external,0);assert.equal(report.writes,0);assert.equal(report.errors,0);
  report.passed=true;
 }finally{
  await browser?.close();await server?.close();clean.forEach(f=>f());
 }
}
main().catch(e=>{report.failedAt=step;report.reason=e.name;report.line=e.stack?.match(/matches_browser\.cjs:\d+/)?.[0];process.exitCode=1;})
 .finally(()=>console.log(JSON.stringify(report)));
